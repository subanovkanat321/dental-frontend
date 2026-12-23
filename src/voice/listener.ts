import { ApiError, upload, type Schemas } from '../api/client'
import { speechRecognition, type Recognition } from '../lib/speech'
import { canRecord, recordingFileName, recordingMimeType, SPEECH_AUDIO, watchSpeechEnd } from '../lib/voiceRecording'

/**
 * Одна реплика человека для «Альтрона»: слушаем, пока говорит, замолчал — возвращаем текст. Распознаёт сервер
 * (`POST /api/assist/voice`, если включено распознавание) или сам браузер (Web Speech) — как кнопка «Голосом» в чате.
 * Запись нигде не хранится.
 */
export type Heard =
  | { text: string }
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
}

/** Может ли это устройство слушать: запись для сервера или распознавание браузера. */
export function canListen(server: boolean): boolean {
  return (server && canRecord()) || speechRecognition() != null
}

/** Есть ли у устройства хоть что-то для голоса — пока не знаем, распознаёт ли сервер (пункт «Альтрон» в «Помощи»). */
export function mayListen(): boolean {
  return canRecord() || speechRecognition() != null
}

export function listen(options: ListenOptions): Listening {
  return options.server && canRecord() ? record(options) : recognize(options)
}

/** Запись с микрофона → сервер. Тишина после речи останавливает запись сама (lib/voiceRecording). */
function record({ onLevel }: ListenOptions): Listening {
  let recorder: MediaRecorder | null = null
  let unwatch: (() => void) | null = null
  let cancelled = false
  let stopRequested = false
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
    unwatch = watchSpeechEnd(stream, stop, onLevel)
    timer = window.setTimeout(stop, MAX_LISTEN_MS)
    // «Стоп» успели нажать, пока браузер спрашивал доступ к микрофону
    if (stopRequested) stop()
    await stopped
    window.clearTimeout(timer)
    unwatch()
    release()
    onLevel?.(0)
    if (cancelled) return { error: 'silent' }
    const blob = new Blob(chunks, { type: (r.mimeType || type || 'audio/webm').split(';')[0] })
    if (blob.size === 0) return { error: 'silent' }
    try {
      const form = new FormData()
      form.append('file', blob, recordingFileName(blob.type))
      const heard = await upload<Schemas['AssistControllerHeard']>('/api/assist/voice', form)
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

/** Распознавание браузера: одна фраза, промежуточный текст — сразу на экран. */
function recognize({ onInterim }: ListenOptions): Listening {
  const Speech = speechRecognition()
  if (!Speech) return { result: Promise.resolve({ error: 'failed' }), stop() {}, cancel() {} }
  let listener: Recognition | null = null
  let cancelled = false
  let timer: number | undefined
  const result = new Promise<Heard>((resolve) => {
    const l = new Speech()
    listener = l
    l.lang = 'ru-RU'
    l.continuous = false
    l.interimResults = true
    const said: string[] = []
    let problem: 'denied' | 'failed' | null = null
    l.onresult = (e) => {
      let interim = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]
        if (!r) continue
        if (r.isFinal) said.push(r[0].transcript.trim())
        else interim += r[0].transcript
      }
      onInterim?.([...said, interim.trim()].filter(Boolean).join(' '))
    }
    l.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') problem = 'denied'
      // no-speech — промолчали, aborted — остановили сами: не сбой
      else if (e.error !== 'no-speech' && e.error !== 'aborted') problem = 'failed'
    }
    l.onend = () => {
      window.clearTimeout(timer)
      listener = null
      const text = said.filter(Boolean).join(' ').trim()
      if (cancelled) resolve({ error: 'silent' })
      else if (text) resolve({ text })
      else resolve({ error: problem ?? 'silent' })
    }
    try {
      l.start()
      timer = window.setTimeout(() => l.stop(), MAX_LISTEN_MS)
    } catch {
      listener = null
      resolve({ error: 'failed' })
    }
  })
  return {
    result,
    stop: () => listener?.stop(),
    cancel() {
      cancelled = true
      listener?.stop()
    },
  }
}
