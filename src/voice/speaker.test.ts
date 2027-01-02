import { http, HttpResponse } from 'msw'

import { isUpdatingNow } from '../api/updating'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import {
  createSpeaker, DEVICE_RATE, FIRST_CHUNK_TIMEOUT_MS, isMaleVoice, NEXT_CHUNK_TIMEOUT_MS, PACE_STEPS, PROBE_TIMEOUT_MS, russianVoice, SERVER_REST_MS,
  voicePitch, voiceScore, VOLUME_STEPS,
} from './speaker'
import { serverChunks } from './speechText'

type V = SpeechSynthesisVoice
const v = (name: string, extra: Partial<V> = {}): V => ({ name, lang: 'ru-RU', localService: true, default: false, voiceURI: name, ...extra })

test('голос устройства: из русских — встроенный, мужской и улучшенный; чужой язык не берём', () => {
  // iPhone: «Милена» по умолчанию, «Юрий» — мужской, у него же есть улучшенная версия
  const iphone = [v('Samantha', { lang: 'en-US', default: true }), v('Milena', { default: true }), v('Yuri'), v('Yuri (Enhanced)'), v('Katya (Enhanced)')]
  expect(russianVoice(iphone)?.name).toBe('Yuri (Enhanced)')
  // Windows: «Павел» вместо «Ирины»
  expect(russianVoice([v('Microsoft Irina - Russian (Russia)', { default: true }), v('Microsoft Pavel - Russian (Russia)')])?.name)
    .toBe('Microsoft Pavel - Russian (Russia)')
  // Chrome: сетевой голос Google — только если встроенного нет (текст встроенного не уходит в сеть)
  const google = v('Google русский', { localService: false, lang: 'ru_RU' })
  expect(russianVoice([google, v('Milena')])?.name).toBe('Milena')
  expect(russianVoice([google])?.name).toBe('Google русский')
  // Мужского нет — улучшенный женский лучше обычного
  expect(russianVoice([v('Milena'), v('Katya (Enhanced)')])?.name).toBe('Katya (Enhanced)')
  // Мужской обычный важнее женского улучшенного: «Альтрон» говорит мужским голосом
  expect(russianVoice([v('Katya (Enhanced)', { default: true }), v('Yuri')])?.name).toBe('Yuri')
  // Android: имя у вариантов одно, мужской виден по адресу голоса
  expect(russianVoice([v('русский Россия', { voiceURI: 'ru-ru-x-ruc-local' }), v('русский Россия', { voiceURI: 'ru-ru-x-rud-local' })])?.voiceURI)
    .toBe('ru-ru-x-rud-local')
  // При равных — тот, что устройство считает основным, затем порядок устройства
  expect(russianVoice([v('Алёна'), v('Милена', { default: true })])?.name).toBe('Милена')
  expect(russianVoice([v('Алёна'), v('Милена')])?.name).toBe('Алёна')
})

test('список голосов ещё пуст — undefined (говорим голосом по умолчанию); русского нет — null (молчим)', () => {
  expect(russianVoice([])).toBeUndefined()
  expect(russianVoice([v('Samantha', { lang: 'en-US' })])).toBeNull()
})

test('оценка голоса: встроенный важнее мужского, мужской — улучшенного; имя «Yuri» — слово целиком; тон — чуть ниже обычного', () => {
  expect(voiceScore(v('Milena'))).toBeGreaterThan(voiceScore(v('Yuri (Premium)', { localService: false })))
  expect(voiceScore(v('Yuri'))).toBeGreaterThan(voiceScore(v('Katya (Enhanced)')))
  expect(voiceScore(v('Юрий'))).toBeGreaterThan(voiceScore(v('Милена')))
  expect(voiceScore(v('Мужской голос'))).toBeGreaterThan(voiceScore(v('Женский голос')))
  // «Female» — не «male»
  expect(voiceScore(v('Russian Female'))).toBe(voiceScore(v('Milena')))
  expect(isMaleVoice(v('Russian Female'))).toBe(false)
  // Читаем без спешки, тон ниже обычного: мужской — едва, остальные (и голос по умолчанию) — заметнее, но не ниже 0,8
  expect(DEVICE_RATE).toBe(1)
  expect(voicePitch(v('Yuri'))).toBe(0.92)
  expect(voicePitch(v('Milena'))).toBe(0.84)
  expect(voicePitch(undefined)).toBe(0.84)
})

