/**
 * Запись голоса для помощника (VoiceButton): как включить микрофон и как понять, что человек договорил.
 * Врач в перчатках нажимает один раз, говорит и замолкает — запись останавливается сама, телефон трогать не нужно.
 */

/** Микрофон для речи: подавляем эхо и шум кабинета (бор, отсос), выравниваем громкость; один канал, 16 кГц хватает. */
export const SPEECH_AUDIO: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  channelCount: 1,
  sampleRate: 16000,
}

/** Сколько тишины после речи считаем концом фразы. */
export const END_SILENCE_MS = 1500
/** Сколько ждём начала речи: не заговорили — останавливаем (запись не висит впустую). */
export const NO_SPEECH_MS = 8000
/** Речь — не короче этого: щелчок или кашель фразой не считаем. */
export const MIN_SPEECH_MS = 250

/**
 * Решает по громкости, пора ли остановить запись. Громкость — RMS 0…1, раз в 50–100 мс.
 * Порог «это речь» подстраивается под шум помещения: самый тихий уровень за запись — фон, речь заметно громче.
 */
export function createSilenceDetector(): (level: number, nowMs: number) => 'continue' | 'done' | 'nothing' {
  let start: number | null = null
  let floor = Infinity
  let speechMs = 0
  let last = 0
  let lastLoud = 0
  let spoke = false
  return (level, now) => {
    start ??= now
    const dt = last ? now - last : 0
    last = now
    floor = Math.min(floor, level)
    const threshold = Math.max(0.02, floor * 2.5 + 0.015)
    if (level > threshold) {
      speechMs += dt
      lastLoud = now
      if (speechMs >= MIN_SPEECH_MS) spoke = true
    }
    if (spoke && now - lastLoud >= END_SILENCE_MS) return 'done'
    if (!spoke && now - start >= NO_SPEECH_MS) return 'nothing'
    return 'continue'
  }
}

/**
 * Следит за громкостью потока и зовёт {@code onEnd}, когда человек договорил (или не заговорил).
 * Возвращает «перестать следить». Нет Web Audio — не следит: остановит кнопка или лимит времени.
 */
export function watchSpeechEnd(stream: MediaStream, onEnd: () => void): () => void {
  const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Context) return () => {}
  let context: AudioContext
  try {
    context = new Context()
  } catch {
    return () => {}
  }
  const analyser = context.createAnalyser()
  analyser.fftSize = 1024
  context.createMediaStreamSource(stream).connect(analyser)
  const samples = new Float32Array(analyser.fftSize)
  const decide = createSilenceDetector()
  const timer = window.setInterval(() => {
    analyser.getFloatTimeDomainData(samples)
    let sum = 0
    for (const s of samples) sum += s * s
    if (decide(Math.sqrt(sum / samples.length), performance.now()) !== 'continue') onEnd()
  }, 80)
  return () => {
    window.clearInterval(timer)
    void context.close().catch(() => {})
  }
}
