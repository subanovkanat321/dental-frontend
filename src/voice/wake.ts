/**
 * Вызов «Альтрона» голосом (2026-12-24, владелец: «будет работать только тогда когда скажут первым альтрон»). Микрофон слушает,
 * пока приложение открыто и на виду, но имя распознаётся прямо на устройстве (Vosk в WebAssembly, модель — с нашего сервера):
 * до слова «Альтрон» звук никуда не отправляется и не записывается. Включают на устройстве сами, по умолчанию выключено.
 */
export const WAKE_MODEL_URL = '/wake/model.tar.gz'

/**
 * Слова «альтрон» в словаре маленькой модели нет — ждём его по частям. «Другие слова» — похожие на слух и частые: без них модель
 * подгоняла под имя любую фразу. Подобрано на синтезированной
 * речи четырёх голосов: имя — 18 из 32, ложно — 0 из 120. Нарочно строго: ложное срабатывание начинает запись вопроса,
 * пропуск — только просит повторить. С вариантом «а трон» было 26 из 32, но будило «патрон сломался».
 */
const NAME = ['аль трон', 'альт рон', 'ал трон']
const OTHER = ['алый', 'альтернатива', 'алло', 'патрон', 'альбина', 'алтынай', 'трон', 'он', 'говорил', 'про', 'вчера', 'электронная', 'нейтрон', 'рот', 'откройте', 'патроны']
export const WAKE_GRAMMAR = [...NAME, ...OTHER, '[unk]']

const WAKE = new RegExp(`^(${NAME.join('|')})(\\s|$)`)

/** Имя — первым словом фразы: «позовите Альтрона» из разговора о нём не будит. */
export function isWake(heard: string): boolean {
  return WAKE.test(heard.trim().toLowerCase())
}

const KEY = 'dental.wake'

/** Настройка устройства (не данные человека): включён ли вызов голосом. */
export function wakeEnabled(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

const listeners = new Set<() => void>()
let talking = false

/** Идёт разговор с «Альтроном» — в это время имя не ждём (свой голос не должен будить). */
export function setTalking(on: boolean): void {
  talking = on
  listeners.forEach((l) => l())
}

export function isTalking(): boolean {
  return talking
}

export function setWakeEnabled(on: boolean): void {
  try {
    if (on) localStorage.setItem(KEY, '1')
    else localStorage.removeItem(KEY)
  } catch {
    // Приватный режим без хранилища — вызов голосом просто не запомнится
  }
  listeners.forEach((l) => l())
}

export function onWakeChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function wakeSupported(): boolean {
  return typeof WebAssembly === 'object' && typeof Worker === 'function' && typeof AudioContext === 'function'
    && Boolean(navigator.mediaDevices?.getUserMedia)
}

/** Положил ли сервер модель распознавания (deploy/nginx): нет — пункт не показываем. */
export async function wakeAvailable(): Promise<boolean> {
  if (!wakeSupported()) return false
  try {
    const r = await fetch(WAKE_MODEL_URL, { method: 'HEAD' })
    // Ответ «страницей приложения» вместо архива — модели нет
    return r.ok && !(r.headers.get('content-type') ?? '').includes('text/html')
  } catch {
    return false
  }
}

type Model = Awaited<ReturnType<typeof import('vosk-browser').createModel>>

let model: Promise<Model> | null = null

/**
 * Модель большая — грузим один раз за открытие приложения; не загрузилась — в следующий раз попробуем снова. Ей же
 * ловим слово, которым ответ останавливают (voice/stopEars.ts).
 * <p>
 * Уровень журнала −2 — только ошибки: на −1 распознаватель пишет в консоль каждое слово словаря, которого не знает,
 * а в словаре остановки — слова ответа, среди них фамилии пациентов.
 */
export function loadModel(): Promise<Model> {
  model ??= import('vosk-browser').then((vosk) => vosk.createModel(new URL(WAKE_MODEL_URL, location.origin).href, -2)).catch((e: unknown) => {
    model = null
    throw e
  })
  return model
}

/**
 * Начать ждать имя. Возвращает функцию «перестать» (отпускает микрофон). `onWake` зовётся один раз; `onFail` — микрофон не дали
 * или модель не загрузилась.
 */
export function startWake(onWake: () => void, onFail: (why: 'denied' | 'failed') => void): () => void {
  let stopped = false
  let release = () => {}
  const stop = () => {
    stopped = true
    release()
    release = () => {}
  }
  void (async () => {
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } })
    } catch {
      if (!stopped) onFail('denied')
      return
    }
    const free = () => stream.getTracks().forEach((t) => t.stop())
    if (stopped) return free()
    release = free
    try {
      const loaded = await loadModel()
      if (stopped) return
      const context = new AudioContext()
      // После перезагрузки страницы звук разрешён только с первого нажатия
      const resume = () => { void context.resume() }
      window.addEventListener('pointerdown', resume)
      const recognizer = new loaded.KaldiRecognizer(context.sampleRate, JSON.stringify(WAKE_GRAMMAR))
      const heard = (text: string) => {
        if (stopped || !isWake(text)) return
        stop()
        onWake()
      }
      recognizer.on('result', (m) => heard('result' in m && 'text' in m.result ? m.result.text : ''))
      const source = context.createMediaStreamSource(stream)
      // ScriptProcessor устарел, но есть везде и не требует отдельного файла воркрета
      const processor = context.createScriptProcessor(4096, 1, 1)
      processor.onaudioprocess = (e) => {
        if (!stopped) recognizer.acceptWaveform(e.inputBuffer)
      }
      source.connect(processor)
      processor.connect(context.destination)
      release = () => {
        window.removeEventListener('pointerdown', resume)
        processor.onaudioprocess = null
        source.disconnect()
        processor.disconnect()
        recognizer.remove()
        void context.close()
        free()
      }
    } catch {
      if (!stopped) onFail('failed')
      stop()
    }
  })()
  return stop
}
