import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../../api/client'
import { talkAnswer, type ChatButton } from '../../account/assistTalk'
import { todayIn } from '../../lib/time'
import { unfinished, unfinishedVisit } from '../../voice/heard'
import { command } from '../../voice/spoken'
import { useTalk, type TalkAnswer } from '../../voice/useTalk'
import { refreshAppointmentData } from '../useAppointmentAction'
import { flushVisitDrafts } from '../visitDrafts'
import { visitHour, visitWhen } from './savedText'

type Appointment = Schemas['AppointmentView']
export type Talk = Schemas['VisitTalkControllerTalk']
export type TalkNext = Schemas['VisitTalkControllerTalkNext']
export type TalkOp = NonNullable<Schemas['VisitTalkControllerTalkPress']['op']>

/** Записано в карточку: что именно (последний список), о чём сервер предупредил и когда следующий визит. */
export type Saved = { list: Talk; notices: string[]; next?: TalkNext }

export const ASK_SAVE = 'Записать?'
export const SAID_SAVED = 'Записал.'
export const ASK_FINISH = 'Отметить приём «Состоялся»?'
/** Вопрос не о приёме, и обычный помощник его не понял: сырую фразу врача никуда не отправляем — в ней медданные. */
export const NOT_ABOUT_VISIT = 'Это не о приёме. Спросите в Tish AI.'

/** Согласие, сказанное поверх голоса «Альтрона»: слова могли смешаться — записывать по ним нельзя, переспросим. */
const AGREED = /^(?:(?:ну|да|ага|угу|так|вс[её]|хорошо|ладно|окей|давай)[\s,.!]*)*(?:запиши(?:те)?|записывай(?:те)?|записать|запишем|сохрани(?:ть|те)?|да|ага|угу|давай|ооба)[\s.!]*$/i

/** Время или день — ответ карточке помощника («в 16», «в пятницу»), пока она его ждёт. */
const WHEN = /(?:^|\s)(?:в|на|к|с|после|до)\s+\d{1,2}(?:[:.]\d{2})?(?:\s*час\S*)?(?:[\s.,!]|$)|утр|дн[её]м|вечер|завтра|понедельник|вторник|сред[аую]|четверг|пятниц|суббот|воскресень|январ|феврал|март|апрел|июн|июл|август|сентябр|октябр|ноябр|декабр/i

/** Есть ли что записывать. */
export function hasList(t: Talk | null): boolean {
  return t != null && (t.teeth.length > 0 || t.services.length > 0 || t.prescriptions.length > 0 || t.plan.length > 0 || t.note.length > 0 || t.next != null)
}

function problem(e: unknown): string {
  if (e instanceof ApiError) return Object.values(e.fieldErrors ?? {})[0] ?? e.message
  return 'Нет связи — попробуйте ещё раз'
}

/**
 * «Альтрон» в карточке приёма (2026-12-31, владелец: «врач говорит, альтрон принимает и делает или спрашивает, дальше врач
 * ещё говорит»): разговор о том, что сделали. Понимает сервер (библиотека altron, без ИИ): на каждую фразу возвращает весь
 * список — что впишет в карточку — и один вопрос, если чего-то не хватает. Пишет только по «Записать».
 * <p>
 * Список живёт в самом ответе (`state` — непрозрачная строка): экран хранит её и шлёт со следующей фразой, на сервере
 * разговор не хранится. Голос, набранный текст и нажатия — одно и то же: всё проходит через одну очередь ответов.
 */
