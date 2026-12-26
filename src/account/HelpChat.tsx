import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { LinkedText } from '../lib/LinkedText'
import { openLink } from '../lib/telegram'
import { shortDate, timeOf } from '../lib/time'
import { useClose } from '../lib/useClose'
import { matches, useMedia } from '../lib/useMedia'
import { Spinner } from '../layout/Loading'
import { useSwipeDown } from '../layout/useSwipeDown'
import { VOICE_NAME } from '../voice/persona'
import { appSpeaker } from '../voice/speaker'
import { TalkIcon } from '../voice/TalkIcon'
import { useTalk, type TalkAnswer } from '../voice/useTalk'
import { setTalking } from '../voice/wake'
import { AltronStage } from './AltronStage'
import { DayCard } from './DayCard'
import './helpchat.css'

type Thread = Schemas['SupportTicketsThread']
type Answered = Schemas['AssistChatAnswered']
type ChatButton = Schemas['AssistChatChatButton']
type QuickChip = Schemas['AssistChatQuickChip']
type Me = Schemas['BookingViewsMe']

/**
 * Реплика разговора с ассистентом — только в памяти окна (не в localStorage: там могут быть имена пациентов).
 * template — ответ готового вопроса: считала программа, не ИИ («⚡ без ИИ — лимит не тратится»).
 */
type Line = { key: number; mine: boolean; text: string; rows?: ChatButton[][]; template?: boolean }

/** Сервер не ответил списком готовых вопросов (старый бэкенд, сеть) — прежние подсказки: их тоже понимают без ИИ. */
const FALLBACK = ['Расписание на сегодня', 'Кто не подтвердил', 'Свободные окна завтра'] as const

const PHONE = '(max-width: 760px)'

/** Готовых вопросов на виду в окне на компьютере; остальные — под «Ещё вопросы ▾». На телефоне чат во весь экран — видны все. */
export const QUICK_SHOWN = 5

const NOTE = <p className="hint help-chat-note">Имя пациента — только чтобы записать или найти; в вопросах о Tish данных пациентов не пишите.</p>

/** Что «Альтрон» говорит, когда вопрос ушёл людям, а не получил ответ сразу. */
const VOICE_PASSED = 'Передал вопрос команде Tish — ответ придёт сюда и в Telegram.'
const VOICE_NO_BOT = 'На этот вопрос я не отвечу голосом. Напишите его текстом — передам команде Tish.'

/**
 * Чат «Ассистент Tish» (кнопка посередине нижнего меню телефона, круглая справа внизу на компьютере, «Помощь → Спросить
 * помощника»). С 2026-12-12 — как в боте сотрудников: сообщение сначала рабочему помощнику (`POST /api/assist/chat`:
 * «что у меня сегодня», «запиши Бакыта на 15:00», «кто не подтвердил»); его кнопки — здесь же: нажатие — снова на сервер
 * (`/api/assist/press`), «Открыть приём» / «✏️ Изменить» — переход внутри приложения. Записать, перенести, отменить —
 * только по «✅ Да» под карточкой (сервер). Не его («как добавить врача?») — помощнику техподдержки по базе знаний,
 * как раньше: не уверен — вопрос уходит команде Tish, их ответ придёт сюда же и в Telegram; такая переписка — обычное
 * обращение (видно в «Ваших обращениях»). Разговор с рабочим помощником нигде не хранится — только в открытом окне.
 * <p>
 * «Альтрон» (2026-12-23) — тот же помощник голосом: одна кнопка рядом со «Спросить», дальше руки свободны (voice/useTalk). Вопрос и
 * ответ встают в переписку как обычно — «Альтрон» ещё и читает ответ вслух; карточку подтверждают словом «да». Разговор
 * идёт на своём экране поверх приложения (AltronStage): шар, ответ и день клиники; закрыли экран — переписка здесь.
 */
