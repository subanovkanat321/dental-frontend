import type { Recognition, RecognitionResult } from '../lib/speech'
import { alternatives, CONTINUE_WAIT_MS, HEARD_VARIANTS, MAX_CONTINUES, phraseVariants, unfinished, unfinishedVisit } from './heard'
import { listen, MAX_LISTEN_MS } from './listener'
import { stripWakeWord } from './speechText'

/** Одна распознанная часть: варианты по убыванию уверенности. */
const part = (isFinal: boolean, ...texts: string[]): RecognitionResult => {
  const result: RecognitionResult = { isFinal, length: texts.length, 0: { transcript: texts[0] ?? '' } }
  texts.forEach((transcript, i) => { result[i] = { transcript } })
  return result
}

test.each([
  ['запиши Асанова на', true],
  ['запиши Асанова на завтра в', true],
  ['выручка за', true],
  ['перенеси приём с', true],
  ['покажи', true],
  ['Альтрон, покажи пожалуйста', true],
  ['сколько', true],
  ['запиши Асанова и', true],
  ['запиши Асанова э', true],
  ['ну', true],
  // Одно обращение — вопрос ещё впереди
  ['Альтрон', true],
  ['аль трон,', true],
  // Законченные фразы и короткие ответы — ждать нечего
  ['запиши Асанова на завтра в три', false],
  ['кто следующий', false],
  ['да', false],
  ['нет', false],
  ['отмена', false],
  // «Запиши» и «записать» — ответ «да» на карточку
  ['запиши', false],
  ['записать', false],
  ['второй', false],
  ['в три', false],
  ['что', false],
  ['Что?', false],
  ['спасибо', false],
  ['эээ ну это самое', false],
  ['', false],
  ['   ', false],
])('оборвана ли фраза «%s» — %s', (text, expected) => {
  expect(unfinished(text)).toBe(expected)
})

// Приём: врач называет зуб, думает и продолжает — «Что с 36?» посреди фразы перебивало бы его
test.each([
  ['36', true],
  ['зуб 36', true],
  ['тридцать шестой зуб, 36-й', false],
  ['36 и 37', true],
  ['36 анестезия плюс', true],
  ['сделал пломбу и ещё', true],
  ['36 анестезия, пломба', false],
  ['36 удалил', false],
  ['осмотр', false],
  ['записать', false],
  ['да', false],
  ['99', false],
  ['', false],
])('приём, «%s» — ещё говорит: %s', (text, expected) => {
  expect(unfinishedVisit(text)).toBe(expected)
})

test('обращение по имени — во всех вариантах, как его пишет распознавание; фамилии и похожие слова не трогаем', () => {
  for (const said of ['Альтрон, кто следующий', 'ультрон кто следующий', 'аль трон кто следующий', 'альт рон, кто следующий', 'Ал трон кто следующий',
    'Эльтрон, кто следующий', 'альтронд кто следующий', 'Ну, Альтрон, кто следующий', 'Так, альтрон. Кто следующий', 'Альтрон — кто следующий',
    'Альтрону кто следующий']) {
    expect(stripWakeWord(said).toLowerCase()).toBe('кто следующий')
  }
  for (const said of ['Кто такой Альтрон?', 'Альтронов пришёл', 'Альтернатива есть?', 'Антон пришёл', 'трон свободен', 'ну что завтра']) {
    expect(stripWakeWord(said)).toBe(said)
  }
  expect(stripWakeWord('Эй, альтрон!')).toBe('')
})

test('варианты части фразы: без пустых и повторов, не больше пяти, главный — первым; браузер без числа вариантов — один', () => {
  expect(alternatives(part(true, 'запиши осанова', 'Запиши Осанова', ' запиши Асанова ', '', 'запиши а санова'))).toEqual(
    ['запиши осанова', 'запиши Асанова', 'запиши а санова'])
  expect(alternatives(part(true, '1', '2', '3', '4', '5', '6', '7'))).toHaveLength(HEARD_VARIANTS)
  expect(alternatives({ isFinal: true, 0: { transcript: 'кто следующий' } })).toEqual(['кто следующий'])
  expect(alternatives(part(true, '  '))).toEqual([])
})

