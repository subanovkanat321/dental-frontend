import { AFTER_FINAL_MS, AFTER_INTERIM_MS, canOverhear, FOREIGN_WINDOW_MS, overhear, resetEars, TAIL_MS } from './ears'
import { CONTINUE_WAIT_MS } from './heard'

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'

const ANSWER = 'Завтра, Терапевтова Айжан. 9:00, Лечение кариеса, П. А., подтвердил. 9:30, Консультация, П. А., не подтвердил. И ещё 7. Читать дальше?'

type Result = { isFinal: boolean; 0: { transcript: string } }

/** Поддельное распознавание браузера, которое слушает подряд и умеет брать дорожку микрофона. */
class FakeRecognition {
  static sessions: FakeRecognition[] = []
  lang = ''
  continuous = false
  interimResults = false
  maxAlternatives = 1
  onresult: ((e: { resultIndex: number; results: Result[] }) => void) | null = null
  onerror: ((e: { error: string }) => void) | null = null
  onend: (() => void) | null = null
  track: unknown = null
  open = false
  // Свойство на самом классе — по нему приложение узнаёт браузер, который распознаёт дорожку микрофона
  get processLocally() { return false }
  start(track?: unknown) {
    this.track = track
    this.open = true
    FakeRecognition.sessions.push(this)
  }
  stop() { this.end() }
  abort() { this.end() }
  /** Браузер закрыл сеанс (сам или по просьбе). */
  end() {
    if (!this.open) return
    this.open = false
    this.onend?.()
  }
  /** Что слышно: законченные части и текущая. */
  hear(text: string, final = false) {
    this.onresult?.({ resultIndex: 0, results: [{ isFinal: final, 0: { transcript: text } }] })
  }
}

const session = () => FakeRecognition.sessions[FakeRecognition.sessions.length - 1]!
const track = { stop: vi.fn() }
let micAllowed = true

function listenOver(spoken = ANSWER) {
  const onDuck = vi.fn()
  const onBarge = vi.fn()
  const onInterim = vi.fn()
  const ears = overhear({ spoken, onDuck, onBarge, onInterim })
  let heard: unknown = 'ещё слушает'
  void ears.result.then((h) => { heard = h })
  return { ears, onDuck, onBarge, onInterim, result: () => heard }
}

function listenOverSaid(spoken: string, said: () => string | null) {
  const onBarge = vi.fn()
  const ears = overhear({ spoken, said, onDuck: vi.fn(), onBarge })
  return { ears, onBarge }
}

/** Дать браузеру открыть микрофон и начать распознавание. */
const opened = () => vi.advanceTimersByTimeAsync(0)

beforeEach(() => {
  vi.useFakeTimers()
  resetEars()
  FakeRecognition.sessions = []
  track.stop.mockClear()
  micAllowed = true
  vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(CHROME)
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia: vi.fn((constraints: { audio: unknown }) => (micAllowed
        ? Promise.resolve({ constraints, getAudioTracks: () => [track], getTracks: () => [track] })
        : Promise.reject(new Error('NotAllowedError')))),
    },
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  Reflect.deleteProperty(navigator, 'mediaDevices')
})

describe('где можно слушать поверх ответа', () => {
  test('компьютер, Chrome, распознаёт браузер, отвечает голос сервера — можно', () => {
    expect(canOverhear(true, true)).toBe(true)
  })

  test('телефон; запись для сервера; голос устройства; браузер без распознавания дорожки — нельзя', () => {
    expect(canOverhear(false, true)).toBe(false)
    expect(canOverhear(true, false)).toBe(false)
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ANDROID)
    expect(canOverhear(true, true)).toBe(false)
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(CHROME)
    vi.stubGlobal('webkitSpeechRecognition', class { start() {} })
    expect(canOverhear(true, true)).toBe(false)
  })
})

