import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, openItem, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { resetAppSpeaker } from './speaker'
import { CONFIRM_QUESTION, NOTE_DENIED, NOTE_SILENT } from './useTalk'

type Answered = Schemas['AssistChatAnswered']
type Voice = Schemas['AssistControllerVoice']

const SUPPORT: Schemas['SupportBotInfo'] = { ai: true, dailyLimit: 30, usedToday: 2, maxLength: 1000 }
const plain = (text: string): Answered => ({ handled: true, text, rows: [], keepButtons: false, template: false })

/** Что «скажет» человек: по фразе на каждое включение микрофона; фразы кончились — молчит. */
let phrases: string[] = []
/** Чем кончится попытка слушать, если фраз нет: молчание или отказ в микрофоне. */
let micError: string | null = null

/** Поддельное распознавание браузера: включили — «услышало» очередную фразу и выключилось. */
class FakeSpeech {
  lang = ''
  continuous = true
  interimResults = false
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null = null
  onerror: ((e: { error: string }) => void) | null = null
  onend: (() => void) | null = null
  start() {
    window.setTimeout(() => {
      const said = phrases.shift()
      if (said) this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: said } }] })
      else if (micError) this.onerror?.({ error: micError })
      this.onend?.()
    }, 0)
  }
  stop() {}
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
  phrases = []
  micError = null
  spoken = []
  played = 0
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

/** Разговор окончен: сцены нет, поле вопроса вернулось. */
async function ended(panel: HTMLElement) {
  await waitForSlow(() => expect(within(panel).queryByRole('region', { name: 'Альтрон — разговор голосом' })).not.toBeInTheDocument())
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
  // Сцена вместо поля вопроса: кружок, «Закончить»
  expect(await within(panel).findByRole('region', { name: 'Альтрон — разговор голосом' })).toBeInTheDocument()
  expect(within(panel).queryByRole('textbox', { name: 'Ваш вопрос' })).not.toBeInTheDocument()
  // Обращение «Альтрон» — не часть вопроса
  await waitForSlow(() => expect(asked).toEqual([{ text: 'кто не подтвердил завтра?' }]))
  // Вопрос и ответ — в переписке, как набранные; кнопка ответа на месте
  expect(await within(panel).findByText('кто не подтвердил завтра?')).toBeInTheDocument()
  expect(within(panel).getByText(/Завтра не подтвердили: 1/)).toBeInTheDocument()
  expect(within(panel).getByRole('button', { name: 'Открыть приём' })).toBeInTheDocument()
  await waitForSlow(() => expect(spoken).toEqual(['Слушаю.', 'Завтра не подтвердили: 1. 10:00, Тестова А.']))
  // Больше ничего не сказали — микрофон выключен, поле вопроса вернулось; подсказки «не услышал» нет: вопрос уже был
  await ended(panel)
  expect(within(panel).queryByText(NOTE_SILENT)).not.toBeInTheDocument()
  expect(support).toBe(0)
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
    'Хорошо.',
  ]))
  expect(pressed).toEqual([{ data: 'as:tok:y' }])
  // Кнопки под подтверждённой карточкой убраны, как после нажатия
  expect(within(panel).queryByRole('button', { name: '✅ Да' })).not.toBeInTheDocument()
  await ended(panel)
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
  await ended(panel)

  // Новый разговор: на ту же карточку — «нет»
  asked.length = 0
  phrases = ['отмени запись Тестовой', 'Нет, не надо']
  await user.click(within(panel).getByRole('button', { name: 'Альтрон' }))
  await waitForSlow(() => expect(pressed).toEqual([{ data: 'as:c:n' }]))
  await waitForSlow(() => expect(spoken.at(-1)).toBe('Отменил, ничего не сделал.'))
  await ended(panel)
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
  await ended(panel)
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
  await ended(panel)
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
  await waitForSlow(() => expect(spoken).toEqual(['Слушаю.', 'Карточка приёма → Принять доплату.']))
  expect(support).toBe(1)
  await ended(panel)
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
  await ended(panel)
})