test('запасные варианты целой фразы: в каждом меняется одна часть; сначала вторые варианты частей, потом третьи', () => {
  expect(phraseVariants([['запиши осанова', 'запиши Асанова', 'запиши а санова']])).toEqual(['запиши Асанова', 'запиши а санова'])
  expect(phraseVariants([['запиши осанова на', 'запиши Асанова на'], ['завтра в три', 'завтра в 3', 'завтра утри']])).toEqual([
    'запиши Асанова на завтра в три', 'запиши осанова на завтра в 3', 'запиши осанова на завтра утри'])
  // Вариант один — запасных нет
  expect(phraseVariants([['кто следующий']])).toEqual([])
  expect(phraseVariants([])).toEqual([])
  // Не больше четырёх запасных (с главным — пять)
  expect(phraseVariants([['а', 'б', 'в'], ['г', 'д', 'е'], ['ж', 'з', 'и']])).toHaveLength(HEARD_VARIANTS - 1)
})

describe('распознавание браузера', () => {
  /** Сессии распознавания по порядку: тест сам говорит, что «услышано» в каждой. */
  let sessions: FakeRecognition[] = []

  class FakeRecognition implements Recognition {
    lang = ''
    continuous = true
    interimResults = false
    maxAlternatives = 1
    onresult: Recognition['onresult'] = null
    onerror: Recognition['onerror'] = null
    onend: Recognition['onend'] = null
    started = false
    ended = false
    constructor() { sessions.push(this) }
    start() { this.started = true }
    stop() { this.end() }
    /** Браузер что-то услышал: окончательные части и то, что ещё уточняется. */
    hear(...results: RecognitionResult[]) { this.onresult?.({ resultIndex: 0, results }) }
    end() {
      if (this.ended) return
      this.ended = true
      this.onend?.()
    }
  }

  beforeEach(() => {
    sessions = []
    vi.useFakeTimers()
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
  })
  afterEach(() => { vi.useRealTimers() })

  test('просим несколько вариантов; услышали — главный текст и запасные варианты; на экран — что слышно сейчас', async () => {
    const interim: string[] = []
    const l = listen({ server: false, onInterim: (t) => interim.push(t) })
    const s = sessions[0]!
    expect([s.lang, s.continuous, s.interimResults, s.maxAlternatives]).toEqual(['ru-RU', false, true, HEARD_VARIANTS])
    s.hear(part(false, 'запиши'))
    s.hear(part(true, 'запиши осанова на завтра', 'запиши Асанова на завтра'))
    s.end()
    expect(await l.result).toEqual({ text: 'запиши осанова на завтра', variants: ['запиши Асанова на завтра'] })
    expect(interim).toEqual(['запиши', 'запиши осанова на завтра'])
    expect(sessions).toHaveLength(1)
  })

  test('вариант один — запасных не шлём', async () => {
    const l = listen({ server: false })
    sessions[0]!.hear(part(true, 'кто следующий'))
    sessions[0]!.end()
    expect(await l.result).toEqual({ text: 'кто следующий' })
  })

  test('фраза оборвана на паузе («…на») — слушаем дальше и склеиваем; варианты собираются из обеих частей', async () => {
    const interim: string[] = []
    const l = listen({ server: false, onInterim: (t) => interim.push(t) })
    sessions[0]!.hear(part(true, 'запиши осанова на', 'запиши Асанова на'))
    sessions[0]!.end()
    // Браузер закончил, а фраза нет — тут же слушаем снова
    expect(sessions).toHaveLength(2)
    expect(sessions[1]!.started).toBe(true)
    sessions[1]!.hear(part(false, 'завтра'))
    // Заговорили — сколько ждать конца фразы, решает уже браузер, а не наш короткий срок
    await vi.advanceTimersByTimeAsync(CONTINUE_WAIT_MS * 2)
    expect(sessions[1]!.ended).toBe(false)
    sessions[1]!.hear(part(true, 'завтра в три'))
    sessions[1]!.end()
    expect(await l.result).toEqual({ text: 'запиши осанова на завтра в три', variants: ['запиши Асанова на завтра в три'] })
    expect(interim[interim.length - 1]).toBe('запиши осанова на завтра в три')
    expect(sessions).toHaveLength(2)
  })

  test('продолжения не дождались — отдаём, что услышали: без лишнего ожидания', async () => {
    const l = listen({ server: false })
    sessions[0]!.hear(part(true, 'покажи'))
    sessions[0]!.end()
    expect(sessions).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(CONTINUE_WAIT_MS - 1)
    expect(sessions[1]!.ended).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(await l.result).toEqual({ text: 'покажи' })
    // Молчали — третий раз не слушаем
    expect(sessions).toHaveLength(2)
  })

  test(`одну фразу дослушиваем не больше ${MAX_CONTINUES} раз`, async () => {
    const l = listen({ server: false })
    sessions[0]!.hear(part(true, 'запиши на'))
    sessions[0]!.end()
    sessions[1]!.hear(part(true, 'завтра в'))
    sessions[1]!.end()
    sessions[2]!.hear(part(true, 'три и'))
    sessions[2]!.end()
    expect(await l.result).toEqual({ text: 'запиши на завтра в три и' })
    expect(sessions).toHaveLength(1 + MAX_CONTINUES)
  })

  test('нажали «договорил» или бросили — продолжения не ждём', async () => {
    const l = listen({ server: false })
    sessions[0]!.hear(part(true, 'запиши Асанова на'))
    l.stop()
    expect(await l.result).toEqual({ text: 'запиши Асанова на' })
    expect(sessions).toHaveLength(1)

    sessions = []
    const dropped = listen({ server: false })
    sessions[0]!.hear(part(true, 'запиши Асанова на'))
    dropped.cancel()
    expect(await dropped.result).toEqual({ error: 'silent' })
    expect(sessions).toHaveLength(1)
  })

  test('браузер закончил, не отметив слова окончательными (Safari) — берём, что слышали, а не «не расслышал»', async () => {
    const l = listen({ server: false })
    sessions[0]!.hear(part(false, 'кто следующий'))
    sessions[0]!.end()
    expect(await l.result).toEqual({ text: 'кто следующий' })
  })

  test('молчали, нет доступа к микрофону, сбой сервиса — как раньше', async () => {
    const silent = listen({ server: false })
    sessions[0]!.onerror?.({ error: 'no-speech' })
    sessions[0]!.end()
    expect(await silent.result).toEqual({ error: 'silent' })

    const denied = listen({ server: false })
    sessions[1]!.onerror?.({ error: 'not-allowed' })
    sessions[1]!.end()
    expect(await denied.result).toEqual({ error: 'denied' })

    const failed = listen({ server: false })
    sessions[2]!.onerror?.({ error: 'network' })
    sessions[2]!.end()
    expect(await failed.result).toEqual({ error: 'failed' })

    // Сбой посреди оборванной фразы — отдаём услышанное, не ждём продолжения
    const half = listen({ server: false })
    sessions[3]!.hear(part(true, 'запиши Асанова на'))
    sessions[3]!.onerror?.({ error: 'network' })
    sessions[3]!.end()
    expect(await half.result).toEqual({ text: 'запиши Асанова на' })
    expect(sessions).toHaveLength(4)
  })

  test('одна фраза не дольше предела: вышло время — отдаём услышанное', async () => {
    const l = listen({ server: false })
    sessions[0]!.hear(part(true, 'запиши Асанова на'))
    await vi.advanceTimersByTimeAsync(MAX_LISTEN_MS)
    expect(await l.result).toEqual({ text: 'запиши Асанова на' })
    expect(sessions).toHaveLength(1)
  })
})
