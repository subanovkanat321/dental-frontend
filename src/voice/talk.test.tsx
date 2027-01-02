import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, openItem, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { resetAppSpeaker } from './speaker'
import { resetEars } from './ears'
import { COMMAND_REPLY, CONFIRM_SHORT, NOT_CLEAR, NOT_CONFIRMED, NOT_HEARD, READY_PHRASES, resetPhrases } from './spoken'
import { resetStopEars } from './stopEars'
import { CONFIRM_QUESTION, FILLER_AFTER_MS, NOTE_DENIED, NOTE_FAILED, NOTE_PENDING, NOTE_SILENT } from './useTalk'
import { setWakeEnabled } from './wake'

/** Распознаватель на устройстве (voice/stopEars.ts): что он «слышит» поверх ответа, решает тест. */
const deviceEars = vi.hoisted(() => ({ made: [] as Array<{ partial: (text: string) => void; removed: boolean }> }))
vi.mock('./wake', async (original) => {
  class DeviceRecognizer {
    listeners = new Map<string, (message: unknown) => void>()
    removed = false
    constructor() { deviceEars.made.push(this) }
    on(event: string, listener: (message: unknown) => void) { this.listeners.set(event, listener) }
    setWords() {}
    acceptWaveform() {}
    remove() { this.removed = true }
    partial(text: string) { this.listeners.get('partialresult')?.({ event: 'partialresult', result: { partial: text } }) }
  }
  return { ...(await original<typeof import('./wake')>()), loadModel: () => Promise.resolve({ KaldiRecognizer: DeviceRecognizer }) }
})

type Answered = Schemas['AssistChatAnswered']
type Voice = Schemas['AssistControllerVoice']

const SUPPORT: Schemas['SupportBotInfo'] = { ai: true, dailyLimit: 30, usedToday: 2, maxLength: 1000 }
const plain = (text: string): Answered => ({ handled: true, text, rows: [], keepButtons: false, template: false })

/** Что «скажет» человек: по фразе на каждое включение микрофона; фразы кончились — молчит. */
let phrases: string[] = []
/** Чем кончится попытка слушать, если фраз нет: молчание или отказ в микрофоне. */
let micError: string | null = null
/** Микрофон слушает, пока его не остановят (нажатием на экране, «Закончить»), а не выключается сам. */
let holdMic = false

/**
 * Номер теста. Распознавание, включённое в конце прошлого теста, срабатывает уже в следующем (между тестами таймеры не
 * успевают) — и забирало бы его фразу: «Альтрон» нового теста слышал тишину. Чужой таймер ничего не трогает.
 */
let testRun = 0

/** Поддельное распознавание браузера: включили — «услышало» очередную фразу и выключилось. */
class FakeSpeech {
  lang = ''
  continuous = true
  interimResults = false
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null = null
  onerror: ((e: { error: string }) => void) | null = null
  onend: (() => void) | null = null
  start() {
    const born = testRun
    window.setTimeout(() => {
      if (born !== testRun) return
      const said = phrases.shift()
      if (said) this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: said } }] })
      else if (micError) this.onerror?.({ error: micError })
      else if (holdMic) return
      this.onend?.()
    }, 0)
  }
  stop() {
    if (holdMic) window.setTimeout(() => this.onend?.(), 0)
  }
}

/** Что произнёс голос устройства (без беззвучной «будящей» реплики). */
let spoken: string[] = []

class FakeUtterance {
  lang = ''
  voice: unknown = null
  rate = 1
  volume = 1
  onend: (() => void) | null = null
  onerror: ((e: { error: string }) => void) | null = null
  constructor(readonly text: string) {}
}

const fakeSynth = {
  speaking: false,
  getVoices: () => [{ lang: 'ru-RU', localService: true, default: true, name: 'Тестовый голос' }],
  speak(u: FakeUtterance) {
    if (u.text.trim()) spoken.push(u.text)
    window.setTimeout(() => u.onend?.(), 0)
  },
  cancel() {},
}

/** Звук сервера: поддельный Web Audio — «проигрывает» мгновенно. */
let played = 0

class FakeAudioContext {
  state = 'running'
  currentTime = 0
  destination = {}
  resume() { return Promise.resolve() }
  decodeAudioData(data: ArrayBuffer) { return Promise.resolve({ length: data.byteLength }) }
  createBufferSource() {
    const node = {
      buffer: null as unknown,
      onended: null as (() => void) | null,
      connect() {},
      start() {
        played++
        window.setTimeout(() => node.onended?.(), 0)
      },
      stop() {},
    }
    return node
  }
  createGain() {
    return { connect() {}, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} } }
  }
  createOscillator() {
    return { type: 'sine', frequency: { setValueAtTime() {} }, connect() {}, start() {}, stop() {} }
  }
}

function voice(info: Partial<Voice> = {}) {
  return http.get('*/api/assist/voice', () => HttpResponse.json({ available: false, speech: false, speechMaxChars: 600, ...info } satisfies Voice))
}

beforeEach(() => {
  testRun++
  phrases = []
  micError = null
  holdMic = false
  spoken = []
  played = 0
  // Без приветствия по времени суток: оно зависит от часа, в который идёт тест (про него — voice/spoken.test.ts)
  resetPhrases(true)
  vi.stubGlobal('webkitSpeechRecognition', FakeSpeech)
  vi.stubGlobal('speechSynthesis', fakeSynth)
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, admin: false })),
    http.get('*/api/support/tickets', () => HttpResponse.json([])),
    http.get('*/api/platform-info', () => HttpResponse.json({})),
    http.get('*/api/support/chat', () => HttpResponse.json(SUPPORT)),
    voice(),
  )
})
afterEach(() => {
  resetAppSpeaker()
  vi.unstubAllGlobals()
  window.location.hash = ''
})

async function openChat() {
  const user = userEvent.setup()
  renderApp()
  openItem('help')
  const panel = await screen.findByRole('complementary', { name: 'Помощь' })
  return { user, panel }
}

/** Что сервер озвучивал как ответы — без коротких реплик, звук которых приложение готовит заранее («Секунду.», «Хорошо.»). */
const answers = (sent: string[]) => sent.filter((t) => t === 'Слушаю.' || !READY_PHRASES.includes(t))

const STAGE = 'Альтрон — разговор голосом'
/** Экран «Альтрона»: поверх приложения, не внутри окна чата. */
const stage = () => screen.getByRole('dialog', { name: STAGE })

/** Замолчали — разговор окончен сам: микрофон выключен, экран остался, шар ждёт нажатия. */
async function paused() {
  await waitForSlow(() => expect(within(stage()).getByRole('button', { name: 'Начать разговор' })).toBeInTheDocument())
  expect(within(stage()).getByText('пауза')).toBeInTheDocument()
}