/** Что просили озвучить у сервера, по порядку, и сигналы отмены этих запросов. */
let sent: string[] = []
let signals: AbortSignal[] = []
/** Звук сервера: что заиграло (по порядку), что звучит сейчас, сколько раз звук оборвали и сколько кусков раскодировано. */
let played: string[] = []
let sounding: FakeSource | null = null
let cut = 0
let decoded = 0
/** Голос устройства: что он произнёс и какие голоса на нём есть. */
let spoken: string[] = []
let voices: V[] = []

/** «Битый» ответ сервера: 200, но не звук. */
const BROKEN = 'не звук'

type FakeSource = { buffer: { said: string } | null; onended: (() => void) | null; connect: () => void; start: () => void; stop: () => void }

/** Поддельный Web Audio. «mp3» в этих тестах — сам текст куска: по нему видно, что и в каком порядке сыграно. */
class FakeAudioContext {
  state = 'running'
  destination = {}
  resume() { return Promise.resolve() }
  decodeAudioData(data: ArrayBuffer) {
    const said = new TextDecoder().decode(data)
    if (said === BROKEN) return Promise.reject(new Error('не декодируется'))
    decoded++
    return Promise.resolve({ said })
  }
  /** Источник звука, который не кончается сам: когда кусок «отзвучал», решает тест ({@link soundEnds}). */
  createBufferSource() {
    const node: FakeSource = {
      buffer: null,
      onended: null,
      connect() {},
      start() {
        played.push(node.buffer?.said ?? '')
        sounding = node
      },
      stop() {
        cut++
        sounding = null
      },
    }
    return node
  }
  createAnalyser() {
    // Ровный звук: отклонение 16 из 128 — громкость 0,5
    return { fftSize: 0, connect() {}, getByteTimeDomainData(to: Uint8Array) { to.fill(144) } }
  }
}

class FakeUtterance {
  lang = ''
  voice: unknown = null
  rate = 1
  pitch = 1
  volume = 1
  onend: (() => void) | null = null
  onerror: ((e: { error: string }) => void) | null = null
  onboundary: (() => void) | null = null
  constructor(readonly text: string) {}
}

const fakeSynth = {
  speaking: false,
  getVoices: () => voices,
  speak(u: FakeUtterance) {
    spoken.push(u.text)
    // Без таймера: в тестах с остановленными часами голос устройства от них не зависит
    queueMicrotask(() => u.onend?.())
  },
  cancel() {},
}

const mp3 = (text: string) => HttpResponse.arrayBuffer(new TextEncoder().encode(text).buffer, { headers: { 'Content-Type': 'audio/mpeg' } })
const refused = () => HttpResponse.json({ status: 409, detail: 'Озвучка сейчас недоступна', code: 'ai-unavailable' },
  { status: 409, headers: { 'Content-Type': 'application/problem+json' } })
/** Сервер принял запрос и молчит: ответа не будет. */
const silent = () => new Promise<never>(() => {})

/** Сервер озвучки: что ответить на запрос номер n (с единицы); по умолчанию — звук этого текста. */
function speech(answer: (n: number, text: string) => Response | Promise<Response> = (_n, text) => mp3(text)) {
  server.use(http.post('*/api/assist/speak', async ({ request }) => {
    const { text } = await request.json() as { text: string }
    sent.push(text)
    signals.push(request.signal)
    return answer(sent.length, text)
  }))
}

/** Кусок, который сейчас звучит, отзвучал. */
function soundEnds() {
  const node = sounding
  sounding = null
  node?.onended?.()
}

/** Разговор, в котором отвечает сервер. */
function talking() {
  const speaker = createSpeaker()
  speaker.begin({ server: true })
  return speaker
}

// Настоящий таймер — взят до того, как тест остановит часы приложения
const realTimeout = setTimeout
const pause = (ms = 20) => new Promise<void>((resolve) => { realTimeout(resolve, ms) })

/** Дождаться по настоящим часам: в тестах с остановленными часами vi.waitFor двигал бы их сам. */
async function until(check: () => boolean) {
  for (let i = 0; i < 250 && !check(); i++) await pause()
  expect(check()).toBe(true)
}

