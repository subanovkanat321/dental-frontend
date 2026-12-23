import { useCallback, useEffect, useRef, useState } from 'react'

import { canListen, listen, type Heard, type Listening } from './listener'
import { VOICE_NAME } from './persona'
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
}

export type TalkSetup = {
  /** Сервер распознаёт речь (иначе браузер) */
  stt: boolean
  /** Сервер озвучивает ответ (иначе голос устройства) */
  tts: boolean
  /** Сколько знаков читаем вслух за раз */
  maxChars?: number
  /** Отправить вопрос помощнику (и показать его с ответом в чате) */
  ask: (question: string) => Promise<TalkAnswer>
  /** Громкость голоса 0…1, пока слушаем (запись для сервера) — кружок «дышит» */
  onLevel?: (level: number) => void
}

export const GREETING = 'Слушаю.'
export const CONFIRM_QUESTION = 'Подтвердить? Скажите «да» или «нет».'
export const NOTE_DENIED = 'Нет доступа к микрофону — разрешите его в настройках браузера или напишите вопрос'
export const NOTE_SILENT = `Вопроса не слышно — нажмите «${VOICE_NAME}» и говорите`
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
    setState('off')
    setInterim('')
  }, [])
  // Закрыли чат посреди разговора — отпустить микрофон и замолчать
  useEffect(() => stop, [stop])

  const start = useCallback(() => {
    const { stt, tts } = latest.current
    const mine = ++run.current
    const alive = () => run.current === mine
    const voice = appSpeaker()
    voice.begin({ server: tts })
    // Прямо в нажатии: дальше звук и голос работают без нажатий
    voice.unlock()
    setNote(null)
    const say = async (text: string) => {
      setState('speaking')
      const spoken = await voice.speak(speakable(text, latest.current.maxChars ?? SPEECH_MAX_CHARS))
      if (alive() && !spoken) setNote(NOTE_MUTE)
    }
    const hear = async (): Promise<Heard> => {
      setInterim('')
      setState('listening')
      await voice.cue()
      if (!alive()) return { error: 'silent' }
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
      let asked = false
      let pending: TalkAnswer | null = null
      await say(GREETING)
      while (alive()) {
        const heard = await hear()
        if (!alive()) return
        latest.current.onLevel?.(0)
        if ('error' in heard) {
          // Промолчали после ответа — разговор окончен молча; не сказали ничего с самого начала — подскажем
          setNote(heard.error === 'denied' ? NOTE_DENIED : heard.error === 'failed' ? NOTE_FAILED : asked ? null : NOTE_SILENT)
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
          break
        }
        asked = true
        setInterim(question)
        setState('thinking')
        let answer: TalkAnswer
        try {
          const decision = yesNo(question)
          const choice = pending?.choices?.length ? pickChoice(question, pending.choices.map((c) => c.label)) : -1
          if (decision === 'yes' && pending?.yes) answer = await pending.yes()
          else if (decision === 'no' && pending?.no) answer = await pending.no()
          else if (choice >= 0) answer = await pending!.choices![choice]!.pick()
          else answer = await latest.current.ask(question)
        } catch {
          answer = { text: ASK_FAILED }
        }
        if (!alive()) return
        pending = answer
        setInterim('')
        await say(spokenAnswer(answer))
      }
      if (alive()) {
        setState('off')
        setInterim('')
      }
    })()
  }, [])

  /** Нажатие на кружок: пока слушает — «я договорил»; пока говорит — перебить и слушать дальше. */
  const tap = useCallback(() => {
    if (state === 'listening') listening.current?.stop()
    else if (state === 'speaking') appSpeaker().stop()
  }, [state])

  return { state, interim, note, start, stop, tap, supported: canListen(setup.stt) }
}