/** Экран закрыт («стоп», «Закончить», ✕) — снова переписка с полем вопроса. */
async function closed(panel: HTMLElement) {
  await waitForSlow(() => expect(screen.queryByRole('dialog', { name: STAGE })).not.toBeInTheDocument())
  // После ответа помощника по базе знаний поле называется «Дописать» — та же переписка
  expect(within(panel).getByRole('textbox', { name: /^(Ваш вопрос|Дописать)$/ })).toBeInTheDocument()
}

test('«Альтрон»: вопрос голосом — ответ в чате и вслух (без эмодзи и разметки); замолчали — разговор окончен сам', async () => {
  const asked: unknown[] = []
  let support = 0
  server.use(
    http.post('*/api/assist/chat', async ({ request }) => {
      asked.push(await request.json())
      return HttpResponse.json({ ...plain('❓ Завтра не подтвердили: 1\n10:00 — Тестова А.'), rows: [[{ text: 'Открыть приём', link: 'appointment=5' }]] } satisfies Answered)
    }),
    http.post('*/api/support/chat', () => { support++; return HttpResponse.json({}) }),
  )
  phrases = ['Альтрон, кто не подтвердил завтра?']
  const { user, panel } = await openChat()
  // Голосовая кнопка в чате одна — рядом со «Спросить» (владелец 2026-12-23)
  const start = await within(panel).findByRole('button', { name: 'Альтрон' })
  expect(start.closest('form')).toBe(within(panel).getByRole('button', { name: 'Спросить' }).closest('form'))
  expect(within(panel).queryByRole('button', { name: /голосом|Говорить/i })).not.toBeInTheDocument()
  await user.click(start)
  // Разговор — на своём экране поверх приложения: шар, «Закончить»
  expect(await screen.findByRole('dialog', { name: STAGE })).toBeInTheDocument()
  expect(within(stage()).getByRole('button', { name: 'Закончить' })).toBeInTheDocument()
  // Обращение «Альтрон» — не часть вопроса
  await waitForSlow(() => expect(asked).toEqual([{ text: 'кто не подтвердил завтра?', fresh: true }]))
  // Вопрос и ответ — в переписке, как набранные; кнопка ответа на месте
  expect(await within(panel).findByText('кто не подтвердил завтра?')).toBeInTheDocument()
  expect(within(panel).getByText(/Завтра не подтвердили: 1/)).toBeInTheDocument()
  expect(within(panel).getByRole('button', { name: 'Открыть приём' })).toBeInTheDocument()
  // …и на экране «Альтрона»: вопрос, ответ и переход — нажать пальцем
  expect(within(stage()).getByText('«кто не подтвердил завтра?»')).toBeInTheDocument()
  expect(within(stage()).getByText(/Завтра не подтвердили: 1/)).toBeInTheDocument()
  expect(within(stage()).getByRole('button', { name: 'Открыть приём' })).toBeInTheDocument()
  await waitForSlow(() => expect(spoken).toEqual(['Слушаю.', 'Завтра не подтвердили: 1. 10:00, Тестова А.']))
  // Больше ничего не сказали — микрофон выключен, ответ остался на экране; подсказки «не услышал» нет: вопрос уже был
  await paused()
  expect(within(stage()).getByText(/Завтра не подтвердили: 1/)).toBeInTheDocument()
  expect(screen.queryByText(NOTE_SILENT)).not.toBeInTheDocument()
  expect(support).toBe(0)
  // «Закончить» — снова переписка, с тем же вопросом и ответом
  await user.click(within(stage()).getByRole('button', { name: 'Закончить' }))
  await closed(panel)
  expect(within(panel).getByText(/Завтра не подтвердили: 1/)).toBeInTheDocument()
})

test('карточку подтверждают словом «да»: запись — только после него; «спасибо» заканчивает разговор', async () => {
  const pressed: unknown[] = []
  server.use(
    http.post('*/api/assist/chat', () => HttpResponse.json({
      ...plain('📅 Записать?\nТестов Б. · завтра 15:00'),
      rows: [[{ text: '✅ Да', data: 'as:tok:y', role: 'yes' }, { text: '✏️ Изменить', link: 'assist=tok' }, { text: '✖ Отмена', data: 'as:tok:n', role: 'no' }]],
    } satisfies Answered)),
    http.post('*/api/assist/press', async ({ request }) => {
      pressed.push(await request.json())
      return HttpResponse.json(plain('✅ Записал: Тестов Б., завтра 15:00') satisfies Answered)
    }),
  )
  phrases = ['запиши Бакыта на завтра на 15:00', 'Да.', 'Спасибо!']
  const { user, panel } = await openChat()
  await user.click(await within(panel).findByRole('button', { name: 'Альтрон' }))
  await waitForSlow(() => expect(spoken).toEqual([
    'Слушаю.',
    `Записать? Тестов Б., завтра 15:00. ${CONFIRM_QUESTION.replace(/[«»]/g, '')}`,
    'Записал: Тестов Б., завтра 15:00.',
    // На «спасибо» — не сухое «Хорошо», а как человек
    'Пожалуйста.',
  ]))
  expect(pressed).toEqual([{ data: 'as:tok:y' }])
  // Кнопки под подтверждённой карточкой убраны, как после нажатия
  expect(within(panel).queryByRole('button', { name: '✅ Да' })).not.toBeInTheDocument()
  // «Спасибо» — разговор окончен: экран закрылся сам
  await closed(panel)
})

/** Карточка записи, которая ждёт «да»; нажатия — в `pressed`. */
function bookingCard(pressed: unknown[]) {
  server.use(
    http.post('*/api/assist/chat', () => HttpResponse.json({
      ...plain('📅 Записать?\nТестов Б. · завтра 15:00'),
      rows: [[{ text: '✅ Да', data: 'as:tok:y', role: 'yes' }, { text: '✖ Отмена', data: 'as:tok:n', role: 'no' }]],
    } satisfies Answered)),
    http.post('*/api/assist/press', async ({ request }) => {
      pressed.push(await request.json())
      return HttpResponse.json(plain('✅ Записал: Тестов Б., завтра 15:00') satisfies Answered)
    }),
  )
}

test('«спасибо», а карточка ещё ждёт «да» — «Альтрон» не уходит молча, а спрашивает прямо', async () => {
  const pressed: unknown[] = []
  bookingCard(pressed)
  phrases = ['запиши Бакыта на завтра на 15:00', 'Спасибо!', 'Да.', 'Спасибо!']
  const { user, panel } = await openChat()
  await user.click(await within(panel).findByRole('button', { name: 'Альтрон' }))
  await closed(panel)
  // «Спасибо» записью не считается: сделано только после «да»
  expect(spoken.slice(2)).toEqual([NOT_CONFIRMED, 'Записал: Тестов Б., завтра 15:00.', expect.stringMatching(/Пожалуйста|Обращайтесь|Рад помочь/)])
  expect(pressed).toEqual([{ data: 'as:tok:y' }])
  expect(screen.queryByText(NOTE_PENDING)).not.toBeInTheDocument()
})