describe('слушаем, пока «Альтрон» говорит', () => {
  test('микрофон — с подавлением эха, распознавание слушает именно его', async () => {
    listenOver()
    await opened()
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
    expect(session().track).toBe(track)
    expect(session().continuous).toBe(true)
    expect(session().lang).toBe('ru-RU')
  })

  test('слышен только собственный ответ — не перебили: ответ отзвучал, микрофон отпущен', async () => {
    const { ears, onDuck, onBarge, result } = listenOver()
    await opened()
    session().hear('завтра терапевтова айжан девять ноль ноль лечение кариеса подтвердил')
    session().hear('завтра терапевтова айжан девять ноль ноль лечение кариеса подтвердил 9:30 консультация не подтвердил и еще семь')
    expect(onDuck).not.toHaveBeenCalled()
    expect(onBarge).not.toHaveBeenCalled()
    ears.speechEnded()
    await vi.advanceTimersByTimeAsync(0)
    expect(result()).toBeNull()
    expect(track.stop).toHaveBeenCalled()
    expect(session().open).toBe(false)
    await expect(ears.closed).resolves.toBeUndefined()
  })

  test('два слова человека — говорит тише; продолжения нет — показалось: громкость возвращается, слова забыты', async () => {
    const { ears, onDuck, onBarge } = listenOver()
    await opened()
    session().hear('завтра терапевтова жил диск')
    expect(onDuck.mock.calls).toEqual([[true]])
    await vi.advanceTimersByTimeAsync(FOREIGN_WINDOW_MS)
    expect(onDuck.mock.calls).toEqual([[true], [false]])
    // Ещё одна ослышка позже — снова не повод замолчать: прежние две уже не в счёт
    session().hear('завтра терапевтова жил диск лечение кариеса тебе')
    expect(onBarge).not.toHaveBeenCalled()
    expect(ears.barged()).toBe(false)
  })

  test('три слова человека — замолкает; сказанное с первого слова — его реплика', async () => {
    const { ears, onDuck, onBarge, onInterim, result } = listenOver()
    await opened()
    session().hear('завтра терапевтова айжан а кто')
    expect(onBarge).not.toHaveBeenCalled()
    session().hear('завтра терапевтова айжан а кто сегодня')
    expect(onDuck.mock.calls).toEqual([[true]])
    session().hear('завтра терапевтова айжан а кто сегодня первый')
    expect(onBarge).toHaveBeenCalledTimes(1)
    expect(ears.barged()).toBe(true)
    expect(onInterim).toHaveBeenLastCalledWith('кто сегодня первый')
    // Договорил: браузер отметил фразу законченной, дальше тихо
    session().hear('завтра терапевтова айжан а кто сегодня первый на приём', true)
    await vi.advanceTimersByTimeAsync(AFTER_FINAL_MS - 1)
    expect(result()).toBe('ещё слушает')
    await vi.advanceTimersByTimeAsync(1)
    expect(result()).toEqual({ text: 'кто сегодня первый на приём' })
    expect(track.stop).toHaveBeenCalled()
  })

  test('«стоп» — одного слова достаточно; дальше человек молчит — реплика «стоп»', async () => {
    const { onBarge, result } = listenOver()
    await opened()
    session().hear('завтра терапевтова айжан стоп')
    expect(onBarge).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(AFTER_INTERIM_MS)
    expect(result()).toEqual({ text: 'стоп' })
  })

  test('«хорошо», «спасибо», «понятно» — как «стоп»: ответ обрывается с одного слова', async () => {
    for (const word of ['хорошо', 'спасибо', 'понятно', 'ладно']) {
      const { onBarge, onDuck, result, ears } = listenOver()
      await opened()
      session().hear(`завтра терапевтова айжан ${word}`)
      expect(onBarge, word).toHaveBeenCalledTimes(1)
      expect(onDuck).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(AFTER_INTERIM_MS)
      expect(result()).toEqual({ text: word })
      await ears.closed
    }
  })

  test('«не надо» поверх ответа — тоже остановка, реплика — оба слова', async () => {
    const { onBarge, result } = listenOver()
    await opened()
    session().hear('завтра терапевтова айжан не надо')
    expect(onBarge).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(AFTER_INTERIM_MS)
    expect(result()).toEqual({ text: 'не надо' })
  })

  test('«дальше» посреди ответа — человек: до своего «Читать дальше?» «Альтрон» ещё не дошёл', async () => {
    const answer = 'Завтра, Терапевтова Айжан. 9:00, Лечение кариеса, П. А., подтвердил. И ещё 7. Читать дальше?'
    let said: string | null = 'Завтра, Терапевтова Айжан.'
    const onBarge = vi.fn()
    const ears = overhear({ spoken: answer, said: () => said, onDuck: vi.fn(), onBarge })
    let heard: unknown = 'ещё слушает'
    void ears.result.then((h) => { heard = h })
    await opened()
    session().hear('завтра терапевтова айжан дальше')
    expect(onBarge).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(AFTER_INTERIM_MS)
    expect(heard).toEqual({ text: 'дальше' })
    await ears.closed

    // Зазвучал последний кусок с вопросом — теперь «дальше» из микрофона может быть и его собственным
    said = answer
    const own = listenOverSaid(answer, () => said)
    await opened()
    session().hear('и еще 7 читать дальше')
    expect(own.onBarge).not.toHaveBeenCalled()
    // Что уже прозвучало, неизвестно — считаем, что весь ответ
    said = null
    session().hear('и еще 7 читать дальше дальше')
    expect(own.onBarge).not.toHaveBeenCalled()
  })

  test('фраза оборвана на полуслове — ждём продолжения', async () => {
    const { result } = listenOver()
    await opened()
    session().hear('лечение кариеса подожди запиши Тестова на', true)
    await vi.advanceTimersByTimeAsync(AFTER_FINAL_MS)
    expect(result()).toBe('ещё слушает')
    session().hear('лечение кариеса подожди запиши Тестова на завтра на три', true)
    await vi.advanceTimersByTimeAsync(AFTER_FINAL_MS)
    expect(result()).toEqual({ text: 'подожди запиши Тестова на завтра на три' })
  })

  test('оборванную фразу не продолжили — берём, что есть', async () => {
    const { result } = listenOver()
    await opened()
    session().hear('лечение кариеса подожди запиши Тестова на', true)
    await vi.advanceTimersByTimeAsync(AFTER_FINAL_MS + CONTINUE_WAIT_MS)
    expect(result()).toEqual({ text: 'подожди запиши Тестова на' })
  })

  test('заговорил на последних словах ответа: продолжил — это его реплика; не продолжил — показалось', async () => {
    const first = listenOver()
    await opened()
    session().hear('и еще семь читать дальше нет лучше')
    first.ears.speechEnded()
    expect(first.result()).toBe('ещё слушает')
    session().hear('и еще семь читать дальше нет лучше покажи завтрашний день', true)
    expect(first.onBarge).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(AFTER_FINAL_MS)
    expect(first.result()).toEqual({ text: 'нет лучше покажи завтрашний день' })

    const second = listenOver()
    await opened()
    session().hear('и еще семь читать дальше жил диск')
    second.ears.speechEnded()
    await vi.advanceTimersByTimeAsync(TAIL_MS)
    expect(second.result()).toBeNull()
    expect(second.onBarge).not.toHaveBeenCalled()
  })

  test('браузер сам закрыл распознавание в тишине — открываем снова, услышанное не теряем', async () => {
    const { onBarge, result } = listenOver()
    await opened()
    session().hear('завтра терапевтова айжан а кто', true)
    await vi.advanceTimersByTimeAsync(1500)
    session().end()
    expect(FakeRecognition.sessions).toHaveLength(2)
    expect(session().open).toBe(true)
    session().hear('сегодня первый')
    expect(onBarge).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(AFTER_INTERIM_MS)
    expect(result()).toEqual({ text: 'кто сегодня первый' })
  })

  test('ответ перебили нажатием на шар — слушать поверх больше нечего', async () => {
    const { ears, result } = listenOver()
    await opened()
    session().hear('завтра терапевтова айжан а кто')
    ears.cancel()
    await vi.advanceTimersByTimeAsync(0)
    expect(result()).toBeNull()
    expect(session().open).toBe(false)
  })

  test('микрофон не дали — больше не пробуем до перезагрузки приложения', async () => {
    micAllowed = false
    const { result } = listenOver()
    await opened()
    expect(result()).toBeNull()
    expect(FakeRecognition.sessions).toHaveLength(0)
    expect(canOverhear(true, true)).toBe(false)
  })

  test('распознавание закрылось, едва открывшись (сервис недоступен), — дважды, и больше не пробуем', async () => {
    for (let i = 0; i < 2; i++) {
      const { result } = listenOver()
      await opened()
      session().end()
      await vi.advanceTimersByTimeAsync(0)
      expect(result()).toBeNull()
    }
    expect(canOverhear(true, true)).toBe(false)
  })
})