export function HelpChatPanel({ me, ticketId, voice, onClose, onOpenLink }: {
  /** Сотрудник — сверху нового разговора карточка дня (DayCard); нет — только чат */
  me?: Me
  /** Продолжить эту переписку; нет — новый вопрос. */
  ticketId?: number
  /** Открыли сразу голосом («Помощь → Альтрон»): номер просьбы — новый номер начинает разговор */
  voice?: number
  onClose: () => void
  /** Кнопка-ссылка ассистента («appointment=12», «assist=…») — открыть в приложении, как уведомление колокольчика */
  onOpenLink?: (link: string) => void
}) {
  useClose(onClose)
  // Телефон: чат во весь экран (helpchat.css). Закрыть — ✕ или потянуть вниз за шапку: в переписке и у поля вниз тянут,
  // чтобы листать или убрать клавиатуру, а закрытый чат разговора не помнит
  const phone = useMedia(PHONE)
  const box = useRef<HTMLElement>(null)
  useSwipeDown(box, phone ? onClose : null)
  // Телефон: клавиатура сама не открывается — она закрыла бы готовые вопросы; фокус (чтение с экрана) — на само окно
  useEffect(() => { if (matches(PHONE)) box.current?.focus({ preventScroll: true }) }, [])
  // Поле растёт с текстом (до ~8 строк), дальше — прокрутка внутри
  const field = useRef<HTMLTextAreaElement>(null)
  const client = useQueryClient()
  const [id, setId] = useState<number | undefined>(ticketId)
  const [text, setText] = useState('')
  const info = useQuery({ queryKey: ['support-chat'], queryFn: () => unwrap(api.GET('/api/support/chat')) })
  // Готовые вопросы — по роли (бэкенд QuickAsk): врачу «Мой день сегодня», «Кому позвонить»; отвечает программа, не ИИ
  const chips = useQuery({ queryKey: ['assist-quick'], queryFn: () => unwrap(api.GET('/api/assist/quick')), staleTime: 10 * 60_000, retry: false })
  const [allChips, setAllChips] = useState(false)
  const thread = useQuery({
    queryKey: ['support-ticket', '/api/support', id],
    queryFn: () => unwrap(api.GET('/api/support/tickets/{id}', { params: { path: { id: id! } } })),
    enabled: id != null,
  })
  const ask = useMutation<Thread, ApiError, string>({
    mutationFn: (q) => unwrap(api.POST('/api/support/chat', { body: { ticketId: id, text: q } })),
    onSuccess: (t) => {
      const newId = t.ticket!.id
      client.setQueryData(['support-ticket', '/api/support', newId], t)
      void client.invalidateQueries({ queryKey: ['support-tickets'] })
      void client.invalidateQueries({ queryKey: ['support-chat'] })
      setText('')
      if (id == null) setId(newId)
    },
  })
  // Рабочий помощник: сначала он; «не его» (handled: false) — тот же текст техподдержке (ask)
  const [lines, setLines] = useState<Line[]>([])
  const seq = useRef(0)
  const push = (line: Omit<Line, 'key'>): number => {
    const key = ++seq.current
    setLines((all) => [...all, { ...line, key }])
    return key
  }
  const assist = useMutation<Answered, ApiError, string>({
    mutationFn: (q) => unwrap(api.POST('/api/assist/chat', { body: { text: q } })),
    onMutate: (q) => {
      push({ mine: true, text: q })
      setText('')
    },
    onSuccess: (a, q) => {
      if (a.handled) {
        push({ mine: false, text: a.text ?? '', rows: a.rows, template: a.template })
        refreshIfDone(a)
      } else ask.mutate(q)
    },
    // Ассистент недоступен (сеть, демо) — вопрос не теряем: техподдержке, как раньше
    onError: (_e, q) => ask.mutate(q),
  })
  // Готовый вопрос: код — серверу, ответ из данных по шаблону, без ИИ и без лимита
  const quick = useMutation<Answered, ApiError, QuickChip>({
    mutationFn: (c) => unwrap(api.POST('/api/assist/quick', { body: { id: c.id } })),
    onMutate: (c) => push({ mine: true, text: c.label }),
    onSuccess: (a) => push({ mine: false, text: a.text ?? '', rows: a.rows, template: a.template }),
    onError: (e) => push({ mine: false, text: e.message }),
  })
  /** Ответ на нажатие кнопки под сообщением `line`; возвращает номер новой реплики (нет текста — null). */
  const pressed = (a: Answered, line: number): number | null => {
    // Как в боте: после ответа кнопки под нажатым сообщением убираем (кроме справки — keepButtons)
    if (!a.keepButtons) setLines((all) => all.map((l) => (l.key === line ? { ...l, rows: undefined } : l)))
    return a.text ? push({ mine: false, text: a.text, rows: a.rows }) : null
  }
  /**
   * «Да» под карточкой уже записал, перенёс, принял оплату или завёл задачу — экран под чатом перечитывает своё сразу, а не
   * через минуту. Всё подряд, а не список ключей: действий у помощника десятки, и список отстал бы от них. «Нет» ничего не меняет.
   */
  const refreshAfter = (button: ChatButton) => {
    if (button.role !== 'no') void client.invalidateQueries()
  }
  /** Согласие словом («записать») исполняет чат, а не кнопка: «✅ …» — уже сделано, экран под чатом устарел. */
  const refreshIfDone = (a: Answered) => {
    if (a.text?.startsWith('✅')) void client.invalidateQueries()
  }
  const press = useMutation<Answered, ApiError, { line: number; button: ChatButton }>({
    mutationFn: ({ button }) => unwrap(api.POST('/api/assist/press', { body: { data: button.data! } })),
    onSuccess: (a, { line, button }) => { pressed(a, line); refreshAfter(button) },
    onError: (e) => push({ mine: false, text: e.message }),
  })
  // ———— «Альтрон»: тот же разговор голосом ————
  /** Ответ помощника → что сказать и что можно ответить голосом: «да»/«нет» карточки и варианты внутри неё (роль кнопки). */
  const spoken = (a: Answered, line: number | null): TalkAnswer => {
    const buttons = line == null ? [] : (a.rows ?? []).flat().filter((b) => b.data)
    const by = (b: ChatButton) => () => voicePress(line!, b)
    const yes = buttons.find((b) => b.role === 'yes')
    const no = buttons.find((b) => b.role === 'no')
    return {
      text: a.text ?? '',
      yes: yes && by(yes),
      no: no && by(no),
      choices: buttons.filter((b) => b.role === 'choice').map((b) => ({ label: b.text, pick: by(b) })),
      // Переходы («Открыть приём») голосом не нажать — на экране «Альтрона» их нажимают пальцем
      links: (a.rows ?? []).flat().filter((b) => !b.data && (b.link || b.url)).map((b) => ({ label: b.text, link: b.link, url: b.url })),
      template: a.template,
    }
  }
  const voiceFailed = (e: unknown): TalkAnswer => {
    const text = e instanceof ApiError ? e.message : 'Не получилось ответить. Попробуйте ещё раз.'
    push({ mine: false, text })
    return { text }
  }
  const voicePress = async (line: number, button: ChatButton): Promise<TalkAnswer> => {
    try {
      const a = await unwrap(api.POST('/api/assist/press', { body: { data: button.data! } }))
      refreshAfter(button)
      return spoken(a, pressed(a, line))
    } catch (e) {
      return voiceFailed(e)
    }
  }
  // Экран разговора закрыли и позвали снова — первый вопрос не продолжение прошлых
  const freshTalk = useRef(false)
  const voiceAsk = async (q: string, variants?: string[]): Promise<TalkAnswer> => {
    push({ mine: true, text: q })
    const fresh = freshTalk.current || undefined
    freshTalk.current = false
    let a: Answered | null = null
    try {
      a = await unwrap(api.POST('/api/assist/chat', { body: { text: q, fresh, variants } }))
    } catch {
      // Ассистент недоступен (сеть, демо) — как в чате: вопрос помощнику по базе знаний
    }
    if (a?.handled) refreshIfDone(a)
    if (a?.handled) return spoken(a, push({ mine: false, text: a.text ?? '', rows: a.rows, template: a.template }))
    // Не рабочий вопрос («как добавить врача?») — помощнику по базе знаний. Он выключен — людям голосом не пишем:
    // нерасслышанная фраза не должна становиться обращением в техподдержку
    if (info.data?.ai === false) return { text: VOICE_NO_BOT }
    try {
      const t = await ask.mutateAsync(q)
      if (t.ticket?.escalated) return { text: VOICE_PASSED }
      const answer = [...(t.messages ?? [])].reverse().find((m) => m.fromPlatform)
      return { text: answer?.text ?? VOICE_PASSED }
    } catch (e) {
      // Текст ошибки (лимит на сегодня) уже под формой — его же и говорим
      return { text: e instanceof ApiError ? e.message : 'Не получилось ответить. Попробуйте ещё раз.' }
    }
  }
  /** Подсказка на экране «Альтрона» — готовый вопрос: считает программа, ответ встаёт в переписку и звучит. */
  const voiceQuick = async (chip: QuickChip): Promise<TalkAnswer> => {
    freshTalk.current = false
    push({ mine: true, text: chip.label })
    try {
      const a = await unwrap(api.POST('/api/assist/quick', { body: { id: chip.id } }))
      return spoken(a, push({ mine: false, text: a.text ?? '', rows: a.rows, template: a.template }))
    } catch (e) {
      return voiceFailed(e)
    }
  }
  const voiceInfo = useQuery({ queryKey: ['assist-voice'], queryFn: () => unwrap(api.GET('/api/assist/voice')), staleTime: 30 * 60_000, retry: false })
  // Экран «Альтрона» открыт: разговор идёт на нём; замолчали — экран остаётся (шар ждёт нажатия), «стоп» — закрывается
  const [stage, setStage] = useState(false)
  // Громкость микрофона для шара — мимо React: приходит каждые 80 мс. Пока её не было (распознаёт браузер) — null
  const mic = useRef<number | null>(null)
  const talk = useTalk({
    stt: Boolean(voiceInfo.data?.available),
    tts: Boolean(voiceInfo.data?.speech),
    maxChars: voiceInfo.data?.speechMaxChars || undefined,
    ask: voiceAsk,
    // Громкость речи (RMS обычно 0,02–0,2) → 0…1
    onLevel: (level) => {
      if (level > 0 || mic.current != null) mic.current = Math.min(1, level * 6)
    },
    onEnd: (why) => {
      if (why === 'stop') setStage(false)
    },
  })
  const talkState = talk.state
  const heardNow = talk.interim
  const orbLevel = () => (talkState === 'speaking' ? appSpeaker().level() : talkState === 'listening' ? mic.current : null)
  // Толчки шара: каждое распознанное или произнесённое слово
  const orbBeat = () => appSpeaker().words() + heardNow.length
  const openStage = () => {
    talk.clear()
    freshTalk.current = true
    setStage(true)
    talk.start()
  }
  const closeStage = () => {
    talk.stop()
    setStage(false)
  }
  const talking = talk.state !== 'off'
  // Пока идёт разговор, имя не ждём (voice/WakeIndicator)
  useEffect(() => {
    setTalking(talking)
    return () => setTalking(false)
  }, [talking])
  const tap = (line: number, button: ChatButton) => {
    // Подсказка разговора («Ещё не подтверждено») своё сказала: на карточку отвечают
    if (!talking) talk.clear()
    if (button.data) press.mutate({ line, button })
    else if (button.link) {
      onClose()
      onOpenLink?.(button.link)
    } else if (button.url) openLink(button.url)
  }
  const t = thread.data?.ticket
  const messages = id == null ? [] : thread.data?.messages ?? []
  // Разговор ещё не начат: день, готовые вопросы, как спросить
  const start = id == null && lines.length === 0
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // К последней реплике. Пока её нет — окно открывается с начала: сверху день и готовые вопросы
    if (!start) end.current?.scrollIntoView?.({ block: 'end' })
  }, [start, messages.length, ask.isPending, lines.length, assist.isPending, talking])
  useLayoutEffect(() => {
    const el = field.current
    if (!el) return
    el.style.height = ''
    if (el.scrollHeight > el.clientHeight) el.style.height = `${Math.min(el.scrollHeight + 2, 200)}px`
  }, [text])
  const left = info.data ? Math.max(0, info.data.dailyLimit - info.data.usedToday) : null
  const closed = t?.status === 'CLOSED'
  const busy = ask.isPending || assist.isPending || quick.isPending
  // Открыта переписка с техподдержкой — дописываем в неё; иначе — сначала ассистенту
  const send = (q: string) => {
    if (!q.trim() || busy) return
    if (!talking) talk.clear()
    if (id == null) assist.mutate(q.trim())
    else ask.mutate(q.trim())
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    send(text)
  }
  // «Альтрон» есть там, где устройство умеет слушать; в закрытой переписке спрашивать некого
  const canTalk = Boolean(me?.doctor) && !voiceInfo.isPending && talk.supported && !closed
  // «Помощь → Альтрон»: окно открылось уже с просьбой говорить — начинаем, как только знаем, кто распознаёт речь
  // (звук «разбудили» в самом нажатии). Одна просьба — один разговор: номер запоминаем
  const startTalk = talk.start
  const clearTalk = talk.clear
  const voiceDone = useRef(0)
  // Экран разговора открываем при отрисовке, а не в эффекте: пришла новая просьба (номер сменился) — сцена сразу на месте
  const [voiceShown, setVoiceShown] = useState(0)
  if (voice && voiceShown !== voice && !voiceInfo.isPending) {
    setVoiceShown(voice)
    if (canTalk) setStage(true)
  }
  useEffect(() => {
    if (!voice || voiceDone.current === voice || voiceInfo.isPending) return
    voiceDone.current = voice
    if (!canTalk) return
    clearTalk()
    freshTalk.current = true
    startTalk()
  }, [voice, canTalk, voiceInfo.isPending, startTalk, clearTalk])
  const deaf = voice != null && Boolean(me?.doctor) && !voiceInfo.isPending && !talk.supported
  const ready = chips.data ?? []
  const readyChip = (c: QuickChip) => (
    <button key={c.id} type="button" className="chip-btn" disabled={busy} onClick={() => quick.mutate(c)}>{c.label}</button>
  )
  const counter = left != null && info.data?.ai ? <span className="hint help-chat-left">{left === 0 ? 'Вопросы на сегодня закончились' : `Осталось сегодня: ${left}`}</span> : null
  const newQuestion = () => {
    setId(undefined)
    setText('')
    setLines([])
    ask.reset()
  }
  return (
    <aside ref={box} className="panel help-chat" aria-label="Помощь" tabIndex={-1}>
      <header className="panel-head" data-sheet-grip="">
        <h2>Tish AI</h2>
        {/* Телефон — в шапке: внизу счётчик занимал отдельную строку и теснил готовые вопросы */}
        {phone && counter}
        <button type="button" className="btn ghost" aria-label="Закрыть" onClick={onClose}>✕</button>
      </header>
      {/* Прокручивается только это: поле вопроса, «Спросить» и микрофон прижаты к низу окна, их не надо искать (2026-12-22) */}
      <div className="help-chat-body" data-no-sheet-swipe="">
      {info.data && !info.data.ai && (
        <p className="hint" role="note">Помощник сейчас не отвечает сам — вопрос сразу уйдёт команде Tish, ответ придёт сюда и в Telegram.</p>
      )}
      {start && (
        <>
          {me?.doctor && <DayCard me={me} onOpen={(link) => { onClose(); onOpenLink?.(link) }}
            onQuick={(code) => { const c = chips.data?.find((x) => x.id === code); if (c && !busy) quick.mutate(c) }} />}
          {/* Готовые вопросы — сразу под днём, пояснения ниже: под ними вопросы уходили за край окна (владелец 2026-12-26) */}
          {ready.length > 0 && <p className="help-chat-free">Готовые вопросы <span className="hint">· ⚡ не тратят лимит</span></p>}
          <div className="help-chat-chips" role="group" aria-label="Быстрые вопросы">
            {ready.length > 0 ? (
              <>
                {(phone || allChips ? ready : ready.slice(0, QUICK_SHOWN)).map(readyChip)}
                {!phone && ready.length > QUICK_SHOWN && (
                  <button type="button" className="chip-btn ghost" aria-expanded={allChips} onClick={() => setAllChips(!allChips)}>
                    {allChips ? 'Меньше ▴' : 'Ещё вопросы ▾'}
                  </button>
                )}
              </>
            ) : chips.isPending ? null : (
              FALLBACK.map((c) => <button key={c} type="button" className="chip-btn" disabled={busy} onClick={() => send(c)}>{c}</button>)
            )}
          </div>
          <p className="hint">Или спросите словами: «запиши Бакыта на пятницу в 15:00», «Асель не пришла», как что-то сделать в Tish. Изменения — только после вашего «✅ Да».</p>
          {NOTE}
        </>
      )}
      {thread.error && <p className="error">{thread.error.message}</p>}
      <div className="ticket-thread" aria-live="polite">
        {lines.map((l) => (
          <div key={`a${l.key}`} className={l.mine ? 'ticket-msg assist-msg mine' : 'ticket-msg assist-msg from-platform'}>
            {!l.mine && <p className="hint">Tish AI{l.template && <span className="assist-template"> · ⚡ без ИИ — лимит не тратится</span>}</p>}
            <p className="assist-text"><LinkedText text={l.text} /></p>
            {l.rows && l.rows.length > 0 && (
              <div className="assist-buttons">
                {l.rows.map((row, r) => (
                  <div key={r} className="assist-row">
                    {row.map((b, i) => (
                      <button key={i} type="button" className={b.text.startsWith('✅ Да') ? 'btn primary' : 'btn'} disabled={press.isPending}
                        onClick={() => tap(l.key, b)}>{b.text}{b.url ? ' ↗' : ''}</button>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
        {(assist.isPending || quick.isPending) && <p className="hint"><Spinner />{quick.isPending ? 'Считаем…' : 'Ассистент думает…'}</p>}
        {/* Вопрос, ушедший из чата ассистента в обращение, уже показан выше своим пузырём — второй раз не повторяем (2026-12-17) */}
        {messages.filter((m) => m.fromPlatform || !lines.some((l) => l.mine && l.text.trim() === m.text?.trim())).map((m) => (
          <div key={m.id} className={m.fromPlatform ? 'ticket-msg from-platform' : 'ticket-msg'}>
            <p className="hint">{m.fromBot ? '🤖 ' : ''}{m.author} · {m.createdAt ? `${shortDate(m.createdAt)} ${timeOf(m.createdAt)}` : ''}</p>
            <p><LinkedText text={m.text ?? ''} /></p>
          </div>
        ))}
        {ask.isPending && <p className="hint"><Spinner />{info.data?.ai === false ? 'Отправляем…' : 'Помощник думает…'}</p>}
        <div ref={end} />
      </div>
      {t?.escalated && !closed && (
        <p className="tone-wait" role="status">Вопрос передан команде Tish — ответ придёт сюда и в Telegram.</p>
      )}
      </div>
      {stage && (
        <AltronStage me={me} state={talk.state} heard={talk.interim} asked={talk.asked} answer={talk.answer} note={talk.note}
          interruptible={talk.interruptible}
          level={orbLevel} beat={orbBeat} chips={chips.data ?? []}
          onTap={talking ? talk.tap : () => talk.start()}
          onChoose={(action, label) => talk.press(action, label)}
          onQuick={(chip) => talk.press(() => voiceQuick(chip), chip.label)}
          onOpen={(link) => {
            closeStage()
            onClose()
            onOpenLink?.(link)
          }}
          onStop={closeStage} onClose={closeStage} />
      )}
      {closed ? (
        <div className="actions help-chat-foot" data-no-sheet-swipe="">
          <p className="hint">Вопрос закрыт.</p>
          <button type="button" className="btn primary" onClick={newQuestion}>Новый вопрос</button>
        </div>
      ) : (
        <form className="form help-chat-foot" data-no-sheet-swipe="" onSubmit={submit}>
          {/* Телефон, разговор уже идёт: готовые вопросы остаются под рукой — одной строкой над полем */}
          {phone && id == null && !start && ready.length > 0 && (
            <div className="help-chat-chips help-chat-strip" role="group" aria-label="Быстрые вопросы">{ready.map(readyChip)}</div>
          )}
          {!stage && talk.note && <p className="hint talk-note" role="status">{talk.note}</p>}
          {deaf && <p className="hint talk-note" role="status">«{VOICE_NAME}» на этом устройстве не слышит: распознавания речи нет. Напишите вопрос — отвечу текстом.</p>}
          <label className="field"><span className={phone ? 'sr-only' : undefined}>{id == null ? 'Ваш вопрос' : 'Дописать'}</span>
            <textarea ref={field} rows={phone ? 1 : 2} maxLength={info.data?.maxLength ?? 1000} required autoFocus={!phone} value={text}
              placeholder={id == null ? 'Например: что у меня сегодня?' : 'Например: как принять доплату?'} onChange={(e) => setText(e.target.value)} /></label>
          {!start && (!phone || id != null) && NOTE}
          {ask.error && <p className="error" role="alert">{ask.error.fieldErrors?.text ?? ask.error.message}</p>}
          <div className="actions help-chat-send">
            <button type="submit" className="btn primary" disabled={busy || !text.trim() || (id != null && left === 0)}>Спросить</button>
            {canTalk && (
              <button type="button" className="btn talk-start" onClick={openStage}
                title={`${VOICE_NAME} — разговор голосом: спросите вслух, ответ прозвучит`}><TalkIcon />{VOICE_NAME}</button>
            )}
            {!start && (
              // Телефон — короче: три кнопки в одну строку, а не «Новый вопрос» отдельной
              <button type="button" className="btn" aria-label="Новый вопрос" onClick={newQuestion}>{phone ? '＋ Новый' : 'Новый вопрос'}</button>
            )}
            {!phone && counter}
          </div>
        </form>
      )}
    </aside>
  )
}