test('попрощались второй раз — разговор окончен, а в чате видно, что запись не подтверждена; нажали «Да» — подсказки нет', async () => {
  const pressed: unknown[] = []
  bookingCard(pressed)
  phrases = ['запиши Бакыта на завтра на 15:00', 'Спасибо!', 'Спасибо!']
  const { user, panel } = await openChat()
  await user.click(await within(panel).findByRole('button', { name: 'Альтрон' }))
  await closed(panel)
  expect(spoken.slice(2)).toEqual([NOT_CONFIRMED, expect.stringMatching(/Пожалуйста|Обращайтесь|Рад помочь/)])
  expect(pressed).toEqual([])
  expect(within(panel).getByText(NOTE_PENDING)).toBeInTheDocument()

  await user.click(within(panel).getByRole('button', { name: '✅ Да' }))
  expect(await within(panel).findByText(/Записал: Тестов Б/)).toBeInTheDocument()
  expect(within(panel).queryByText(NOTE_PENDING)).not.toBeInTheDocument()
})

test('«нет» — отмена карточки; слово «да» внутри длинной фразы — не подтверждение, а новый вопрос', async () => {
  const pressed: unknown[] = []
  const asked: string[] = []
  server.use(
    http.post('*/api/assist/chat', async ({ request }) => {
      const { text } = await request.json() as { text: string }
      asked.push(text)
      if (asked.length > 1) return HttpResponse.json(plain('Следующий — в 12:00.') satisfies Answered)
      return HttpResponse.json({
        ...plain('✖ Отменить запись?\nТестова А. · сегодня 10:00'),
        rows: [[{ text: '✅ Да', data: 'as:c:y', role: 'yes' }, { text: '✖ Отмена', data: 'as:c:n', role: 'no' }]],
      } satisfies Answered)
    }),
    http.post('*/api/assist/press', async ({ request }) => {
      pressed.push(await request.json())
      return HttpResponse.json(plain('✖ Отменил — ничего не сделал.') satisfies Answered)
    }),
  )
  phrases = ['отмени запись Тестовой', 'да, а кто следующий']
  const { user, panel } = await openChat()
  await user.click(await within(panel).findByRole('button', { name: 'Альтрон' }))
  await waitForSlow(() => expect(asked).toEqual(['отмени запись Тестовой', 'да, а кто следующий']))
  expect(pressed).toEqual([])
  await paused()

  // Новый разговор — нажатием на шар: на ту же карточку — «нет»
  asked.length = 0
  phrases = ['отмени запись Тестовой', 'Нет, не надо']
  await user.click(within(stage()).getByRole('button', { name: 'Начать разговор' }))
  await waitForSlow(() => expect(pressed).toEqual([{ data: 'as:c:n' }]))
  await waitForSlow(() => expect(spoken.at(-1)).toBe('Отменил, ничего не сделал.'))
  await paused()
})

test('вариант внутри карточки называют голосом: «второй» или название; варианты «Альтрон» читает вслух', async () => {
  const pressed: unknown[] = []
  server.use(
    http.post('*/api/assist/chat', () => HttpResponse.json({
      ...plain('Кого записать?'),
      rows: [[{ text: '🦷 Асанов Бакыт', data: 'as:p:p:1', role: 'choice' }], [{ text: '🦷 Тестов Бакыт', data: 'as:p:p:2', role: 'choice' }],
        [{ text: '✖ Отмена', data: 'as:p:n', role: 'no' }]],
    } satisfies Answered)),
    http.post('*/api/assist/press', async ({ request }) => {
      pressed.push(await request.json())
      return HttpResponse.json(plain('Выбрал.') satisfies Answered)
    }),
  )
  phrases = ['запиши Бакыта на 15:00', 'второй']
  const { user, panel } = await openChat()
  await user.click(await within(panel).findByRole('button', { name: 'Альтрон' }))
  await waitForSlow(() => expect(pressed).toEqual([{ data: 'as:p:p:2' }]))
  expect(spoken[1]).toBe('Кого записать? Варианты: первый, Асанов Бакыт; второй, Тестов Бакыт. Назовите вариант.')
  await paused()
})

test('кнопку, которая действует сразу («Неявка»), голосом не нажать — у неё нет роли', async () => {
  const asked: string[] = []
  let pressed = 0
  server.use(
    http.post('*/api/assist/chat', async ({ request }) => {
      asked.push((await request.json() as { text: string }).text)
      return HttpResponse.json({ ...plain('10:00 — Тестова А.'), rows: [[{ text: '✅ Состоялся', data: 'ak:d:5' }, { text: '🚫 Неявка', data: 'ak:n:5' }]] } satisfies Answered)
    }),
    http.post('*/api/assist/press', () => { pressed++; return HttpResponse.json(plain('—')) }),
  )
  phrases = ['кто следующий', 'неявка']
  const { user, panel } = await openChat()
  await user.click(await within(panel).findByRole('button', { name: 'Альтрон' }))
  // «неявка» ушла помощнику как новая фраза (он спросит карточкой), а не нажала кнопку
  await waitForSlow(() => expect(asked).toEqual(['кто следующий', 'неявка']))
  expect(pressed).toBe(0)
  await paused()
  // На экране «Альтрона» таких кнопок нет вовсе: действие без подтверждения — только в переписке
  expect(within(stage()).queryByRole('button', { name: /Неявка|Состоялся/ })).not.toBeInTheDocument()
  expect(within(panel).getAllByRole('button', { name: '🚫 Неявка' }).length).toBeGreaterThan(0)
})

test('вопрос о приложении — помощнику по базе знаний: ответ тоже вслух; помощник выключен — людям голосом не пишем', async () => {
  const thread: Schemas['SupportTicketsThread'] = {
    ticket: { id: 9, clinicId: 1, kind: 'QUESTION', status: 'ANSWERED', viaBot: true, escalated: false },
    messages: [
      { id: 1, fromPlatform: false, fromBot: false, author: 'Айгерим', text: 'как принять доплату', createdAt: '2026-11-02T05:00:00Z', hasImage: false },
      { id: 2, fromPlatform: true, fromBot: true, author: 'Помощник Tish', text: 'Карточка приёма → «Принять доплату».', createdAt: '2026-11-02T05:00:05Z', hasImage: false },
    ],
  }
  let support = 0
  server.use(
    http.post('*/api/assist/chat', () => HttpResponse.json({ handled: false, rows: [], keepButtons: false, template: false } satisfies Answered)),
    http.post('*/api/support/chat', () => { support++; return HttpResponse.json(thread) }),
    http.get('*/api/support/tickets/9', () => HttpResponse.json(thread)),
  )
  phrases = ['как принять доплату']
  const { user, panel } = await openChat()
  await user.click(await within(panel).findByRole('button', { name: 'Альтрон' }))
  // Стрелка пути вслух — пауза
  await waitForSlow(() => expect(spoken).toEqual(['Слушаю.', 'Карточка приёма, Принять доплату.']))
  expect(support).toBe(1)
  await paused()
  // Ответ помощника по базе знаний — тоже на экране; пометки «без ИИ» у него нет
  expect(within(stage()).getByText('Карточка приёма → «Принять доплату».')).toBeInTheDocument()
  expect(within(stage()).queryByText(/без ИИ/)).not.toBeInTheDocument()
})