export function useVisitTalk(a: Appointment, { done, onFinish, onNext }: {
  /** Приём уже «Состоялся» — «приём закончен» только записывает */
  done: boolean
  /** «Приём закончен» и «да» — отметить «Состоялся» */
  onFinish?: () => void
  /** Можно ли записать на следующий визит отсюда */
  onNext: boolean
}) {
  const client = useQueryClient()
  const [talk, setTalk] = useState<Talk | null>(null)
  // До этой фразы списка не было: он и есть пересказ
  const [first, setFirst] = useState(true)
  const [asked, setAsked] = useState('')
  const [aside, setAside] = useState<TalkAnswer | null>(null)
  const [saved, setSaved] = useState<Saved | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // То же без ожидания отрисовки: следующая фраза приходит раньше
  const now = useRef<{ state?: string; talk: Talk | null; aside: TalkAnswer | null; done: boolean; onFinish?: () => void }>({ talk: null, aside: null, done })
  useEffect(() => {
    now.current.done = done
    now.current.onFinish = onFinish
  })
  const path = { params: { path: { id: a.id } } }

  const put = (t: Talk | null) => {
    setFirst(!hasList(now.current.talk))
    now.current.talk = t
    if (t) now.current.state = t.state
    setTalk(t)
  }
  const putAside = (answer: TalkAnswer | null) => {
    now.current.aside = answer
    setAside(answer)
    return answer
  }
  /** Ошибка — на экране и вслух, список остаётся: врач повторит. */
  const failed = (e: unknown): TalkAnswer => {
    const text = problem(e)
    setError(text)
    return { text, say: text }
  }

  /** Записанное видно сразу: заметка, зубы, услуги и деньги приёма, назначения, план. */
  const refresh = () => {
    refreshAppointmentData(client, ['appointment'])
    for (const key of [['note', a.id], ['notes'], ['visit-teeth', a.id], ['teeth-history'], ['prescriptions', a.id], ['teeth', a.patient.id], ['plan', a.patient.id],
      ['patient-card', a.patient.id]]) void client.invalidateQueries({ queryKey: key })
  }

  /** «Записать»: сначала — набранное руками рядом, потом список «Альтрона»; всё сразу или ничего. */
  const store = async (): Promise<Saved | null> => {
    const list = now.current.talk
    if (!list || !hasList(list)) return null
    await flushVisitDrafts(a.id)
    const r = await unwrap(api.POST('/api/appointments/{id}/talk/save', { ...path, body: { state: now.current.state } }))
    now.current.state = r.state
    put(null)
    // Приём был давно, и названный день уже прошёл — записывать не на что
    const s: Saved = { list, notices: r.notices, next: r.next && r.next.day >= todayIn() ? r.next : undefined }
    setSaved(s)
    refresh()
    return s
  }
  const save = async (end = false): Promise<TalkAnswer> => {
    putAside(null)
    const s = await store()
    if (!s) return { text: 'Пока нечего записывать.', say: 'Пока нечего записывать.' }
    const heard = [SAID_SAVED, ...s.notices].join(' ')
    if (end || !s.next || !onNext) return { text: heard, say: heard, end }
    // Следующий визит назвали — предложим записать сразу: «да» продолжит обычный помощник (время, свободно ли)
    const next = s.next
    return putAside({
      text: `Следующий визит — ${visitWhen(next)}. Записать пациента?`,
      say: `${heard} Записать пациента на следующий визит?`,
      yes: () => helper(`запиши его на ${spokenDay(next.day)}${visitHour(next)}`),
      no: calm,
    })!
  }
  /** «Нет» на вопрос после записи: слушаем дальше. */
  const calm = async (): Promise<TalkAnswer> => {
    putAside(null)
    return { text: 'Хорошо.', say: 'Хорошо.' }
  }

  /** «Приём закончен»: записать, что осталось, и предложить отметку «Состоялся» — как кнопка карточки. */
  const finish = async (): Promise<TalkAnswer> => {
    const s = await store()
    if (now.current.done || !now.current.onFinish) {
      const text = s ? SAID_SAVED : 'Приём уже отмечен.'
      return { text, say: text, end: true }
    }
    return putAside({
      text: ASK_FINISH,
      say: `${s ? `${SAID_SAVED} ` : ''}${ASK_FINISH}`,
      yes: async () => {
        putAside(null)
        now.current.onFinish?.()
        return { text: 'Отметил.', say: 'Отметил.', end: true }
      },
      no: calm,
    })!
  }

  const helperAnswer = (r: Schemas['AssistChatAnswered']): TalkAnswer => {
    // «✅ …» — помощник уже сделал (записал, принял оплату): экран перечитывает своё
    if (r.text?.startsWith('✅')) void client.invalidateQueries()
    return putAside(talkAnswer(r, pressHelper))!
  }
  const pressHelper = async (b: ChatButton): Promise<TalkAnswer> => {
    const r = await unwrap(api.POST('/api/assist/press', { body: { data: b.data! } }))
    if (b.role !== 'no') void client.invalidateQueries()
    if (b.role === 'no') {
      putAside(null)
      return { text: r.text ?? 'Хорошо.', say: 'Хорошо.' }
    }
    return helperAnswer(r)
  }
  /** Вопрос не о том, что сделали («сколько он должен», «запиши на пятницу») — обычному помощнику, о пациенте этого приёма. */
  const helper = async (text: string, variants?: string[]): Promise<TalkAnswer> => {
    const r = await unwrap(api.POST('/api/assist/chat', { body: { text, variants, appointmentId: a.id } }))
    if (r.handled) return helperAnswer(r)
    return putAside({ text: NOT_ABOUT_VISIT, say: NOT_ABOUT_VISIT })!
  }

  /** Ответ сервера: показать список и сделать, о чём попросили («записывай», «всё», «приём закончен»). */
  const react = async (t: Talk, text = '', variants?: string[]): Promise<TalkAnswer> => {
    if (t.signal === 'PASS') return helper(text, variants)
    // «Что сделали» снова на экране — «Записано» и ответ помощника ушли
    putAside(null)
    if (hasList(t)) setSaved(null)
    put(t)
    if (t.signal === 'SAVE') return save()
    if (t.signal === 'SAVE_AND_END') return save(true)
    if (t.signal === 'FINISH') return finish()
    return { text: t.text, say: t.voice, end: t.signal === 'END' }
  }

  /** Фраза врача — сказанная или набранная. */
  const say = async (text: string, variants?: string[], over?: boolean): Promise<TalkAnswer> => {
    setAsked(text)
    setError(null)
    if (over && now.current.talk?.about === 'SAVE' && AGREED.test(text.trim())) return { text: ASK_SAVE, say: ASK_SAVE }
    try {
      const card = now.current.aside
      if ((card?.yes || card?.choices?.length) && WHEN.test(text)) {
        const answer = await helper(text, variants)
        if (answer.text !== NOT_ABOUT_VISIT) return answer
      }
      const said = command(text) === 'repeat' ? 'повтори' : text
      return await react(await unwrap(api.POST('/api/appointments/{id}/talk', { ...path, body: { state: now.current.state, text: said, variants } })), text, variants)
    } catch (e) {
      return failed(e)
    }
  }
  /** Нажатие в списке или на вариант ответа. */
  const change = (op: TalkOp, key?: string, value?: string) => async (): Promise<TalkAnswer> => {
    setError(null)
    try {
      return await react(await unwrap(api.POST('/api/appointments/{id}/talk/press', { ...path, body: { state: now.current.state, op, key, value } })))
    } catch (e) {
      return failed(e)
    }
  }
  /** Ответ, в котором может случиться ошибка, — с её текстом. */
  const safely = (get: () => Promise<TalkAnswer>) => async (): Promise<TalkAnswer> => {
    setError(null)
    try {
      return await get()
    } catch (e) {
      return failed(e)
    }
  }

  // ———— Голос ————
  const voice = useQuery({ queryKey: ['assist-voice'], queryFn: () => unwrap(api.GET('/api/assist/voice')), staleTime: 30 * 60_000, retry: false })
  // Громкость микрофона для шара — мимо React: приходит каждые 80 мс. Пока её не было (распознаёт браузер) — null
  const mic = useRef<number | null>(null)
  const { start, stop, tap, press, clear, ...heard } = useTalk({
    stt: Boolean(voice.data?.available),
    tts: Boolean(voice.data?.speech),
    maxChars: voice.data?.speechMaxChars || undefined,
    own: true,
    topic: 'VISIT',
    ready: [ASK_SAVE, SAID_SAVED],
    // Спросили «какой зуб?» — ответ «тридцать шесть» закончен; диктуют — «36» обещает продолжение
    unfinished: (text) => (now.current.talk?.about === 'TOOTH' ? unfinished(text) : unfinishedVisit(text)),
    ask: say,
    onLevel: (level) => {
      if (level > 0 || mic.current != null) mic.current = Math.min(1, level * 6)
    },
  })
  const talking = heard.state !== 'off'

  /** Нажатие: идёт разговор — «Альтрон» ответит и вслух; молчит — просто показать. */
  const act = useCallback(async (get: () => Promise<TalkAnswer>, label?: string) => {
    if (talking) {
      press(get, label)
      return
    }
    setBusy(true)
    try {
      await get()
    } finally {
      setBusy(false)
    }
  }, [talking, press])

  return {
    talk, asked, aside, saved, error,
    /** Ответ словами. Первый список на экране без пересказа — только подсказка; дальше — что добавилось */
    reply: aside?.text ?? (hasList(talk) && first ? talk?.tip : talk?.text) ?? '',
    /** Думает: сервер разбирает фразу или нажатие */
    waiting: busy || heard.state === 'thinking',
    state: heard.state, interim: heard.interim, note: heard.note, supported: heard.supported && !voice.isPending, voiceReady: !voice.isPending,
    level: () => mic.current,
    talking,
    start: () => {
      clear()
      setError(null)
      start()
    },
    stop,
    tap,
    say: (text: string) => act(() => say(text), text),
    change: (op: TalkOp, key?: string, value?: string, label?: string) => act(change(op, key, value), label),
    save: () => act(safely(() => save()), 'Записать'),
    /** Записать молча — перед «Состоялся»; ошибка — наружу (и на экран) */
    store: async () => {
      stop()
      try {
        return await store()
      } catch (e) {
        failed(e)
        throw e
      }
    },
    answer: (get: () => Promise<TalkAnswer>, label: string) => act(safely(get), label),
    /** «Записано» прочитали — к началу. */
    reset: () => {
      setSaved(null)
      putAside(null)
      setAsked('')
    },
  }
}

const SPOKEN_DAY = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'long' })

/** «2027-01-05» → «5 января» — так помощник понимает день. */
function spokenDay(day: string): string {
  return SPOKEN_DAY.format(new Date(`${day}T00:00:00Z`))
}