test('озвучка сервера: текст ответа — на /api/assist/speak, звук играет; сервер отказал — дальше голос устройства', async () => {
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
  // Длинный ответ сокращён до лимита сервера по целым фразам, остальное — на экране
  await waitForSlow(() => expect(sent).toEqual(['Слушаю.', 'Сегодня у вас 3 приёма. Первый, в 9:00, лечение кариеса. Остальное — на экране.']))
  expect(sent.every((t) => t.length <= 80)).toBe(true)
  await waitForSlow(() => expect(played).toBe(2))
  expect(spoken).toEqual([])
  await ended(panel)

  // Сервер отказал (потолок на сутки) — эта же реплика звучит голосом устройства, и следующие тоже, без новых попыток
  refuse = true
  sent.length = 0
  phrases = ['что у меня сегодня']
  await user.click(within(panel).getByRole('button', { name: 'Альтрон' }))
  await waitForSlow(() => expect(spoken).toEqual(['Слушаю.', 'Сегодня у вас 3 приёма. Первый, в 9:00, лечение кариеса. Остальное — на экране.']))
  expect(sent).toEqual(['Слушаю.'])
  await ended(panel)
})

test('нет доступа к микрофону — подсказка; ничего не сказали с самого начала — «не услышал»; «Закончить» прерывает', async () => {
  micError = 'not-allowed'
  const { user, panel } = await openChat()
  await user.click(await within(panel).findByRole('button', { name: 'Альтрон' }))
  expect(await within(panel).findByText(NOTE_DENIED)).toBeInTheDocument()
  await ended(panel)

  micError = null
  await user.click(within(panel).getByRole('button', { name: 'Альтрон' }))
  expect(await within(panel).findByText(NOTE_SILENT)).toBeInTheDocument()
  expect(within(panel).queryByText(NOTE_DENIED)).not.toBeInTheDocument()
})

test('устройство не умеет слушать (нет распознавания ни на сервере, ни в браузере) — «Альтрона» в чате нет', async () => {
  vi.unstubAllGlobals()
  const { panel } = await openChat()
  await within(panel).findByText('Осталось сегодня: 28')
  expect(within(panel).queryByRole('button', { name: 'Альтрон' })).not.toBeInTheDocument()
})

test('«Помощь → Альтрон — голосом»: с любого экрана — чат открывается и разговор начинается сам', async () => {
  const asked: unknown[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', () => HttpResponse.json([])),
    http.get('*/api/appointments/to-pay', () => HttpResponse.json([])),
    http.post('*/api/assist/chat', async ({ request }) => {
      asked.push(await request.json())
      return HttpResponse.json(plain('Сегодня приёмов нет.') satisfies Answered)
    }),
  )
  phrases = ['что у меня сегодня']
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Помощь' }))
  const menu = screen.getByRole('dialog', { name: 'Помощь' })
  // Пункт — сразу после чата: тот же помощник, только голосом
  expect(within(menu).getAllByRole('button').map((b) => b.querySelector('.menu-title')?.textContent).slice(0, 2))
    .toEqual(['Спросить помощника', 'Альтрон — голосом'])
  await userEvent.click(within(menu).getByRole('button', { name: /^Альтрон — голосом/ }))
  const panel = await screen.findByRole('complementary', { name: 'Помощь' })
  await waitForSlow(() => expect(asked).toEqual([{ text: 'что у меня сегодня' }]))
  await waitForSlow(() => expect(spoken).toEqual(['Слушаю.', 'Сегодня приёмов нет.']))
  await ended(panel)
  // Разговор окончен — чат остался открытым, с перепиской
  expect(within(panel).getByText('Сегодня приёмов нет.')).toBeInTheDocument()
})

test('без микрофона и распознавания пункта «Альтрон» в «Помощи» нет', async () => {
  vi.unstubAllGlobals()
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', () => HttpResponse.json([])),
  )
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Помощь' }))
  const menu = screen.getByRole('dialog', { name: 'Помощь' })
  expect(await within(menu).findByRole('button', { name: /^Спросить помощника/ })).toBeInTheDocument()
  expect(within(menu).queryByRole('button', { name: /Альтрон/ })).not.toBeInTheDocument()
})