test('помощник по базе знаний выключен — нерасслышанная фраза не становится обращением в техподдержку', async () => {
  let support = 0
  server.use(
    http.get('*/api/support/chat', () => HttpResponse.json({ ...SUPPORT, ai: false })),
    http.post('*/api/assist/chat', () => HttpResponse.json({ handled: false, rows: [], keepButtons: false, template: false } satisfies Answered)),
    http.post('*/api/support/chat', () => { support++; return HttpResponse.json({}) }),
  )
  phrases = ['эээ ну это самое']
  const { user, panel } = await openChat()
  await user.click(await within(panel).findByRole('button', { name: 'Альтрон' }))
  await waitForSlow(() => expect(spoken.at(-1)).toMatch(/Напишите его текстом/))
  expect(support).toBe(0)
  await paused()
})

test('озвучка сервера: текст ответа — на /api/assist/speak, звук играет; сервер отказал — голос устройства', async () => {
  vi.stubGlobal('AudioContext', FakeAudioContext)
  const sent: string[] = []
  let refuse = false
  server.use(
    voice({ speech: true, speechMaxChars: 80 }),
    http.post('*/api/assist/chat', () => HttpResponse.json(plain('🦷 Сегодня у вас 3 приёма. Первый — в 09:00, лечение кариеса. Потом окно до 12:00. Вечером — два приёма подряд.') satisfies Answered)),
    http.post('*/api/assist/speak', async ({ request }) => {
      sent.push((await request.json() as { text: string }).text)
      if (refuse) {
        return HttpResponse.json({ status: 409, detail: 'Озвучка сейчас недоступна', code: 'ai-unavailable' },
          { status: 409, headers: { 'Content-Type': 'application/problem+json' } })
      }
      return HttpResponse.arrayBuffer(new Uint8Array([73, 68, 51, 4]).buffer, { headers: { 'Content-Type': 'audio/mpeg' } })
    }),
  )
  phrases = ['что у меня сегодня']
  const { user, panel } = await openChat()
  await user.click(await within(panel).findByRole('button', { name: 'Альтрон' }))
  // Длинный ответ звучит порцией — целыми фразами в пределах лимита сервера — с вопросом, читать ли дальше
  await waitForSlow(() => expect(answers(sent)).toEqual(['Слушаю.', 'Сегодня у вас 3 приёма.', 'Первый, в 9:00, лечение кариеса.', 'Читать дальше?']))
  expect(answers(sent).join(' ').length - 'Слушаю. '.length).toBeLessThanOrEqual(80)
  await waitForSlow(() => expect(played).toBe(4))
  expect(spoken).toEqual([])
  await paused()

  // Сервер отказал (потолок на сутки) — эта же реплика звучит голосом устройства
  refuse = true
  sent.length = 0
  phrases = ['что у меня сегодня']
  await user.click(within(stage()).getByRole('button', { name: 'Начать разговор' }))
  // «Слушаю.» звучит из памяти (её звук остался с прошлого разговора); ответ сервер не отдал и на повторную просьбу
  await waitForSlow(() => expect(spoken).toEqual(['Сегодня у вас 3 приёма. Первый, в 9:00, лечение кариеса. Читать дальше?']))
  expect(played).toBe(5)
  // Одна заминка голос на весь разговор не меняет: ответ снова просили у сервера — дважды (быстрый отказ повторяем)
  expect(answers(sent).filter((t) => t !== 'Слушаю.')).toEqual(['Сегодня у вас 3 приёма.', 'Сегодня у вас 3 приёма.'])
  await paused()
})

test('озвучка сервера по кускам: первая фраза ответа уходит на сервер сразу, остальное — следующим запросом; звучит весь ответ', async () => {
  vi.stubGlobal('AudioContext', FakeAudioContext)
  const sent: string[] = []
  server.use(
    voice({ speech: true }),
    http.post('*/api/assist/chat', () => HttpResponse.json(
      plain('🦷 Сегодня у вас три приёма, первый начинается в 09:00.\nПотом окно до 12:00.\nВечером — два приёма подряд.') satisfies Answered)),
    http.post('*/api/assist/speak', async ({ request }) => {
      sent.push((await request.json() as { text: string }).text)
      return HttpResponse.arrayBuffer(new Uint8Array([73, 68, 51, 4]).buffer, { headers: { 'Content-Type': 'audio/mpeg' } })
    }),
  )
  phrases = ['что у меня сегодня']
  const { user, panel } = await openChat()
  await user.click(await within(panel).findByRole('button', { name: 'Альтрон' }))
  // Звук начинается, не дожидаясь, пока сервер озвучит весь ответ: первый запрос — короткое начало (подробно — speaker.test.ts)
  await waitForSlow(() => expect(answers(sent)).toEqual([
    'Слушаю.', 'Сегодня у вас три приёма,', 'первый начинается в 9:00. Потом окно до 12:00.', 'Вечером, два приёма подряд.',
  ]))
  await waitForSlow(() => expect(played).toBe(4))
  // Голос устройства не понадобился; ответ отзвучал — разговор идёт дальше как обычно
  expect(spoken).toEqual([])
  await paused()
})

test('нет доступа к микрофону — подсказка; ничего не сказали с самого начала — «не услышал»; закрыли экран — подсказка в чате', async () => {
  micError = 'not-allowed'
  const { user, panel } = await openChat()
  await user.click(await within(panel).findByRole('button', { name: 'Альтрон' }))
  expect(await within(stage()).findByText(NOTE_DENIED)).toBeInTheDocument()
  // Пока открыт экран, подсказка одна — на нём, а не ещё и в переписке под ним
  expect(screen.getAllByText(NOTE_DENIED)).toHaveLength(1)
  await paused()

  micError = null
  await user.click(within(stage()).getByRole('button', { name: 'Начать разговор' }))
  expect(await within(stage()).findByText(NOTE_SILENT)).toBeInTheDocument()
  expect(screen.queryByText(NOTE_DENIED)).not.toBeInTheDocument()
  // Позвали и молчат — как человек, сначала переспросил; промолчали снова — закончил
  expect(spoken).toEqual(['Слушаю.', 'Слушаю.', NOT_HEARD])
  await paused()
  // ✕ — экран закрыт, причина осталась перед глазами в переписке
  await user.click(within(stage()).getByRole('button', { name: 'Закрыть' }))
  await closed(panel)
  expect(within(panel).getByText(NOTE_SILENT)).toBeInTheDocument()
})

