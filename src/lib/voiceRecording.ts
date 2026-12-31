/**
 * Запись голоса для помощника (voice/listener): как включить микрофон и как понять, что человек договорил.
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

/**
 * Сколько тишины после речи считаем концом фразы. Было полторы секунды — столько же «Альтрон» молчал после каждого вопроса,
 * прежде чем начать отвечать (владелец, 2026-12-25: «отвечает медленно»). Секунды с небольшим хватает на паузу посреди
 * фразы («запиши… Асанова»), а ответ начинается заметно раньше.
 */
export const END_SILENCE_MS = 1100
/**
 * То же на приёме («Альтрон» в карточке приёма): врач диктует, глядя в рот пациенту, и между номером зуба и работой
 * молчит дольше — фраза не должна рваться.
 */
export const VISIT_SILENCE_MS = 1800
/** Сколько ждём начала речи: не заговорили — останавливаем (запись не висит впустую). */
export const NO_SPEECH_MS = 8000
/** Речь — не короче этого: щелчок или кашель фразой не считаем. */
export const MIN_SPEECH_MS = 250
/** Тише этого за всё время — микрофон не слышал ничего, даже шёпота: распознавать нечего. */
const AUDIBLE = 0.008

/** done — договорил; nothing — громкой речи не было, но что-то слышно (тихий голос); silence — полная тишина. */
export type SpeechEnd = 'done' | 'nothing' | 'silence'

/**
 * Решает по громкости, пора ли остановить запись. Громкость — RMS 0…1, раз в 50–100 мс.
 * Порог «это речь» подстраивается под шум помещения: самый тихий уровень за запись — фон, речь заметно громче.
 */
export function createSilenceDetector(endMs = END_SILENCE_MS): (level: number, nowMs: number) => 'continue' | SpeechEnd {
  let start: number | null = null
  let floor = Infinity
  let peak = 0
  let speechMs = 0
  let last = 0
  let lastLoud = 0
  let spoke = false
  return (level, now) => {
    start ??= now
    const dt = last ? now - last : 0
    last = now
    floor = Math.min(floor, level)
    peak = Math.max(peak, level)
    const threshold = Math.max(0.02, floor * 2.5 + 0.015)
    if (level > threshold) {
      speechMs += dt
      lastLoud = now
      if (speechMs >= MIN_SPEECH_MS) spoke = true
    }
    if (spoke && now - lastLoud >= endMs) return 'done'
    // Ровный шум (отсос, вентиляция) — тоже тишина: громче своего фона он не бывает
    if (!spoke && now - start >= NO_SPEECH_MS) return peak < Math.max(AUDIBLE, floor * 2) ? 'silence' : 'nothing'
    return 'continue'
  }
}

/** Что умеет записывать браузер: Chrome и Android — webm/opus, iPhone (Safari) — mp4. */
export function recordingMimeType(): string | undefined {
  const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']
  return types.find((t) => typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(t))
}

/** Умеет ли браузер записывать с микрофона (для распознавания на сервере). */
export function canRecord(): boolean {
  return typeof window !== 'undefined' && typeof window.MediaRecorder === 'function' && Boolean(navigator.mediaDevices?.getUserMedia)
}

/** Имя файла записи по типу: сервер распознавания узнаёт формат по расширению. */
export function recordingFileName(type: string): string {
  return `voice.${type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm'}`
}

/**
 * Следит за громкостью потока и зовёт {@code onEnd}, когда человек договорил (или не заговорил).
 * Возвращает «перестать следить». Нет Web Audio — не следит: остановит кнопка или лимит времени.
 * {@code onLevel} — громкость 0…1 каждые 80 мс: по ней «дышит» кружок голосового помощника.
 */
export function watchSpeechEnd(
  stream: MediaStream, onEnd: (why: SpeechEnd) => void, onLevel?: (level: number) => void, endMs = END_SILENCE_MS,
): () => void {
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
  const decide = createSilenceDetector(endMs)
  const timer = window.setInterval(() => {
    analyser.getFloatTimeDomainData(samples)
    let sum = 0
    for (const s of samples) sum += s * s
    const level = Math.sqrt(sum / samples.length)
    onLevel?.(level)
    const end = decide(level, performance.now())
    if (end !== 'continue') onEnd(end)
  }, 80)
  return () => {
    window.clearInterval(timer)
    void context.close().catch(() => {})
  }
}
