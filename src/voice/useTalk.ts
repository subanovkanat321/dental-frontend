import { useCallback, useEffect, useRef, useState } from 'react'

import { canListen, listen, recordsForServer, type Heard, type Listening } from './listener'
import { appSpeaker } from './speaker'
import { choicesPhrase, isStopPhrase, pickChoice, speakable, SPEECH_MAX_CHARS, stripWakeWord, yesNo } from './speechText'

/**
 * «Альтрон» — разговор с помощником Tish голосом (2026-12-23, владелец: «голосовой помощник… должен голосом отвечать»;
 * имя — voice/persona.ts). Нажали один раз — дальше руки свободны: слушает → думает → отвечает вслух → снова слушает. Замолчали —
 * разговор заканчивается сам: микрофон не остаётся включённым (в кабинете пациенты). Постоянного прослушивания имени
 * нет по той же причине — разговор начинает нажатие.
 * <p>
 * Изменения (записать, перенести, отменить) — как в чате, только после подтверждения: «Альтрон» читает карточку и
 * спрашивает «Подтвердить?»; «да» / «нет» — короткой фразой целиком (yesNo). Вариант внутри карточки (пациент, время)
 * можно назвать — номером или названием (pickChoice). Всё остальное — новый вопрос.
 */
export type TalkState = 'off' | 'listening' | 'thinking' | 'speaking'

/** Ответ помощника для голоса: что сказать и что можно ответить голосом на его карточку. */
export type TalkAnswer = {
  text: string
  /** «✅ Да» карточки */
  yes?: () => Promise<TalkAnswer>
  /** «✖ Отмена» карточки */
  no?: () => Promise<TalkAnswer>
  /** Варианты внутри карточки: пациент, врач, время, способ оплаты */
  choices?: { label: string; pick: () => Promise<TalkAnswer> }[]
  /** Кнопки-переходы карточки («Открыть приём»): голосом их не нажать — на экране «Альтрона» нажимают пальцем */
  links?: { label: string; link?: string; url?: string }[]
  /** Ответ посчитала программа по данным клиники, а не ИИ */
  template?: boolean
}

/** Чем закончился разговор: сказали «стоп», промолчали или что-то не сработало (микрофон, распознавание). */
export type TalkEnd = 'stop' | 'silent' | 'failed'

export type TalkSetup = {
  /** Сервер распознаёт речь (иначе браузер) */
  stt: boolean
  /** Сервер озвучивает ответ (иначе голос устройства) */
  tts: boolean
  /** Сколько знаков читаем вслух за раз */
  maxChars?: number
  /** Отправить вопрос помощнику (и показать его с ответом в чате) */
  /** @param variants другие варианты той же фразы от распознавания — сервер выберет понятный */
  ask: (question: string, variants?: string[]) => Promise<TalkAnswer>
  /** Громкость голоса 0…1, пока слушаем (запись для сервера) — шар движется с голосом */
  onLevel?: (level: number) => void
  /** Разговор закончился сам (не кнопкой «Закончить»): «стоп» — экран можно закрыть */
  onEnd?: (why: TalkEnd) => void
}

export const GREETING = 'Слушаю.'
export const CONFIRM_QUESTION = 'Подтвердить? Скажите «да» или «нет».'
export const NOTE_DENIED = 'Нет доступа к микрофону — разрешите его в настройках браузера или напишите вопрос'
export const NOTE_SILENT = 'Вопроса не слышно — попробуйте ещё раз и говорите чуть громче'
export const NOTE_FAILED = 'Не получилось распознать речь — попробуйте ещё раз или напишите вопрос'
export const NOTE_MUTE = 'Голоса на этом устройстве нет — ответы читайте на экране'
const ASK_FAILED = 'Не получилось ответить. Попробуйте ещё раз.'

/** Что «Альтрон» произносит на ответ: текст и, если это карточка, что с ней можно сделать голосом. */
export function spokenAnswer(answer: TalkAnswer): string {
  // С новой строки: текст карточки и вопрос — отдельные фразы (speakable ставит между ними точку)
  if (answer.yes) return `${answer.text}\n${CONFIRM_QUESTION}`
  if (answer.choices?.length) return `${answer.text}\n${choicesPhrase(answer.choices.map((c) => c.label))}`
  return answer.text
}