test('экран «Альтрона»: «Да» можно нажать, пока он слушает, — запись после нажатия, слушать он перестаёт', async () => {
  const pressed: unknown[] = []
  server.use(
    http.post('*/api/assist/chat', () => HttpResponse.json({
      ...plain('📅 Записать?\nТестов Б. · завтра 15:00'),
      rows: [[{ text: '✅ Да', data: 'as:tok:y', role: 'yes' }, { text: '✖ Отмена', data: 'as:tok:n', role: 'no' }]],
    } satisfies Answered)),
    http.post('*/api/assist/press', async ({ request }) => {
      pressed.push(await request.json())
      return HttpResponse.json(plain('✅ Записал: Тестов Б., завтра 15:00') satisfies Answered)
    }),
  )
  // Микрофон слушает, пока его не остановят: «Альтрон» прочитал карточку и ждёт ответа
  holdMic = true
  phrases = ['запиши Бакыта на завтра на 15:00']
  const { user, panel } = await openChat()
  await user.click(await within(panel).findByRole('button', { name: 'Альтрон' }))
  const yes = await within(stage()).findByRole('button', { name: 'Да' })
  expect(within(stage()).getByRole('button', { name: 'Нет' })).toBeInTheDocument()
  await waitForSlow(() => expect(within(stage()).getByRole('button', { name: 'Я договорил — ответить' })).toBeInTheDocument())
  expect(pressed).toEqual([])
  await user.click(yes)
  await waitForSlow(() => expect(pressed).toEqual([{ data: 'as:tok:y' }]))
  // Ответ на нажатие — на экране и вслух; вопросом показана нажатая кнопка
  expect(await within(stage()).findByText(/Записал: Тестов Б/)).toBeInTheDocument()
  expect(within(stage()).getByText('«Да»')).toBeInTheDocument()
  await waitForSlow(() => expect(spoken.at(-1)).toBe('Записал: Тестов Б., завтра 15:00.'))
  // Карточка подтверждена — кнопок «Да / Нет» больше нет ни на экране, ни в переписке
  expect(within(stage()).queryByRole('button', { name: 'Да' })).not.toBeInTheDocument()
  expect(within(panel).queryByRole('button', { name: '✅ Да' })).not.toBeInTheDocument()
  // «Закончить» — микрофон отпущен, экран закрыт
  await user.click(within(stage()).getByRole('button', { name: 'Закончить' }))
  await closed(panel)
})

test('экран «Альтрона»: день клиники вокруг шара; подсказка «Спросите» — ответ программы вслух и с пометкой «без ИИ»', async () => {
  const quick: unknown[] = []
  let chat = 0
  server.use(
    http.get('*/api/assist/day', () => HttpResponse.json({
      own: true, total: 4, done: 1, left: 3, unconfirmedTomorrow: 2, unconfirmedLink: 'screen=booked&day=tomorrow&unconfirmed=1', tasks: 3, tomorrow: 5,
      next: { startAt: '2026-11-02T08:30:00Z', patient: 'Т. А.', link: 'appointment=5' },
      upcoming: [{ startAt: '2026-11-02T08:30:00Z', patient: 'Т. А.', link: 'appointment=5' }, { startAt: '2026-11-02T09:00:00Z', patient: 'Т. Б.', link: 'appointment=6' }],
      todo: [{ title: 'Позвонить в лабораторию', dueAt: '2026-11-02T04:00:00Z', overdue: true, link: 'screen=tasks&task=9' }],
    } satisfies Schemas['DayCardDay'])),
    http.get('*/api/assist/quick', () => HttpResponse.json([{ id: 'NEXT', label: 'Кто следующий' }, { id: 'TODAY', label: 'Расписание на сегодня' }] satisfies Schemas['AssistChatQuickChip'][])),
    http.post('*/api/assist/quick', async ({ request }) => {
      quick.push(await request.json())
      return HttpResponse.json({ ...plain('Следующий — Т. А. в 14:30.'), template: true } satisfies Answered)
    }),
    http.post('*/api/assist/chat', () => { chat++; return HttpResponse.json(plain('—') satisfies Answered) }),
  )
  const { user, panel } = await openChat()
  await user.click(await within(panel).findByRole('button', { name: 'Альтрон' }))
  // День — по данным сервера: приёмы (пациент — инициалы), завтра, дела; выручки у этой роли нет — панели кассы нет
  const today = await within(stage()).findByRole('region', { name: 'Сегодня' })
  expect(within(today).getByText('4')).toBeInTheDocument()
  expect(within(today).getByText('пришли 1 · ещё ждём 3')).toBeInTheDocument()
  expect(within(today).getByRole('button', { name: /14:30\s*Т\. А\./ })).toBeInTheDocument()
  expect(within(today).getByText('Завтра — 5 приёмов')).toBeInTheDocument()
  const tasks = within(stage()).getByRole('region', { name: 'Дела на сегодня · 3' })
  expect(within(tasks).getByRole('button', { name: /Позвонить в лабораторию\s*срок прошёл/ })).toBeInTheDocument()
  expect(within(tasks).getByRole('button', { name: 'Ещё 2 — все задачи' })).toBeInTheDocument()
  expect(within(stage()).queryByRole('region', { name: /выручка/i })).not.toBeInTheDocument()
  expect(within(stage()).getByRole('button', { name: 'Не подтвердили завтра: 2' })).toBeInTheDocument()
  // Замолчали — пауза; подсказку можно нажать и на паузе: разговор начнётся сразу с ответа, без «Слушаю»
  await paused()
  spoken = []
  await user.click(within(stage()).getByRole('button', { name: 'Кто следующий' }))
  await waitForSlow(() => expect(quick).toEqual([{ id: 'NEXT' }]))
  await waitForSlow(() => expect(spoken).toEqual(['Следующий, Т. А. в 14:30.']))
  expect(within(stage()).getByText('«Кто следующий»')).toBeInTheDocument()
  expect(within(stage()).getByText('По данным клиники — без ИИ')).toBeInTheDocument()
  // Готовый вопрос считает программа: помощнику с ИИ он не уходит; в переписке — вопрос и ответ
  expect(chat).toBe(0)
  expect(within(panel).getByText('Кто следующий')).toBeInTheDocument()
  expect(within(panel).getByText('Следующий — Т. А. в 14:30.')).toBeInTheDocument()
  await paused()
})

