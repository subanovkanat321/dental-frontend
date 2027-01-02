import { canStopByWord, cyrillicWords, DEVICE_STOPS, FINAL_CONF, HOLD_MS, ownEcho, resetStopEars, saidOf, saysHundred, stopEars, stopGrammar, stopsIn } from './stopEars'
import { STOP_FILLERS, STOP_NUMERALS } from './stopWords'
import { setWakeEnabled } from './wake'

type Listener = (message: unknown) => void

/** Поддельный распознаватель устройства: помнит словарь и отдаёт то, что ему «слышно». */
class FakeRecognizer {
  static made: FakeRecognizer[] = []
  listeners = new Map<string, Listener>()
  words = false
  removed = false
  fed = 0
  constructor(readonly rate: number, readonly grammar: string) { FakeRecognizer.made.push(this) }
  on(event: string, listener: Listener) { this.listeners.set(event, listener) }
  setWords(on: boolean) { this.words = on }
  acceptWaveform() { this.fed++ }
  remove() { this.removed = true }
  /** Черновик: что слышно к этому мигу. */
  partial(text: string) { this.listeners.get('partialresult')?.({ event: 'partialresult', result: { partial: text } }) }
  /** Законченная фраза: слова и уверенность в каждом. */
  final(words: Array<[string, number]>) {
    this.listeners.get('result')?.({ event: 'result',
      result: { text: words.map(([w]) => w).join(' '), result: words.map(([word, conf]) => ({ word, conf, start: 0, end: 0 })) } })
  }
}

const loadModel = vi.hoisted(() => vi.fn())
vi.mock('./wake', async (original) => ({ ...(await original<typeof import('./wake')>()), loadModel, wakeSupported: () => true }))

const track = { stop: vi.fn() }
let micAllowed = true
const node = () => ({ connect: vi.fn(), disconnect: vi.fn(), onaudioprocess: null })

class FakeContext {
  static closed = 0
  sampleRate = 48_000
  destination = {}
  resume = vi.fn(() => Promise.resolve())
  close = vi.fn(() => { FakeContext.closed++; return Promise.resolve() })
  createMediaStreamSource = vi.fn(node)
  createScriptProcessor = vi.fn(node)
}

const ANSWER = 'Сегодня у вас 6 приёмов. 9:00, Лечение кариеса, А. Б., подтвердил. И ещё 3. Читать дальше?'

function listenOver(spoken = ANSWER, said?: () => string | null) {
  const onBarge = vi.fn()
  const ears = stopEars({ spoken, said, onBarge })
  let heard: unknown = 'ещё слушает'
  void ears.result.then((h) => { heard = h })
  return { ears, onBarge, result: () => heard }
}

/** Дать открыться микрофону и загрузиться модели. */
const opened = () => vi.advanceTimersByTimeAsync(0)
const recognizer = () => FakeRecognizer.made[FakeRecognizer.made.length - 1]!

beforeEach(() => {
  vi.useFakeTimers()
  resetStopEars()
  FakeRecognizer.made = []
  FakeContext.closed = 0
  track.stop.mockClear()
  micAllowed = true
  loadModel.mockReset()
  loadModel.mockResolvedValue({ KaldiRecognizer: FakeRecognizer })
  vi.stubGlobal('AudioContext', FakeContext)
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: vi.fn(() => (micAllowed ? Promise.resolve({ getTracks: () => [track] }) : Promise.reject(new Error('NotAllowedError')))) },
  })
  setWakeEnabled(true)
})

