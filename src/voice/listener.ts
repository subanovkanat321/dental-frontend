import { ApiError, upload, type Schemas } from '../api/client'
import { speechRecognition, type Recognition } from '../lib/speech'
import { canRecord, END_SILENCE_MS, recordingFileName, recordingMimeType, SPEECH_AUDIO, VISIT_SILENCE_MS, watchSpeechEnd } from '../lib/voiceRecording'
import { alternatives, CONTINUE_WAIT_MS, HEARD_VARIANTS, MAX_CONTINUES, phraseVariants, unfinished as cutOff } from './heard'

/**
 * Одна реплика человека для «Альтрона»: слушаем, пока говорит, замолчал — возвращаем текст. Распознаёт сервер
 * (`POST /api/assist/voice`, если включено распознавание) или сам браузер (Web Speech).
 * Запись нигде не хранится.
 */
export type Heard =
  /** variants — другие варианты той же фразы от распознавания браузера (voice/heard.ts): какой верный, решает сервер */
  | { text: string; variants?: string[] }
  /** denied — нет доступа к микрофону; silent — ничего не сказали или не расслышали; failed — сбой сети или сервиса */
  | { error: 'denied' | 'silent' | 'failed' }

export type Listening = {
  result: Promise<Heard>
  /** Договорил — распознать то, что уже сказано (нажали на кружок). */
  stop: () => void
  /** Бросить без распознавания (закончили разговор, закрыли чат). */
  cancel: () => void
}

/** Дольше одна реплика не нужна. */
export const MAX_LISTEN_MS = 45_000

export type ListenOptions = {
  /** Распознаёт сервер; иначе — браузер */
  server: boolean
  /** Что слышно прямо сейчас (только распознавание браузера) — показать под кружком */
  onInterim?: (text: string) => void
  /** Громкость 0…1 (только запись для сервера) — кружок «дышит» голосом */
  onLevel?: (level: number) => void
  /** О чём говорят: на приёме сервер ждёт слова врача (зубы, работы, лекарства), а пауза посреди фразы может быть длиннее */
  topic?: 'VISIT'
  /** Фраза оборвана — дослушать (только распознавание браузера) */
  unfinished?: (text: string) => boolean
}

/** Может ли это устройство слушать: запись для сервера или распознавание браузера. */
export function canListen(server: boolean): boolean {
  return (server && canRecord()) || speechRecognition() != null
}

/** Есть ли у устройства хоть что-то для голоса — пока не знаем, распознаёт ли сервер (пункт «Альтрон» в «Помощи»). */
export function mayListen(): boolean {
  return canRecord() || speechRecognition() != null
}

/** Слушаем записью для сервера (а не распознаванием браузера): сервер распознаёт и устройство умеет записывать. */
export function recordsForServer(server: boolean): boolean {
  return server && canRecord()
}

export function listen(options: ListenOptions): Listening {
  return recordsForServer(options.server) ? record(options) : recognize(options)
}

/** Запись с микрофона → сервер. Тишина после речи останавливает запись сама (lib/voiceRecording). */
function record({ onLevel, topic }: ListenOptions): Listening {
  let recorder: MediaRecorder | null = null
  let unwatch: (() => void) | null = null
  let cancelled = false
  let stopRequested = false
  // Полная тишина: распознавать нечего, а на тишине распознавание ещё и выдумывает слова
  let silence = false
  let timer: number | undefined
  const stop = () => {
    stopRequested = true
    if (recorder && recorder.state !== 'inactive') recorder.stop()
  }
  const result = (async (): Promise<Heard> => {
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: SPEECH_AUDIO })
    } catch {
      return { error: 'denied' }
    }
    const release = () => stream.getTracks().forEach((t) => t.stop())
    if (cancelled) {
      release()
      return { error: 'silent' }
    }
    const type = recordingMimeType()
    const chunks: Blob[] = []
    const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined)
    recorder = r
    r.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data) }
    const stopped = new Promise<void>((resolve) => { r.onstop = () => resolve() })
    r.start()
    unwatch = watchSpeechEnd(stream, (why) => {
      silence = why === 'silence'
      stop()
    }, onLevel, topic ? VISIT_SILENCE_MS : END_SILENCE_MS)
    timer = window.setTimeout(stop, MAX_LISTEN_MS)
    // «Стоп» успели нажать, пока браузер спрашивал доступ к микрофону
    if (stopRequested) stop()
    await stopped
    window.clearTimeout(timer)
    unwatch()
    release()
    onLevel?.(0)
    if (cancelled || silence) return { error: 'silent' }
    const blob = new Blob(chunks, { type: (r.mimeType || type || 'audio/webm').split(';')[0] })
    if (blob.size === 0) return { error: 'silent' }
    try {
      const form = new FormData()
      form.append('file', blob, recordingFileName(blob.type))
      const heard = await upload<Schemas['AssistControllerHeard']>(`/api/assist/voice${topic ? `?topic=${topic}` : ''}`, form)
      return heard.text.trim() ? { text: heard.text.trim() } : { error: 'silent' }
    } catch (e) {
      // 422 — не расслышали (тишина, шум): это не сбой
      return { error: e instanceof ApiError && e.status === 422 ? 'silent' : 'failed' }
    }
  })()
  return {
    result,
    stop,
    cancel() {
      cancelled = true
      stop()
    },
  }
}