test('устройство не умеет слушать (нет распознавания ни на сервере, ни в браузере) — «Альтрона» в чате нет', async () => {
  vi.unstubAllGlobals()
  const { panel } = await openChat()
  await within(panel).findByText('Осталось сегодня: 28')
  expect(within(panel).queryByRole('button', { name: 'Альтрон' })).not.toBeInTheDocument()
})

// ———————————————————————— разговор как с человеком ————————————————————————

const LONG_DAY = '📋 Завтра — Терапевтова Айжан\n09:00 · Лечение кариеса · П. А. ✅\n09:30 · Консультация · П. А. ❔\n10:00 · Профчистка · Т. Б. ✅\n'
  + '10:30 · Лечение пульпита · Т. Г. ❔\n11:00 · Консультация · О. Д. ✅\n11:30 · Удаление зуба · О. Ж. ✅\n12:00 · Консультация · П. Э. ❔\n'
  + '14:00 · Профчистка · П. Ч. ✅\n\n✅ подтвердил · ❔ не подтвердил · ✔️ состоялся · ⏳ не отмечено'

test('длинный ответ звучит порцией с «Читать дальше?»; «да» — следующая порция без нового вопроса; «повтори» — то же ещё раз', async () => {
  const asked: unknown[] = []
  server.use(http.post('*/api/assist/chat', async ({ request }) => {
    asked.push(await request.json())
    return HttpResponse.json(plain(LONG_DAY) satisfies Answered)
  }))
  phrases = ['что у меня завтра', 'Да', 'повтори, пожалуйста', 'дальше']
  const { user, panel } = await openChat()
  await user.click(await within(panel).findByRole('button', { name: 'Альтрон' }))
  const first = 'Завтра, Терапевтова Айжан. 9:00, Лечение кариеса, П. А., подтвердил. 9:30, Консультация, П. А., не подтвердил. '
    + '10:00, Профчистка, Т. Б., подтвердил. И ещё 5. Читать дальше?'
  const second = '10:30, Лечение пульпита, Т. Г., не подтвердил. 11:00, Консультация, О. Д., подтвердил. 11:30, Удаление зуба, О. Ж., подтвердил. '
    + '12:00, Консультация, П. Э., не подтвердил. 14:00, Профчистка, П. Ч., подтвердил.'
  // Голос устройства читает длинную реплику частями — склеиваем обратно
  await waitForSlow(() => expect(spoken.join(' ').startsWith(['Слушаю.', first, second, second].join(' '))).toBe(true))
  // Читать было больше нечего: на «дальше» после последней порции спросили помощника — это уже новый вопрос
  await waitForSlow(() => expect(asked).toEqual([{ text: 'что у меня завтра', fresh: true }, { text: 'дальше' }]))
  // На экране ответ всё это время целиком
  expect(within(stage()).getAllByText(/14:00 · Профчистка/).length).toBeGreaterThan(0)
})

test('«Читать дальше?» — «нет»: «Хорошо», и разговор продолжается новым вопросом', async () => {
  const asked: string[] = []
  server.use(http.post('*/api/assist/chat', async ({ request }) => {
    const text = (await request.json() as { text: string }).text
    asked.push(text)
    return HttpResponse.json(plain(text === 'что у меня завтра' ? LONG_DAY : 'Сегодня больше никого не ждём 🙌') satisfies Answered)
  }))
  phrases = ['что у меня завтра', 'нет', 'кто следующий']
  const { user, panel } = await openChat()
  await user.click(await within(panel).findByRole('button', { name: 'Альтрон' }))
  await waitForSlow(() => expect(spoken.at(-1)).toBe('Сегодня больше никого не ждём.'))
  expect(spoken).toContain('Хорошо.')
  expect(asked).toEqual(['что у меня завтра', 'кто следующий'])
})

test('«подожди» — «Хорошо, жду»: молчание после этого разговор не заканчивает; «громче» — исполняет сам, без сервера', async () => {
  const asked: string[] = []
  server.use(http.post('*/api/assist/chat', async ({ request }) => {
    asked.push((await request.json() as { text: string }).text)
    return HttpResponse.json(plain('Сегодня больше никого не ждём 🙌') satisfies Answered)
  }))
  // Пустая фраза — человек молчит: микрофон выключился сам, ничего не услышав
  phrases = ['Подожди секунду', '', '', 'кто следующий', 'Потише!', 'громче', 'Громче']
  const { user, panel } = await openChat()
  await user.click(await within(panel).findByRole('button', { name: 'Альтрон' }))
  await waitForSlow(() => expect(spoken).toEqual(['Слушаю.', COMMAND_REPLY.wait, 'Сегодня больше никого не ждём.', COMMAND_REPLY.quieter,
    COMMAND_REPLY.louder,
    // Громче своего обычного голос устройства не умеет — так и говорит
    'Громче не могу, прибавьте звук на устройстве.']))
  expect(asked).toEqual(['кто следующий'])
  await paused()
})

test('ответ готовится дольше секунды — «Секунду», и только потом ответ', async () => {
  server.use(http.post('*/api/assist/chat', async () => {
    await new Promise((resolve) => setTimeout(resolve, FILLER_AFTER_MS + 300))
    return HttpResponse.json(plain('Сегодня приёмов нет.') satisfies Answered)
  }))
  phrases = ['что у меня сегодня']
  const { user, panel } = await openChat()
  await user.click(await within(panel).findByRole('button', { name: 'Альтрон' }))
  await waitForSlow(() => expect(spoken).toEqual(['Слушаю.', 'Секунду.', 'Сегодня приёмов нет.']))
})

test('речь не распозналась — переспрашивает, а не заканчивает разговор; второй сбой подряд — подсказка', async () => {
  server.use(http.post('*/api/assist/chat', () => HttpResponse.json(plain('Сегодня приёмов нет.') satisfies Answered)))
  micError = 'network'
  const { user, panel } = await openChat()
  await user.click(await within(panel).findByRole('button', { name: 'Альтрон' }))
  expect(await within(stage()).findByText(NOTE_FAILED)).toBeInTheDocument()
  expect(spoken).toEqual(['Слушаю.', NOT_CLEAR])
  await paused()
})

// ———————————————————————— перебить голосом (компьютер) ————————————————————————

/** Сеансы распознавания, которые слушают поверх ответа (voice/ears.ts): что «слышит» микрофон, решает тест. */
let overhears: EarsSpeech[] = []