export function useTalk(setup: TalkSetup) {
  const [state, setState] = useState<TalkState>('off')
  /** Что слышно прямо сейчас (распознавание браузера) или только что услышанный вопрос */
  const [interim, setInterim] = useState('')
  /** Подсказка: почему остановились или почему молчим */
  const [note, setNote] = useState<string | null>(null)
  /** Последний вопрос (или подпись нажатой подсказки) и ответ на него — экран «Альтрона» держит их на виду */
  const [asked, setAsked] = useState('')
  const [answer, setAnswer] = useState<TalkAnswer | null>(null)
  // То же состояние без ожидания отрисовки — для нажатий
  const now = useRef<TalkState>('off')
  const set = useCallback((next: TalkState) => {
    now.current = next
    setState(next)
  }, [])
  // Нажали кнопку карточки или подсказку: её ответ идёт вне очереди, «Альтрон» прерывается
  const manual = useRef<(() => Promise<TalkAnswer>) | null>(null)
  // Номер разговора: stop() и новый start() обрывают прежний цикл
  const run = useRef(0)
  const listening = useRef<Listening | null>(null)
  const latest = useRef(setup)
  useEffect(() => { latest.current = setup })

  const stop = useCallback(() => {
    run.current++
    listening.current?.cancel()
    listening.current = null
    appSpeaker().stop()
    latest.current.onLevel?.(0)
    manual.current = null
    set('off')
    setInterim('')
  }, [set])
  // Закрыли чат посреди разговора — отпустить микрофон и замолчать
  useEffect(() => stop, [stop])

  /** @param first начать сразу с этого ответа (нажали подсказку на экране), без «Слушаю» */
  const start = useCallback((first?: () => Promise<TalkAnswer>) => {
    const { stt, tts } = latest.current
    const mine = ++run.current
    const alive = () => run.current === mine
    const voice = appSpeaker()
    // Прежний разговор ещё слушает или договаривает — оборвать: на новый вопрос не должен звучать старый ответ
    listening.current?.cancel()
    listening.current = null
    voice.stop()
    voice.begin({ server: tts, warm: GREETING })
    // Прямо в нажатии: дальше звук и голос работают без нажатий
    voice.unlock()
    setNote(null)
    const say = async (text: string) => {
      set('speaking')
      const spoken = await voice.speak(speakable(text, latest.current.maxChars ?? SPEECH_MAX_CHARS))
      if (alive() && !spoken) setNote(NOTE_MUTE)
    }
    const hear = async (): Promise<Heard> => {
      setInterim('')
      set('listening')
      // Запись для сервера ждёт конца сигнала — иначе он попал бы в неё и сошёл за начало речи. Браузер распознаёт сам и на
      // сигнал не отзывается: слушать начинаем сразу — кто заговорил, едва услышав сигнал, первого слова не теряет
      if (recordsForServer(stt)) await voice.cue()
      else void voice.cue()
      // Пока звучал сигнал, разговор закончили или нажали кнопку на экране — слушать уже незачем
      if (!alive() || manual.current) return { error: 'silent' }
      const l = listen({
        server: stt,
        onInterim: (t) => { if (alive()) setInterim(t) },
        onLevel: (v) => { if (alive()) latest.current.onLevel?.(v) },
      })
      listening.current = l
      const heard = await l.result
      if (listening.current === l) listening.current = null
      return heard
    }
    void (async () => {
      // Был ли уже хоть один вопрос (для подсказки «не услышал»)
      let anyQuestion = false
      // Карточка, на которую можно ответить словом: держим в объекте — присваивает её reply(), читает цикл
      const held: { card: TalkAnswer | null } = { card: null }
      let ended: TalkEnd = 'silent'
      /** Получить ответ и произнести его; false — разговор за это время прервали. */
      const reply = async (get: () => Promise<TalkAnswer>): Promise<boolean> => {
        anyQuestion = true
        set('thinking')
        // Прежний ответ с экрана убираем: под новым вопросом он сбивал бы с толку
        setAnswer(null)
        let answer: TalkAnswer
        try {
          answer = await get()
        } catch {
          answer = { text: ASK_FAILED }
        }
        if (!alive()) return false
        held.card = answer
        setAnswer(answer)
        setInterim('')
        await say(spokenAnswer(answer))
        return alive()
      }
      if (first) {
        if (!(await reply(first))) return
      } else await say(GREETING)
      while (alive()) {
        // Нажали кнопку карточки или подсказку, пока «Альтрон» говорил
        if (manual.current) {
          const act = manual.current
          manual.current = null
          if (!(await reply(act))) return
          continue
        }
        const heard = await hear()
        if (!alive()) return
        latest.current.onLevel?.(0)
        // …или пока слушал: запись бросили ради нажатия — это не «промолчали»
        if (manual.current) continue
        if ('error' in heard) {
          // Промолчали после ответа — разговор окончен молча; не сказали ничего с самого начала — подскажем
          setNote(heard.error === 'denied' ? NOTE_DENIED : heard.error === 'failed' ? NOTE_FAILED : anyQuestion ? null : NOTE_SILENT)
          ended = heard.error === 'silent' ? 'silent' : 'failed'
          break
        }
        const question = stripWakeWord(heard.text)
        // Только обращение по имени — ждём сам вопрос
        if (!question) {
          await say(GREETING)
          continue
        }
        if (isStopPhrase(question)) {
          await say('Хорошо.')
          ended = 'stop'
          break
        }
        setInterim(question)
        setAsked(question)
        const card = held.card
        // Запасные варианты той же фразы — без обращения и без повторов главного
        const variants = (heard.variants ?? []).map(stripWakeWord).filter((v) => v && v !== question)
        // Короткое слово распознаётся хуже всего («да» → «та», «до»): на одно слово в ответ на карточку смотрим и запасные
        // варианты. Длинную фразу так не перечитываем — случайное «да» из запасного варианта подтвердило бы запись
        const said = question.trim().includes(' ') ? [question] : [question, ...variants.filter((v) => !v.trim().includes(' '))]
        const decision = said.map((v) => yesNo(v, card?.text)).find((d) => d !== null) ?? null
        const labels = card?.choices?.map((c) => c.label) ?? []
        const choice = labels.length > 0 ? said.map((v) => pickChoice(v, labels)).find((c) => c >= 0) ?? -1 : -1
        const get = decision === 'yes' && card?.yes ? card.yes
          : decision === 'no' && card?.no ? card.no
            : choice >= 0 ? card!.choices![choice]!.pick
              : () => latest.current.ask(question, variants.length > 0 ? variants : undefined)
        if (!(await reply(get))) return
      }
      if (alive()) {
        set('off')
        setInterim('')
        latest.current.onEnd?.(ended)
      }
    })()
  }, [set])

  /**
   * Нажатие на экране вместо слова: кнопка карточки («Да», вариант) или подсказка («Кто следующий?»). «Альтрон»
   * замолкает или перестаёт слушать и отвечает на нажатие; разговор не шёл — начинается с этого ответа.
   *
   * @param label что показать как вопрос (подпись кнопки)
   */
  const press = useCallback((action: () => Promise<TalkAnswer>, label?: string) => {
    // Уже отвечает — второе нажатие не ставим в очередь: ответ на первое изменит карточку
    if (now.current === 'thinking') return
    if (label) setAsked(label)
    if (now.current === 'off') {
      start(action)
      return
    }
    manual.current = action
    listening.current?.cancel()
    appSpeaker().stop()
  }, [start])

  /** Новый разговор с чистого листа: прошлый вопрос и ответ с экрана убрать. */
  const clear = useCallback(() => {
    setAsked('')
    setAnswer(null)
    setNote(null)
  }, [])

  /** Нажатие на шар: пока слушает — «я договорил»; пока говорит — перебить и слушать дальше. */
  const tap = useCallback(() => {
    if (state === 'listening') listening.current?.stop()
    else if (state === 'speaking') appSpeaker().stop()
  }, [state])

  return { state, interim, note, asked, answer, start, stop, tap, press, clear, supported: canListen(setup.stt) }
}
