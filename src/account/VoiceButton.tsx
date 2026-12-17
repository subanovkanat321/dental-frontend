import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'

import { api, ApiError, unwrap, upload, type Schemas } from '../api/client'
import { Spinner } from '../layout/Loading'

/** Дольше фраза помощнику не нужна: запись остановится сама (сервер берёт до 2 МБ). */
export const MAX_SECONDS = 60

/** Что умеет записывать браузер: Chrome и Android — webm/opus, iPhone (Safari) — mp4. */
function mimeType(): string | undefined {
  const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']
  return types.find((t) => typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(t))
}

function canRecord(): boolean {
  return typeof window !== 'undefined' && typeof window.MediaRecorder === 'function' && Boolean(navigator.mediaDevices?.getUserMedia)
}

/**
 * Микрофон в чате «Tish AI»: нажал — говорите, нажал ещё раз — запись уходит на распознавание (`POST /api/assist/voice`),
 * текст встаёт в поле — сотрудник видит, что поняли, и сам жмёт «Спросить». Запись нигде не хранится. Нет распознавания
 * на сервере или браузер не умеет записывать — кнопки нет.
 */
export function VoiceButton({ onText }: { onText: (text: string) => void }) {
  const info = useQuery({ queryKey: ['assist-voice'], queryFn: () => unwrap(api.GET('/api/assist/voice')), staleTime: 30 * 60_000, retry: false })
  const [state, setState] = useState<'idle' | 'recording' | 'sending'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [seconds, setSeconds] = useState(0)
  const recorder = useRef<MediaRecorder | null>(null)
  const timer = useRef<number | null>(null)

  const stopTimer = () => {
    if (timer.current != null) window.clearInterval(timer.current)
    timer.current = null
  }
  // Закрыли чат во время записи — отпустить микрофон
  useEffect(() => () => {
    stopTimer()
    const r = recorder.current
    if (r && r.state !== 'inactive') {
      r.onstop = null
      r.stop()
      r.stream.getTracks().forEach((t) => t.stop())
    }
  }, [])

  if (!info.data?.available || !canRecord()) return null

  const send = async (blob: Blob) => {
    setState('sending')
    try {
      const form = new FormData()
      const ext = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm'
      form.append('file', blob, `voice.${ext}`)
      const heard = await upload<Schemas['AssistControllerHeard']>('/api/assist/voice', form)
      onText(heard.text)
    }
    catch (e) {
      setError(e instanceof ApiError ? (e.fieldErrors?.file ?? e.message) : 'Не получилось отправить запись — попробуйте ещё раз')
    }
    finally {
      setState('idle')
    }
  }

  const start = async () => {
    setError(null)
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    }
    catch {
      setError('Нет доступа к микрофону — разрешите его в настройках браузера или напишите словами')
      return
    }
    const type = mimeType()
    const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined)
    const chunks: Blob[] = []
    r.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data) }
    r.onstop = () => {
      stopTimer()
      stream.getTracks().forEach((t) => t.stop())
      recorder.current = null
      const blob = new Blob(chunks, { type: (r.mimeType || type || 'audio/webm').split(';')[0] })
      if (blob.size === 0) {
        setState('idle')
        setError('Не расслышал — скажите ещё раз или напишите словами')
        return
      }
      void send(blob)
    }
    recorder.current = r
    r.start()
    setSeconds(0)
    setState('recording')
    timer.current = window.setInterval(() => {
      setSeconds((s) => {
        if (s + 1 >= MAX_SECONDS) recorder.current?.stop()
        return s + 1
      })
    }, 1000)
  }

  const stop = () => recorder.current?.stop()

  return (
    <>
      {state === 'recording' ? (
        <button type="button" className="btn voice-btn recording" onClick={stop} aria-label="Остановить запись и распознать">
          <span className="voice-dot" aria-hidden="true" />Готово · <span className="num">0:{String(seconds).padStart(2, '0')}</span></button>
      ) : (
        <button type="button" className="btn voice-btn" disabled={state === 'sending'} onClick={() => void start()}
          aria-label="Сказать голосом">
          {state === 'sending' ? <><Spinner />Распознаём…</> : <><MicIcon />Голосом</>}</button>
      )}
      {error && <p className="error voice-error" role="alert">{error}</p>}
    </>
  )
}

const MicIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
    <path fill="currentColor" d="M12 14a3 3 0 0 0 3-3V5a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2Z" />
  </svg>
)