/** Распознавание браузера на компьютере: умеет слушать дорожку микрофона — значит, и поверх ответа. */
class EarsSpeech extends FakeSpeech {
  maxAlternatives = 1
  open = false
  get processLocally() { return false }
  start() {
    // Обычная реплика — как раньше: по фразе на включение
    if (!this.continuous) {
      super.start()
      return
    }
    this.open = true
    overhears.push(this)
  }
  abort() {
    if (!this.open) return
    this.open = false
    this.onend?.()
  }
  hear(text: string, final = false) {
    this.onresult?.({ resultIndex: 0, results: [{ isFinal: final, 0: { transcript: text } }] })
  }
}

/** Звук сервера, который длится, пока тест не скажет «отзвучал»: приветствие и короткие реплики кончаются сами. */
let sounding: { said: string; end: () => void } | null = null
let cut = 0

class HeldAudioContext extends FakeAudioContext {
  decodeAudioData(data: ArrayBuffer) { return Promise.resolve({ length: data.byteLength, said: new TextDecoder().decode(data) }) }
  createBufferSource() {
    const node = {
      buffer: null as { said: string } | null,
      playbackRate: { value: 1 },
      onended: null as (() => void) | null,
      connect() {},
      start() {
        const said = node.buffer?.said ?? ''
        if (said.length < 20) {
          window.setTimeout(() => node.onended?.(), 0)
          return
        }
        sounding = { said, end: () => { sounding = null; node.onended?.() } }
      },
      stop() {
        if (sounding) cut++
        sounding = null
      },
    }
    return node
  }
}

function desktopChrome() {
  overhears = []
  sounding = null
  cut = 0
  resetEars()
  vi.stubGlobal('webkitSpeechRecognition', EarsSpeech)
  vi.stubGlobal('AudioContext', HeldAudioContext)
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36')
  const track = { stop() {} }
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: () => Promise.resolve({ getAudioTracks: () => [track], getTracks: () => [track] }) },
  })
  server.use(
    voice({ speech: true }),
    // «Звук» — сам текст куска: по нему видно, что звучит
    http.post('*/api/assist/speak', async ({ request }) => HttpResponse.arrayBuffer(
      new TextEncoder().encode((await request.json() as { text: string }).text).buffer as ArrayBuffer, { headers: { 'Content-Type': 'audio/mpeg' } })),
  )
}
afterEach(() => {
  vi.restoreAllMocks()
  Reflect.deleteProperty(navigator, 'mediaDevices')
})

test('ответ можно перебить голосом: «стоп, а кто должен?» — ответ обрывается, сказанное становится вопросом', async () => {
  desktopChrome()
  const asked: string[] = []
  server.use(http.post('*/api/assist/chat', async ({ request }) => {
    const text = (await request.json() as { text: string }).text
    asked.push(text)
    return HttpResponse.json(plain(text === 'что у меня завтра' ? LONG_DAY : 'Должников нет.') satisfies Answered)
  }))
  phrases = ['что у меня завтра']
  const { user, panel } = await openChat()
  await user.click(await within(panel).findByRole('button', { name: 'Альтрон' }))
  // Ответ звучит, микрофон слушает поверх него; экран подсказывает, что можно перебить
  await waitForSlow(() => expect(sounding?.said).toMatch(/^Завтра, Терапевтова Айжан/))
  await waitForSlow(() => expect(overhears).toHaveLength(1))
  expect(within(stage()).getByText('Чтобы остановить, скажите «стоп» или «хорошо» — или сразу новый вопрос')).toBeInTheDocument()
  expect(within(stage()).getByRole('button', { name: 'Остановить ответ' })).toBeInTheDocument()
  // Микрофон слышит и сам ответ — это не человек
  overhears[0]!.hear('завтра терапевтова айжан')
  expect(cut).toBe(0)
  // Человек перебил
  overhears[0]!.hear('завтра терапевтова айжан стоп а кто')
  await waitForSlow(() => expect(cut).toBe(1))
  await waitForSlow(() => expect(within(stage()).getByRole('button', { name: 'Я договорил — ответить' })).toBeInTheDocument())
  expect(within(stage()).getByText('«стоп а кто»')).toBeInTheDocument()
  overhears[0]!.hear('завтра терапевтова айжан стоп а кто должен клинике', true)
  // Слово, которым перебили, в вопрос не попало; непрочитанный остаток ответа забыт
  await waitForSlow(() => expect(asked).toEqual(['что у меня завтра', 'а кто должен клинике']))
  await waitForSlow(() => expect(within(stage()).getByText('Должников нет.')).toBeInTheDocument())
})

/** Спросили про завтра — звучит длинный ответ, микрофон слушает поверх него. */
async function askAboutTomorrow() {
  const asked: string[] = []
  const voiced: string[] = []
  server.use(
    http.post('*/api/assist/chat', async ({ request }) => {
      const text = (await request.json() as { text: string }).text
      asked.push(text)
      return HttpResponse.json(plain(text === 'что у меня завтра' ? LONG_DAY : 'Должников нет.') satisfies Answered)
    }),
    http.post('*/api/assist/speak', async ({ request }) => {
      const text = (await request.json() as { text: string }).text
      voiced.push(text)
      return HttpResponse.arrayBuffer(new TextEncoder().encode(text).buffer as ArrayBuffer, { headers: { 'Content-Type': 'audio/mpeg' } })
    }),
  )
  phrases = ['что у меня завтра']
  const { user, panel } = await openChat()
  await user.click(await within(panel).findByRole('button', { name: 'Альтрон' }))
  await waitForSlow(() => expect(sounding?.said).toMatch(/^Завтра, Терапевтова Айжан/))
  return { user, panel, asked, voiced }
}

// Владелец, 2027-01-02: «сделай так, чтобы Альтрона можно было остановить, чтобы он дальше не читал: хорошо, стоп, дальше»
test('«хорошо» поверх ответа — «Альтрон» замолкает и слушает дальше: ничего не спрашивает и не прощается', async () => {
  desktopChrome()
  const { asked } = await askAboutTomorrow()
  await waitForSlow(() => expect(overhears).toHaveLength(1))
  // Слушать дальше будет уже обычным порядком — следующий вопрос задают в тишине
  phrases = ['кто должен клинике']
  overhears[0]!.hear('завтра терапевтова айжан хорошо')
  await waitForSlow(() => expect(cut).toBe(1))
  await waitForSlow(() => expect(within(stage()).getByRole('button', { name: 'Я договорил — ответить' })).toBeInTheDocument())
  overhears[0]!.hear('завтра терапевтова айжан хорошо', true)
  await waitForSlow(() => expect(asked).toEqual(['что у меня завтра', 'кто должен клинике']))
  await waitForSlow(() => expect(within(stage()).getByText('Должников нет.')).toBeInTheDocument())
})