/** Дать отработать готовым обещаниям — без единого таймера. */
async function microtasks() {
  for (let i = 0; i < 20; i++) await Promise.resolve()
}

describe('голос сервера по кускам', () => {
  // Ответ на три куска: короткая первая фраза — первый кусок; дальше куски растут (voice/speechText.ts)
  const ONE = 'Сегодня у вас шесть приёмов.'
  const TWO = 'Первый начинается в девять часов, в первом кабинете.'
  const THREE = 'Потом окно до двенадцати: можно позвонить в лабораторию и проверить готова ли коронка.'
  const ANSWER = `${ONE} ${TWO} ${THREE}`

  beforeEach(() => {
    sent = []
    signals = []
    played = []
    sounding = null
    cut = 0
    decoded = 0
    spoken = []
    voices = [v('Тестовый голос')]
    vi.stubGlobal('AudioContext', FakeAudioContext)
    vi.stubGlobal('speechSynthesis', fakeSynth)
    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
  })
  afterEach(() => { vi.useRealTimers() })

  test('ответ для тестов режется на три куска', () => {
    expect(serverChunks(ANSWER)).toEqual([ONE, TWO, THREE])
  })

  test('ответ из трёх кусков: запросы по порядку и не больше одного вперёд; куски звучат подряд', async () => {
    speech()
    const speaker = talking()
    const done = speaker.speak(ANSWER)
    // Первый кусок звучит — сервер уже готовит второй. Третий не просим, пока не заиграл второй: скажут «стоп» — и он не нужен
    await waitForSlow(() => expect(sent).toEqual([ONE, TWO]))
    expect(played).toEqual([ONE])
    await waitForSlow(() => expect(decoded).toBe(2))
    await pause()
    expect(sent).toHaveLength(2)
    // Первый отзвучал, второй готов — играет тут же (хватило готовых обещаний, без таймеров: своих пауз приложение не делает)
    soundEnds()
    await microtasks()
    expect(played).toEqual([ONE, TWO])
    // …и только теперь запрошен третий
    await waitForSlow(() => expect(sent).toEqual([ONE, TWO, THREE]))
    await waitForSlow(() => expect(decoded).toBe(3))
    soundEnds()
    await microtasks()
    expect(played).toEqual([ONE, TWO, THREE])
    soundEnds()
    expect(await done).toBe(true)
    // Голос устройства не понадобился, лишних запросов не было
    expect(spoken).toEqual([])
    expect(sent).toHaveLength(3)
    expect(cut).toBe(0)
  })

  test('что уже прозвучало: куски от первого до нынешнего; до звука, после «стоп» и в новой реплике — неизвестно', async () => {
    speech()
    const speaker = talking()
    expect(speaker.said()).toBeNull()
    const done = speaker.speak(ANSWER)
    // Запрос ушёл, звука ещё нет — «уши» считают, что прозвучать могло всё
    expect(speaker.said()).toBeNull()
    await waitForSlow(() => expect(played).toEqual([ONE]))
    expect(speaker.said()).toBe(ONE)
    await waitForSlow(() => expect(decoded).toBe(2))
    soundEnds()
    await microtasks()
    expect(speaker.said()).toBe(`${ONE} ${TWO}`)
    // Запрос третьего куска уже ушёл — дожидаемся его, чтобы он не попал в следующий тест
    await waitForSlow(() => expect(sent).toEqual([ONE, TWO, THREE]))
    speaker.stop()
    expect(speaker.said()).toBeNull()
    expect(await done).toBe(true)
  })

  test('громкость для шара: пока отвечает сервер — число, в тишине между кусками — 0, а не null', async () => {
    let arrive = () => {}
    const late = new Promise<void>((resolve) => { arrive = resolve })
    // Второй кусок сервер готовит дольше, чем звучит первый
    speech(async (n, text) => {
      if (n === 2) await late
      return mp3(text)
    })
    const speaker = talking()
    expect(speaker.level()).toBeNull()
    const done = speaker.speak(ANSWER)
    // До первого звука мерить нечего — шар движется сам, как раньше
    expect(speaker.level()).toBeNull()
    await waitForSlow(() => expect(sent).toHaveLength(2))
    expect(played).toEqual([ONE])
    expect(speaker.level()).toBe(0.5)
    // Первый кусок отзвучал, второго ещё нет: тишина — это 0. С null шар перешёл бы на придуманное движение «говорю»
    soundEnds()
    await pause()
    expect(played).toEqual([ONE])
    expect(speaker.level()).toBe(0)
    arrive()
    await waitForSlow(() => expect(played).toEqual([ONE, TWO]))
    expect(speaker.level()).toBe(0.5)
    // Замолчал — снова мерить нечего
    speaker.stop()
    expect(await done).toBe(true)
    expect(speaker.level()).toBeNull()
  })

  test('первый кусок сервер не отдал (409 или не звук) — просим ещё раз; снова отказ — весь ответ читает голос устройства. Следующую реплику снова просим у сервера', async () => {
    speech(refused)
    const speaker = talking()
    expect(await speaker.speak(ANSWER)).toBe(true)
    // Быстрый отказ повторили один раз: занятому серверу хватает доли секунды
    expect(sent).toEqual([ONE, ONE])
    expect(played).toEqual([])
    expect(spoken.join(' ')).toBe(ANSWER)
    expect(speaker.level()).toBeNull()
    // Одна заминка не меняет голос на весь разговор: следующую реплику снова просим у сервера. Второй отказ подряд —
    // какое-то время не ждём
    spoken = []
    expect(await speaker.speak('Хорошо.')).toBe(true)
    expect(sent).toEqual([ONE, ONE, 'Хорошо.', 'Хорошо.'])
    expect(await speaker.speak('Готово.')).toBe(true)
    expect(spoken).toEqual(['Хорошо.', 'Готово.'])
    expect(sent).toHaveLength(4)

    // Новый разговор — сервер пробуем снова; отдал не звук (не декодируется) — тоже голос устройства
    speech(() => mp3(BROKEN))
    speaker.begin({ server: true })
    spoken = []
    expect(await speaker.speak(ANSWER)).toBe(true)
    expect(sent).toEqual([ONE, ONE, 'Хорошо.', 'Хорошо.', ONE, ONE])
    expect(played).toEqual([])
    expect(spoken.join(' ')).toBe(ANSWER)
  })

  test('первый кусок: сервер был занят и со второго раза ответил — ответ звучит его голосом, голос устройства не понадобился', async () => {
    speech((n, text) => (n === 1 ? refused() : mp3(text)))
    const speaker = talking()
    const done = speaker.speak('Записал.')
    await until(() => played.length === 1)
    soundEnds()
    expect(await done).toBe(true)
    expect(sent).toEqual(['Записал.', 'Записал.'])
    expect(played).toEqual(['Записал.'])
    expect(spoken).toEqual([])
  })

  test('отказы подряд: сервер не спрашиваем — но недолго; потом пробуем с коротким сроком, и голос сервера возвращается сам', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    let answer: (text: string) => Response | Promise<Response> = refused
    speech((_n, text) => answer(text))
    const speaker = talking()
    const failing = async (text: string) => {
      const done = speaker.speak(text)
      // Первый отказ → пауза перед повтором → второй отказ
      await until(() => sent.filter((t) => t === text).length === 1)
      await pause(60)
      await vi.advanceTimersByTimeAsync(400)
      await until(() => sent.filter((t) => t === text).length === 2)
      expect(await done).toBe(true)
    }
    await failing('Первая.')
    await failing('Вторая.')
    expect(sent).toHaveLength(4)
    // Два отказа подряд: какое-то время каждую реплику сразу читает голос устройства — без ожидания в тишине
    expect(await speaker.speak('Третья.')).toBe(true)
    expect(sent).toHaveLength(4)
    expect(spoken).toEqual(['Первая.', 'Вторая.', 'Третья.'])
    // Прошло время — пробуем сервер снова. Он всё ещё молчит: ждём недолго, а не шесть секунд
    await vi.advanceTimersByTimeAsync(SERVER_REST_MS)
    answer = silent
    const probe = speaker.speak('Четвёртая.')
    await until(() => sent.length === 5)
    await vi.advanceTimersByTimeAsync(PROBE_TIMEOUT_MS)
    expect(await probe).toBe(true)
    expect(spoken).toEqual(['Первая.', 'Вторая.', 'Третья.', 'Четвёртая.'])
    // Ещё раз подождали — сервер ожил: голос вернулся без нового разговора
    await vi.advanceTimersByTimeAsync(SERVER_REST_MS)
    answer = mp3
    const back = speaker.speak('Пятая.')
    await until(() => played.length === 1)
    soundEnds()
    expect(await back).toBe(true)
    expect(played).toEqual(['Пятая.'])
    const next = speaker.speak('Шестая.')
    await until(() => played.length === 2)
    soundEnds()
    expect(await next).toBe(true)
    expect(spoken).toHaveLength(4)
  })

  test('фраза начала разговора: запрос уходит сразу при начале (сервер по нему «разогревает» голос), сама фраза звучит из памяти', async () => {
    speech()
    const speaker = createSpeaker()
    speaker.begin({ server: true, warm: 'Слушаю.' })
    await until(() => sent.length === 1)
    // «Слушаю.» не просим второй раз — играет то, что уже запрошено
    const hello = speaker.speak('Слушаю.')
    await until(() => played.length === 1)
    soundEnds()
    expect(await hello).toBe(true)
    expect(sent).toEqual(['Слушаю.'])
    // Следующий разговор: запрос снова ушёл (разбудить сервер), а фраза звучит сразу — её звук в памяти
    speech(silent)
    speaker.begin({ server: true, warm: 'Слушаю.' })
    await until(() => sent.length === 2)
    const again = speaker.speak('Слушаю.')
    await until(() => played.length === 2)
    soundEnds()
    expect(await again).toBe(true)
    expect(played).toEqual(['Слушаю.', 'Слушаю.'])
    expect(spoken).toEqual([])
  })

  test('фраза начала разговора не получилась заранее — просим её как обычный ответ', async () => {
    speech((n, text) => (n <= 2 ? refused() : mp3(text)))
    const speaker = createSpeaker()
    speaker.begin({ server: true, warm: 'Слушаю.' })
    const hello = speaker.speak('Слушаю.')
    await until(() => played.length === 1)
    soundEnds()
    expect(await hello).toBe(true)
    expect(sent).toEqual(['Слушаю.', 'Слушаю.', 'Слушаю.'])
    expect(spoken).toEqual([])
  })

  test('второй кусок не получился с первого раза — просим ещё раз, и весь ответ звучит голосом сервера', async () => {
    speech((n, text) => (n === 2 ? refused() : mp3(text)))
    const speaker = talking()
    const done = speaker.speak(ANSWER)
    await waitForSlow(() => expect(sent).toEqual([ONE, TWO, TWO]))
    soundEnds()
    await waitForSlow(() => expect(played).toEqual([ONE, TWO]))
    await waitForSlow(() => expect(sent).toEqual([ONE, TWO, TWO, THREE]))
    soundEnds()
    await waitForSlow(() => expect(played).toEqual([ONE, TWO, THREE]))
    soundEnds()
    expect(await done).toBe(true)
    expect(spoken).toEqual([])
  })

  test('второй кусок не получился дважды — первый прозвучал голосом сервера, остаток дочитал голос устройства, без повтора', async () => {
    speech((n, text) => (n === 2 || n === 3 ? refused() : mp3(text)))
    const speaker = talking()
    const done = speaker.speak(ANSWER)
    await waitForSlow(() => expect(sent).toEqual([ONE, TWO, TWO]))
    // Отказ пришёл, пока первый кусок ещё звучит, — голос устройства его не перебивает
    await pause()
    expect(spoken).toEqual([])
    soundEnds()
    expect(await done).toBe(true)
    expect(played).toEqual([ONE])
    expect(spoken.join(' ')).toBe(`${TWO} ${THREE}`)
    expect(speaker.level()).toBeNull()
    // Третий кусок у сервера уже не просили; следующая реплика — снова голосом сервера
    expect(sent).toHaveLength(3)
    spoken = []
    const next = speaker.speak('Хорошо.')
    await waitForSlow(() => expect(played).toEqual([ONE, 'Хорошо.']))
    soundEnds()
    expect(await next).toBe(true)
    expect(spoken).toEqual([])
  })

  test('дочитать нечем (на устройстве нет русского голоса): начало прозвучало — ответ услышан; не прозвучало ничего — ответ только на экране', async () => {
    voices = [v('Samantha', { lang: 'en-US' })]
    speech((n, text) => (n === 1 ? mp3(text) : refused()))
    const speaker = talking()
    const done = speaker.speak(ANSWER)
    await waitForSlow(() => expect(sent).toHaveLength(3))
    soundEnds()
    expect(await done).toBe(true)
    // Тот же отказ на первом же куске: вслух не прозвучало ничего
    speech(refused)
    speaker.begin({ server: true })
    expect(await speaker.speak(ANSWER)).toBe(false)
    expect(played).toEqual([ONE])
    expect(spoken).toEqual([])
  })

  test('у устройства нет своего голоса (окно Telegram на Android): один отказ сервера разговор без звука не оставляет', async () => {
    // Браузер говорить не умеет вовсе: speechSynthesis нет
    vi.stubGlobal('SpeechSynthesisUtterance', undefined)
    let fail = true
    speech((_n, text) => (fail ? refused() : mp3(text)))
    const speaker = talking()
    // Сервер отказал (и на повторную просьбу тоже): вслух — ничего (читать нечем)
    expect(await speaker.speak('Записал.')).toBe(false)
    expect(sent).toEqual(['Записал.', 'Записал.'])
    // Следующая реплика снова просит звук у сервера — и он уже отвечает
    fail = false
    const said = speaker.speak('Напомню утром.')
    await until(() => played.length === 1)
    soundEnds()
    expect(await said).toBe(true)
    expect(sent).toEqual(['Записал.', 'Записал.', 'Напомню утром.'])
    // Два отказа подряд — сервер какое-то время не спрашиваем: каждая реплика ждала бы его в тишине
    fail = true
    expect(await speaker.speak('Первая.')).toBe(false)
    expect(await speaker.speak('Вторая.')).toBe(false)
    expect(sent).toHaveLength(7)
    fail = false
    expect(await speaker.speak('Третья.')).toBe(false)
    expect(sent).toHaveLength(7)
    expect(spoken).toEqual([])
    // Новый разговор — всё сначала
    speaker.begin({ server: true })
    const again = speaker.speak('Слушаю.')
    await until(() => played.length === 2)
    soundEnds()
    expect(await again).toBe(true)
  })

  test(`первый кусок не пришёл за ${FIRST_CHUNK_TIMEOUT_MS / 1000} секунд — запрос отменён, весь ответ читает голос устройства`, async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    speech(silent)
    const speaker = talking()
    const done = speaker.speak(ANSWER)
    await until(() => sent.length === 1)
    await vi.advanceTimersByTimeAsync(FIRST_CHUNK_TIMEOUT_MS - 1)
    expect(signals[0]!.aborted).toBe(false)
    expect(spoken).toEqual([])
    await vi.advanceTimersByTimeAsync(1)
    expect(await done).toBe(true)
    expect(signals[0]!.aborted).toBe(true)
    expect(played).toEqual([])
    expect(spoken.join(' ')).toBe(ANSWER)
    // Отмена — не «сервер не отвечает»: плашки «Tish обновляется» из-за неё нет
    expect(isUpdatingNow()).toBe(false)
  })

  test(`следующий кусок ждём дольше — ${NEXT_CHUNK_TIMEOUT_MS / 1000} секунд: не пришёл — запрос отменён, остаток дочитывает голос устройства`, async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    speech((n, text) => (n === 1 ? mp3(text) : silent()))
    const speaker = talking()
    const done = speaker.speak(ANSWER)
    await until(() => sent.length === 2)
    // Первый кусок отзвучал, второго всё нет
    soundEnds()
    await vi.advanceTimersByTimeAsync(NEXT_CHUNK_TIMEOUT_MS - 1)
    expect(signals[1]!.aborted).toBe(false)
    expect(spoken).toEqual([])
    await vi.advanceTimersByTimeAsync(1)
    expect(await done).toBe(true)
    expect(signals[1]!.aborted).toBe(true)
    expect(played).toEqual([ONE])
    expect(spoken.join(' ')).toBe(`${TWO} ${THREE}`)
    expect(isUpdatingNow()).toBe(false)
  })

  test('«стоп» и новая реплика: звук оборван, идущий запрос отменён, новых нет — а сервер после этого говорит как прежде', async () => {
    // Второй и третий запросы сервер готовит долго
    speech((n, text) => (n === 2 || n === 3 ? silent() : mp3(text)))
    const speaker = talking()
    const done = speaker.speak(ANSWER)
    // Первый кусок звучит, второй запрошен
    await waitForSlow(() => expect(sent).toEqual([ONE, TWO]))
    expect(played).toEqual([ONE])
    speaker.stop()
    expect(await done).toBe(true)
    expect(cut).toBe(1)
    await waitForSlow(() => expect(signals[1]!.aborted).toBe(true))
    // Ни новых запросов, ни голоса устройства вдогонку; отмена — не «сервер не отвечает»
    await pause()
    expect(sent).toHaveLength(2)
    expect(spoken).toEqual([])
    expect(isUpdatingNow()).toBe(false)

    // Новая реплика, пока сервер ещё готовит первый кусок прежней: тот запрос тоже отменён, новую озвучивает сервер
    const waiting = speaker.speak(ANSWER)
    await waitForSlow(() => expect(sent).toHaveLength(3))
    const again = speaker.speak('Хорошо.')
    expect(await waiting).toBe(true)
    await waitForSlow(() => expect(signals[2]!.aborted).toBe(true))
    await waitForSlow(() => expect(played).toEqual([ONE, 'Хорошо.']))
    soundEnds()
    expect(await again).toBe(true)
    // Прервали — не значит «сервер отказал»: и следующие реплики разговора озвучивает он
    const next = speaker.speak('Готово.')
    await waitForSlow(() => expect(played).toEqual([ONE, 'Хорошо.', 'Готово.']))
    soundEnds()
    expect(await next).toBe(true)
    expect(sent).toEqual([ONE, TWO, ONE, 'Хорошо.', 'Готово.'])
    expect(spoken).toEqual([])
    expect(isUpdatingNow()).toBe(false)
  })
})