/**
 * Распознавание браузера: одна фраза, промежуточный текст — сразу на экран. Браузер заканчивает слушать на первой паузе;
 * если фраза при этом явно оборвана («запиши Асанова на…»), слушаем дальше и склеиваем (voice/heard.ts). У каждой части
 * берём не один вариант, а несколько — выбирает сервер.
 */
function recognize({ onInterim, unfinished = cutOff }: ListenOptions): Listening {
  const Speech = speechRecognition()
  if (!Speech) return { result: Promise.resolve({ error: 'failed' }), stop() {}, cancel() {} }
  let listener: Recognition | null = null
  let cancelled = false
  // «Договорил» (нажали на шар) или вышло время — продолжения не ждём
  let stopped = false
  let limit: number | undefined
  let waiting: number | undefined
  const result = new Promise<Heard>((resolve) => {
    // Части фразы по порядку; у каждой — варианты распознавания, первый — главный
    const parts: string[][] = []
    let problem: 'denied' | 'failed' | null = null
    let continues = 0
    const said = () => parts.map((p) => p[0]).join(' ').trim()
    const finish = () => {
      window.clearTimeout(limit)
      window.clearTimeout(waiting)
      listener = null
      const text = said()
      if (cancelled) resolve({ error: 'silent' })
      else if (text) {
        const variants = phraseVariants(parts)
        resolve(variants.length > 0 ? { text, variants } : { text })
      } else resolve({ error: problem ?? 'silent' })
    }
    /** @param more это продолжение оборванной фразы: молчат — долго не ждём */
    const session = (more: boolean) => {
      const l = new Speech()
      listener = l
      l.lang = 'ru-RU'
      l.continuous = false
      l.interimResults = true
      l.maxAlternatives = HEARD_VARIANTS
      // Что слышно в этой части, но ещё не окончательно
      let interim = ''
      let heardNow = false
      l.onresult = (e) => {
        interim = ''
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i]
          if (!r) continue
          if (r.isFinal) {
            const found = alternatives(r)
            if (found.length > 0) parts.push(found)
          } else interim += r[0].transcript
        }
        interim = interim.trim()
        // Заговорили — дальше конец фразы определяет сам браузер
        heardNow = true
        window.clearTimeout(waiting)
        onInterim?.([said(), interim].filter(Boolean).join(' '))
      }
      l.onerror = (e) => {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') problem = 'denied'
        // no-speech — промолчали, aborted — остановили сами: не сбой
        else if (e.error !== 'no-speech' && e.error !== 'aborted') problem = 'failed'
      }
      l.onend = () => {
        window.clearTimeout(waiting)
        // Браузер закончил, не отметив последние слова окончательными (бывает в Safari) — берём, что слышали
        if (interim) parts.push([interim])
        if (!cancelled && !stopped && !problem && (heardNow || !more) && continues < MAX_CONTINUES && unfinished(said())) {
          continues++
          session(true)
          return
        }
        finish()
      }
      try {
        l.start()
        if (more) waiting = window.setTimeout(() => l.stop(), CONTINUE_WAIT_MS)
      } catch {
        // Продолжение не началось — отдаём, что уже услышали; не началась сама фраза — сбой
        if (!more) problem = 'failed'
        finish()
      }
    }
    limit = window.setTimeout(() => {
      stopped = true
      listener?.stop()
    }, MAX_LISTEN_MS)
    session(false)
  })
  return {
    result,
    stop() {
      stopped = true
      listener?.stop()
    },
    cancel() {
      cancelled = true
      listener?.stop()
    },
  }
}