test('«спасибо» поверх ответа — замолкает, отвечает «Пожалуйста» и заканчивает разговор', async () => {
  desktopChrome()
  const { panel, asked, voiced } = await askAboutTomorrow()
  await waitForSlow(() => expect(overhears).toHaveLength(1))
  overhears[0]!.hear('завтра терапевтова айжан спасибо', true)
  await waitForSlow(() => expect(cut).toBe(1))
  // Попрощались — экран разговора закрыт, как после «стоп»
  await closed(panel)
  expect(voiced).toContain('Пожалуйста.')
  expect(asked).toEqual(['что у меня завтра'])
})

test('«дальше» посреди порции — сразу следующая порция, без нового вопроса помощнику', async () => {
  desktopChrome()
  const { asked } = await askAboutTomorrow()
  await waitForSlow(() => expect(overhears).toHaveLength(1))
  // До своего «Читать дальше?» он ещё не дошёл — «дальше» сказал человек
  overhears[0]!.hear('завтра терапевтова айжан дальше', true)
  await waitForSlow(() => expect(cut).toBe(1))
  await waitForSlow(() => expect(sounding?.said).toMatch(/^10:30, Лечение пульпита/))
  expect(asked).toEqual(['что у меня завтра'])
})

test('нажатие на шар, пока «Альтрон» говорит, — замолкает и слушает', async () => {
  desktopChrome()
  const { user, asked } = await askAboutTomorrow()
  phrases = ['кто должен клинике']
  await user.click(within(stage()).getByRole('button', { name: 'Остановить ответ' }))
  await waitForSlow(() => expect(cut).toBe(1))
  await waitForSlow(() => expect(asked).toEqual(['что у меня завтра', 'кто должен клинике']))
})

/** Телефон, на котором включили «Звать голосом»: новый вопрос поверх ответа не расслышать, но слово остановки — можно. */
class PhoneAudioContext extends HeldAudioContext {
  sampleRate = 48_000
  close() { return Promise.resolve() }
  createMediaStreamSource() { return { connect() {}, disconnect() {} } }
  createScriptProcessor() { return { connect() {}, disconnect() {}, onaudioprocess: null } }
}

function phoneWithWake() {
  desktopChrome()
  deviceEars.made.length = 0
  resetStopEars()
  vi.stubGlobal('AudioContext', PhoneAudioContext)
  vi.stubGlobal('Worker', class {})
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1')
  setWakeEnabled(true)
}
afterEach(() => setWakeEnabled(false))

test('телефон с «Звать голосом»: слово остановки ловит само устройство — «Альтрон» замолкает и слушает', async () => {
  phoneWithWake()
  const { asked } = await askAboutTomorrow()
  await waitForSlow(() => expect(deviceEars.made).toHaveLength(1))
  expect(within(stage()).getByText('Чтобы остановить, скажите «хорошо» или «понятно» — или нажмите на шар')).toBeInTheDocument()
  // Обычные «уши» на телефоне не включаются
  expect(overhears).toHaveLength(0)
  // Остаток его собственного голоса — не человек
  deviceEars.made[0]!.partial('завтра терапевтова айжан')
  expect(cut).toBe(0)
  phrases = ['кто должен клинике']
  deviceEars.made[0]!.partial('завтра терапевтова айжан понятно')
  await waitForSlow(() => expect(cut).toBe(1))
  expect(deviceEars.made[0]!.removed).toBe(true)
  await waitForSlow(() => expect(asked).toEqual(['что у меня завтра', 'кто должен клинике']))
})

test('телефон без «Звать голосом»: остановить — нажатием на шар, микрофон поверх ответа не открываем', async () => {
  phoneWithWake()
  setWakeEnabled(false)
  await askAboutTomorrow()
  expect(within(stage()).getByText('Чтобы остановить, нажмите на шар')).toBeInTheDocument()
  expect(deviceEars.made).toHaveLength(0)
  expect(overhears).toHaveLength(0)
})

test('согласие, сказанное поверх ответа, запись не подтверждает: «Альтрон» переспросит и выслушает в тишине', async () => {
  desktopChrome()
  const pressed: unknown[] = []
  server.use(
    http.post('*/api/assist/chat', () => HttpResponse.json({
      ...plain('📅 Записать?\nТестов Б. · завтра 15:00 · Консультация · Терапевтова Айжан'),
      rows: [[{ text: '✅ Да', data: 'as:tok:y', role: 'yes' }, { text: '✖ Отмена', data: 'as:tok:n', role: 'no' }]],
    } satisfies Answered)),
    http.post('*/api/assist/press', async ({ request }) => {
      pressed.push(await request.json())
      return HttpResponse.json(plain('✅ Записал: Тестов Б., завтра 15:00') satisfies Answered)
    }),
  )
  phrases = ['запиши Бакыта на завтра на 15:00']
  const { user, panel } = await openChat()
  await user.click(await within(panel).findByRole('button', { name: 'Альтрон' }))
  await waitForSlow(() => expect(sounding?.said).toMatch(/^Записать/))
  await waitForSlow(() => expect(overhears).toHaveLength(1))
  // Одно «да» поверх карточки — не повод даже замолчать
  overhears[0]!.hear('записать тестов да')
  expect(cut).toBe(0)
  // «Стоп, да» — замолчал, но согласие не принял
  overhears[0]!.hear('записать тестов да стоп да', true)
  await waitForSlow(() => expect(cut).toBe(1))
  // Переспросил коротко — эту реплику слушает уже обычным порядком
  phrases = ['да']
  await waitForSlow(() => expect(pressed).toEqual([{ data: 'as:tok:y' }]), { timeout: 8000 })
  expect(await within(stage()).findByText(/Записал: Тестов Б/)).toBeInTheDocument()
  expect(CONFIRM_SHORT).toBe('Подтвердить?')
})

test('не перебили — ответ отзвучал, микрофон поверх ответа отпущен, дальше слушает как обычно', async () => {
  desktopChrome()
  const asked: string[] = []
  server.use(http.post('*/api/assist/chat', async ({ request }) => {
    const text = (await request.json() as { text: string }).text
    asked.push(text)
    return HttpResponse.json(plain(text === 'что у меня завтра' ? LONG_DAY : 'Должников нет.') satisfies Answered)
  }))
  phrases = ['что у меня завтра']
  const { user, panel } = await openChat()
  await user.click(await within(panel).findByRole('button', { name: 'Альтрон' }))
  await waitForSlow(() => expect(overhears).toHaveLength(1))
  // Ответ звучит кусок за куском — до конца
  phrases = ['кто должен']
  for (let i = 0; i < 6 && asked.length < 2; i++) {
    await waitForSlow(() => expect(sounding !== null || asked.length >= 2).toBe(true))
    sounding?.end()
    await new Promise((resolve) => setTimeout(resolve, 30))
  }
  await waitForSlow(() => expect(asked).toEqual(['что у меня завтра', 'кто должен']))
  expect(overhears[0]!.open).toBe(false)
  expect(cut).toBe(0)
})