describe('громкость, темп и короткие реплики наготове', () => {
  /** Усилитель между звуком и динамиком: что на нём выставлено и куда он подключён. */
  let amp: { value: number; smooth: number[]; to: unknown } = { value: 1, smooth: [], to: null }
  /** С какой скоростью проигрывался каждый кусок. */
  let rates: number[] = []
  const LIMITER = { name: 'ограничитель' }

  const SPEAKERS = { name: 'динамик' }

  /** Web Audio с усилителем и ограничителем — как в настоящем браузере. */
  class AmpAudioContext extends FakeAudioContext {
    currentTime = 0
    destination = SPEAKERS
    createBufferSource() {
      // Тот же источник (его и «дослушивает» тест), только с темпом
      const node = Object.assign(super.createBufferSource(), { playbackRate: { value: 1 } })
      const start = node.start
      node.start = () => {
        rates.push(node.playbackRate.value)
        start()
      }
      return node
    }
    createGain() {
      return {
        gain: {
          get value() { return amp.value },
          set value(v: number) { amp.value = v },
          setTargetAtTime(v: number) { amp.smooth.push(v) },
          cancelScheduledValues() {},
          setValueAtTime(v: number) { amp.value = v },
        },
        connect(to: unknown) { amp.to = to },
        disconnect() { amp.to = null },
      }
    }
    createDynamicsCompressor() {
      const knob = () => ({ value: 0 })
      return { ...LIMITER, threshold: knob(), knee: knob(), ratio: knob(), attack: knob(), release: knob(), connect() {} }
    }
  }

  beforeEach(() => {
    sent = []
    signals = []
    played = []
    sounding = null
    cut = 0
    spoken = []
    voices = [v('Тестовый голос')]
    amp = { value: 1, smooth: [], to: null }
    rates = []
    vi.stubGlobal('AudioContext', AmpAudioContext)
    vi.stubGlobal('speechSynthesis', fakeSynth)
    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
  })

  /** Сказать фразу голосом сервера и дослушать. */
  async function say(speaker: ReturnType<typeof createSpeaker>, text: string) {
    const before = played.length
    const done = speaker.speak(text)
    await until(() => played.length === before + 1)
    soundEnds()
    expect(await done).toBe(true)
  }

  test('короткие реплики готовим заранее: одна за вызов, каждая один раз — и звучат они уже без запроса', async () => {
    speech()
    const speaker = talking()
    const ready = ['Секунду.', 'Хорошо.', 'Секунду.']
    // Одна за вызов: перед самим ответом в очереди сервера озвучки не должно стоять несколько заготовок
    speaker.keep(ready)
    await until(() => sent.length === 1)
    await pause(60)
    expect(sent).toEqual(['Секунду.'])
    speaker.keep(ready)
    await until(() => sent.length === 2)
    expect(sent).toEqual(['Секунду.', 'Хорошо.'])
    // Сервер больше не нужен: звук в памяти
    speech(silent)
    await say(speaker, 'Секунду.')
    await say(speaker, 'Хорошо.')
    expect(played).toEqual(['Секунду.', 'Хорошо.'])
    // Всё готово — новых запросов нет
    speaker.keep(ready)
    await pause()
    expect(sent).toEqual(['Секунду.', 'Хорошо.'])
  })

  test('реплика не приготовилась (сервер отказал) — в памяти не остаётся: скажем её обычным порядком', async () => {
    speech((n, text) => (n <= 2 ? refused() : mp3(text)))
    const speaker = talking()
    speaker.keep(['Секунду.'])
    await until(() => sent.length === 2)
    await pause(60)
    await say(speaker, 'Секунду.')
    expect(sent).toEqual(['Секунду.', 'Секунду.', 'Секунду.'])
    expect(spoken).toEqual([])
  })

  test('«громче» и «тише» — по шагу, до упора; громче обычного звук идёт через ограничитель', async () => {
    speech()
    const speaker = talking()
    await say(speaker, 'Раз.')
    // Обычная громкость — напрямую в динамик
    expect(amp.value).toBe(1)
    expect(amp.to).toBe(SPEAKERS)
    // Громче: два шага есть, третьего нет
    expect(speaker.louder(1)).toBe(true)
    expect(amp.value).toBe(VOLUME_STEPS[3])
    expect((amp.to as { name?: string }).name).toBe(LIMITER.name)
    expect(speaker.louder(1)).toBe(true)
    expect(speaker.louder(1)).toBe(false)
    expect(amp.value).toBe(VOLUME_STEPS[4])
    // Тише: до самого тихого шага — и снова напрямую, без ограничителя
    for (let i = 0; i < 4; i++) expect(speaker.louder(-1)).toBe(true)
    expect(speaker.louder(-1)).toBe(false)
    expect(amp.value).toBe(VOLUME_STEPS[0])
    expect(amp.to).toBe(SPEAKERS)
    // Громкость держится и в следующих репликах разговора
    await say(speaker, 'Два.')
    expect(amp.value).toBe(VOLUME_STEPS[0])
  })

  test('голос устройства громче обычного не умеет: «громче» — отказ, «тише» — работает', () => {
    const speaker = createSpeaker()
    speaker.begin({ server: false })
    expect(speaker.louder(1)).toBe(false)
    expect(speaker.louder(-1)).toBe(true)
    expect(speaker.louder(1)).toBe(true)
  })

  test('«помедленнее» и «побыстрее» — следующий кусок звучит в новом темпе', async () => {
    speech()
    const speaker = talking()
    await say(speaker, 'Раз.')
    expect(speaker.faster(-1)).toBe(true)
    await say(speaker, 'Два.')
    expect(speaker.faster(1)).toBe(true)
    expect(speaker.faster(1)).toBe(true)
    await say(speaker, 'Три.')
    expect(rates).toEqual([1, PACE_STEPS[1], PACE_STEPS[3]])
    expect(speaker.faster(1)).toBe(true)
    expect(speaker.faster(1)).toBe(false)
  })

  test('человек заговорил поверх ответа — тише, плавно; замолчали или показалось — громкость возвращается', async () => {
    speech()
    const speaker = talking()
    const done = speaker.speak('Сегодня у вас шесть приёмов.')
    await until(() => played.length === 1)
    speaker.duck(true)
    expect(amp.smooth).toEqual([0.3])
    // Показалось — вернули
    speaker.duck(false)
    expect(amp.smooth).toEqual([0.3, 1])
    // Перебили: голос замолк — следующая реплика звучит в полный голос
    speaker.duck(true)
    speaker.stop()
    expect(await done).toBe(true)
    expect(amp.value).toBe(1)
  })

  test('говорит голос устройства — это видно: поверх такого ответа не слушаем', async () => {
    const speaker = createSpeaker()
    speaker.begin({ server: false })
    expect(speaker.byDevice()).toBe(false)
    const done = speaker.speak('Сегодня приёмов нет.')
    expect(speaker.byDevice()).toBe(true)
    expect(await done).toBe(true)
    expect(speaker.byDevice()).toBe(false)
  })
})