afterEach(() => {
  setWakeEnabled(false)
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('что считать словом человека', () => {
  test('число со словом «сто»: единица в разряде сотен', () => {
    for (const text of ['Оплачено 150 сом', 'Выручка 42 150 сом', 'За месяц 100 000', 'Всего 1 100 сом', 'Итого 1100']) expect(saysHundred(text), text).toBe(true)
    for (const text of ['Оплачено 250 сом', 'В 15:00', 'Зуб 11', '2 500 сом', '12 января 2027', 'Без чисел']) expect(saysHundred(text), text).toBe(false)
  })

  test('слово остановки, которое могло прозвучать в самом ответе, — не в счёт', () => {
    const price = saidOf('Чистка стоит 2 500 сом. Всего в прайсе 48 услуг. Хорошего запаса хватит. В дальнейшем нужна коронка.')
    for (const stop of ['стоп', 'стой', 'стойте', 'всё', 'хорошо', 'хватит', 'дальше', 'далее']) expect(ownEcho(stop, price), stop).toBe(true)
    for (const stop of ['ладно', 'понятно', 'достаточно', 'спасибо', 'ясно', 'окей', 'подожди']) expect(ownEcho(stop, price), stop).toBe(false)
    // «Сто пятьдесят» на слух — «стоп»
    expect(ownEcho('стоп', saidOf('Оплачено 150 сом.'))).toBe(true)
    expect(ownEcho('стоп', saidOf('Оплачено 250 сом.'))).toBe(false)
    // «Всё» — короткое: хватает двух общих букв
    expect(ownEcho('всё', saidOf('Вскоре напомню.'))).toBe(true)
  })

  test('слова остановки в услышанном: одно слово и «не надо»', () => {
    const said = saidOf(ANSWER)
    expect(stopsIn(['сегодня', 'шесть', 'приёмов', 'хватит'], said)).toEqual([{ at: 3, text: 'хватит' }])
    expect(stopsIn(['приёмов', 'не', 'надо'], said)).toEqual([{ at: 1, text: 'не надо' }])
    expect(stopsIn(['хорошо', 'спасибо'], said)).toEqual([{ at: 0, text: 'хорошо' }, { at: 1, text: 'спасибо' }])
    // Его собственные слова: «Читать дальше?», «не надо волноваться»
    expect(stopsIn(['читать', 'дальше'], said)).toEqual([])
    expect(stopsIn(['не', 'надо'], saidOf('Волноваться не надо.'))).toEqual([])
    // Обычные слова — не остановка
    expect(stopsIn(['надо', 'все', 'стоит'], said)).toEqual([])
  })

  test('словарь на один ответ: слова остановки, слова ответа, числа — когда в ответе цифры, обычные слова; без повторов', () => {
    const grammar = stopGrammar(ANSWER, STOP_FILLERS, STOP_NUMERALS)
    expect(grammar.slice(0, DEVICE_STOPS.length)).toEqual(DEVICE_STOPS)
    expect(grammar[grammar.length - 1]).toBe('[unk]')
    for (const word of ['не', 'надо', 'приёмов', 'кариеса', 'ещё', 'пятнадцать', 'пациента']) expect(grammar, word).toContain(word)
    // «Не надо» — ещё и парой: иначе модель слышит безударное «не» как «ни»
    for (const pair of ['не надо', 'не нужно', 'не читай']) expect(grammar, pair).toContain(pair)
    expect(new Set(grammar).size).toBe(grammar.length)
    expect(stopGrammar('Пациентов сегодня нет.', STOP_FILLERS, STOP_NUMERALS)).not.toContain('пятнадцать')
    expect(cyrillicWords('Telegram, ещё 3 зуба — Всё!')).toEqual(['ещё', 'зуба', 'всё'])
  })

  test('обычные слова словаря не спорят со словами остановки и не повторяются', () => {
    expect(new Set(STOP_FILLERS).size).toBe(STOP_FILLERS.length)
    const plain = (w: string) => w.replace(/ё/g, 'е')
    for (const stop of DEVICE_STOPS) {
      const start = plain(stop).slice(0, stop.length <= 3 ? 2 : 3)
      expect(STOP_FILLERS.filter((w) => plain(w).startsWith(start)), stop).toEqual([])
    }
    for (const word of [...STOP_FILLERS, ...STOP_NUMERALS]) expect(word).toMatch(/^[а-яё]+$/)
  })
})

describe('остановить ответ словом на устройстве', () => {
  test('только у тех, кто включил «Звать голосом», и только когда говорит голос сервера', () => {
    expect(canStopByWord(true)).toBe(true)
    expect(canStopByWord(false)).toBe(false)
    setWakeEnabled(false)
    expect(canStopByWord(true)).toBe(false)
  })

  test('слово остановки простояло в черновике — «Альтрон» замолкает, реплика — это слово, микрофон отпущен', async () => {
    const { ears, onBarge, result } = listenOver()
    await opened()
    expect(recognizer().rate).toBe(48_000)
    expect(recognizer().words).toBe(true)
    expect(JSON.parse(recognizer().grammar)).toEqual(stopGrammar(ANSWER, STOP_FILLERS, STOP_NUMERALS))
    recognizer().partial('сегодня вас шесть приёмов')
    recognizer().partial('сегодня вас шесть приёмов хватит')
    await vi.advanceTimersByTimeAsync(HOLD_MS - 1)
    expect(onBarge).not.toHaveBeenCalled()
    // Пока слово стоит на месте, следующие слова ответа ему не мешают
    recognizer().partial('сегодня вас шесть приёмов хватит девять')
    await vi.advanceTimersByTimeAsync(1)
    expect(onBarge).toHaveBeenCalledTimes(1)
    expect(ears.barged()).toBe(true)
    await ears.closed
    expect(result()).toEqual({ text: 'хватит' })
    expect(track.stop).toHaveBeenCalled()
    expect(recognizer().removed).toBe(true)
    expect(FakeContext.closed).toBe(1)
  })

  test('слово мелькнуло, и модель передумала — не в счёт', async () => {
    const { onBarge, result } = listenOver()
    await opened()
    recognizer().partial('сегодня вас ладно')
    await vi.advanceTimersByTimeAsync(HOLD_MS / 2)
    recognizer().partial('сегодня вас шесть')
    await vi.advanceTimersByTimeAsync(HOLD_MS * 3)
    expect(onBarge).not.toHaveBeenCalled()
    expect(result()).toBe('ещё слушает')
  })

  test('слова, которые мог произнести он сам, ответ не обрывают: «стоит» — «стой», «всего» — «всё», «сто пятьдесят» — «стоп»', async () => {
    const { onBarge } = listenOver('Чистка стоит 2 150 сом. Всего в прайсе 48 услуг. Читать дальше?')
    await opened()
    for (const heard of ['чистка стой', 'две тысячи стоп пятьдесят', 'сом всё', 'услуг читать дальше']) {
      recognizer().partial(heard)
      await vi.advanceTimersByTimeAsync(HOLD_MS * 2)
    }
    recognizer().final([['стоп', 1], ['всё', 1], ['дальше', 1]])
    expect(onBarge).not.toHaveBeenCalled()
    // …а «хватит» поверх того же ответа — человек
    recognizer().partial('хватит')
    await vi.advanceTimersByTimeAsync(HOLD_MS)
    expect(onBarge).toHaveBeenCalledTimes(1)
  })

  test('«дальше» посреди ответа — человек: до своего «Читать дальше?» он ещё не дошёл', async () => {
    let said: string | null = 'Сегодня у вас 6 приёмов.'
    const first = listenOver(ANSWER, () => said)
    await opened()
    recognizer().partial('сегодня шесть приёмов дальше')
    await vi.advanceTimersByTimeAsync(HOLD_MS)
    expect(first.result()).toEqual({ text: 'дальше' })

    // Зазвучал последний кусок — теперь «дальше» может быть его собственным; неизвестно, что прозвучало, — тоже
    for (const now of [ANSWER, null]) {
      said = now
      const own = listenOver(ANSWER, () => said)
      await opened()
      recognizer().partial('и ещё три читать дальше')
      await vi.advanceTimersByTimeAsync(HOLD_MS * 2)
      expect(own.onBarge).not.toHaveBeenCalled()
      own.ears.cancel()
    }
  })

  test('законченная фраза: верим только слову, в котором модель уверена, — имя пациента сходило за «окей»', async () => {
    const { onBarge, result } = listenOver()
    await opened()
    recognizer().final([['записать', 1], ['окей', 0.58], ['завтра', 1]])
    recognizer().final([['не', 1], ['надо', FINAL_CONF - 0.1]])
    expect(onBarge).not.toHaveBeenCalled()
    recognizer().final([['сегодня', 1], ['не', 0.6], ['надо', 1]])
    expect(onBarge).toHaveBeenCalledTimes(1)
    expect(result()).toBe('ещё слушает')
    await opened()
    expect(result()).toEqual({ text: 'не надо' })
  })

  test('законченная фраза начинает черновик заново: прежнее слово в нём уже не простоит', async () => {
    const { onBarge } = listenOver()
    await opened()
    recognizer().partial('сегодня ясно')
    await vi.advanceTimersByTimeAsync(HOLD_MS / 2)
    recognizer().final([['сегодня', 1], ['ясно', 0.4]])
    await vi.advanceTimersByTimeAsync(HOLD_MS * 2)
    expect(onBarge).not.toHaveBeenCalled()
  })

  test('«хорошо, спасибо» подряд — реплика из обоих слов: «спасибо» ещё и прощается', async () => {
    const { result } = listenOver()
    await opened()
    recognizer().partial('приёмов хорошо')
    await vi.advanceTimersByTimeAsync(HOLD_MS / 2)
    recognizer().partial('приёмов хорошо спасибо')
    await vi.advanceTimersByTimeAsync(HOLD_MS / 2)
    expect(result()).toEqual({ text: 'хорошо спасибо' })
  })

  test('ответ отзвучал или нажали на шар — микрофон отпущен, человек не перебивал', async () => {
    for (const end of ['speechEnded', 'cancel', 'stop'] as const) {
      const { ears, onBarge, result } = listenOver()
      await opened()
      recognizer().partial('приёмов хватит')
      ears[end]()
      await vi.advanceTimersByTimeAsync(HOLD_MS * 2)
      expect(result(), end).toBeNull()
      expect(onBarge).not.toHaveBeenCalled()
      expect(ears.barged()).toBe(false)
      expect(recognizer().removed).toBe(true)
    }
  })

  test('ответ кончился раньше, чем открылся микрофон, — микрофон сразу отпускаем, распознаватель не создаём', async () => {
    const { ears, result } = listenOver()
    ears.speechEnded()
    await opened()
    expect(result()).toBeNull()
    expect(track.stop).toHaveBeenCalled()
    expect(FakeRecognizer.made).toEqual([])
  })

  test('микрофон не дали или модель не загрузилась — до перезагрузки больше не пробуем', async () => {
    micAllowed = false
    const denied = listenOver()
    await opened()
    expect(denied.result()).toBeNull()
    expect(canStopByWord(true)).toBe(false)

    resetStopEars()
    micAllowed = true
    loadModel.mockRejectedValue(new Error('нет модели'))
    const broken = listenOver()
    await opened()
    expect(broken.result()).toBeNull()
    expect(track.stop).toHaveBeenCalled()
    expect(canStopByWord(true)).toBe(false)
  })
})
