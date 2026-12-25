import { http, HttpResponse } from 'msw'

import { isUpdatingNow } from '../api/updating'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import {
  createSpeaker, DEVICE_RATE, FIRST_CHUNK_TIMEOUT_MS, isMaleVoice, NEXT_CHUNK_TIMEOUT_MS, russianVoice, voicePitch, voiceScore,
} from './speaker'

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
  // Ответ на три куска: первая фраза — первый кусок; две следующие склеены; последняя в предел куска уже не влезла
  const ONE = 'Сегодня у вас шесть приёмов, первый начинается в девять часов.'
  const TWO = 'Утром придут двое на лечение кариеса, каждый приём займёт один час и пройдёт в первом кабинете.'
  const THREE = 'Потом окно до двенадцати: можно позвонить в лабораторию и проверить, готова ли коронка для вечернего приёма. '
    + 'После обеда три приёма подряд, последний закончится в шесть вечера, и на этом день клиники завершён.'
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

  test('первый кусок сервер не отдал (409 или не звук) — весь ответ читает голос устройства; следующую реплику снова просим у сервера, два отказа подряд — больше не просим', async () => {
    speech(refused)
    const speaker = talking()
    expect(await speaker.speak(ANSWER)).toBe(true)
    expect(sent).toEqual([ONE])
    expect(played).toEqual([])
    expect(spoken.join(' ')).toBe(ANSWER)
    expect(speaker.level()).toBeNull()
    // Одна заминка не меняет голос на весь разговор: следующую реплику снова просим у сервера. Второй отказ — больше не ждём
    spoken = []
    expect(await speaker.speak('Хорошо.')).toBe(true)
    expect(sent).toEqual([ONE, 'Хорошо.'])
    expect(await speaker.speak('Готово.')).toBe(true)
    expect(spoken).toEqual(['Хорошо.', 'Готово.'])
    expect(sent).toHaveLength(2)

    // Новый разговор — сервер пробуем снова; отдал не звук (не декодируется) — тоже голос устройства
    speech(() => mp3(BROKEN))
    speaker.begin({ server: true })
    spoken = []
    expect(await speaker.speak(ANSWER)).toBe(true)
    expect(sent).toEqual([ONE, 'Хорошо.', ONE])
    expect(played).toEqual([])
    expect(spoken.join(' ')).toBe(ANSWER)
  })

  test('второй кусок не получился — первый прозвучал голосом сервера, остаток дочитал голос устройства, без повтора', async () => {
    speech((n, text) => (n === 2 ? refused() : mp3(text)))
    const speaker = talking()
    const done = speaker.speak(ANSWER)
    await waitForSlow(() => expect(sent).toEqual([ONE, TWO]))
    // Отказ пришёл, пока первый кусок ещё звучит, — голос устройства его не перебивает
    await pause()
    expect(spoken).toEqual([])
    soundEnds()
    expect(await done).toBe(true)
    expect(played).toEqual([ONE])
    expect(spoken.join(' ')).toBe(`${TWO} ${THREE}`)
    expect(speaker.level()).toBeNull()
    // Третий кусок у сервера уже не просили; следующая реплика — снова голосом сервера
    expect(sent).toHaveLength(2)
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
    await waitForSlow(() => expect(sent).toHaveLength(2))
    soundEnds()
    expect(await done).toBe(true)
    // Тот же отказ на первом же куске: вслух не прозвучало ничего
    speech(refused)
    speaker.begin({ server: true })
    expect(await speaker.speak(ANSWER)).toBe(false)
    expect(played).toEqual([ONE])
    expect(spoken).toEqual([])
  })

  test('у устройства нет своего голоса (окно Telegram на Android): один отказ сервера разговор без звука не оставляет, два подряд — оставляют', async () => {
    // Браузер говорить не умеет вовсе: speechSynthesis нет
    vi.stubGlobal('SpeechSynthesisUtterance', undefined)
    let fail = true
    speech((_n, text) => (fail ? refused() : mp3(text)))
    const speaker = talking()
    // Сервер отказал: вслух — ничего (читать нечем)
    expect(await speaker.speak('Записал.')).toBe(false)
    expect(sent).toEqual(['Записал.'])
    // Следующая реплика снова просит звук у сервера — и он уже отвечает
    fail = false
    const said = speaker.speak('Напомню утром.')
    await until(() => played.length === 1)
    soundEnds()
    expect(await said).toBe(true)
    expect(sent).toEqual(['Записал.', 'Напомню утром.'])
    // Два отказа подряд — сервер больше не спрашиваем: каждая реплика ждала бы его в тишине
    fail = true
    expect(await speaker.speak('Первая.')).toBe(false)
    expect(await speaker.speak('Вторая.')).toBe(false)
    expect(sent).toHaveLength(4)
    fail = false
    expect(await speaker.speak('Третья.')).toBe(false)
    expect(sent).toHaveLength(4)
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
