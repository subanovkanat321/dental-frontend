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
/** Микрофон слушает, пока его не остановят (нажатием на экране, «Закончить»), а не выключается сам. */
let holdMic = false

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
  phrases = []
  micError = null
  holdMic = false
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
    'Хорошо.',
  ]))
  expect(pressed).toEqual([{ data: 'as:tok:y' }])
  // Кнопки под подтверждённой карточкой убраны, как после нажатия
  expect(within(panel).queryByRole('button', { name: '✅ Да' })).not.toBeInTheDocument()
  // «Спасибо» — разговор окончен: экран закрылся сам
  await closed(panel)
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
  // Длинный ответ сокращён до лимита сервера по целым фразам, остальное — на экране
  await waitForSlow(() => expect(sent).toEqual(['Слушаю.', 'Сегодня у вас 3 приёма.', 'Первый, в 9:00, лечение кариеса.', 'Остальное — на экране.']))
  expect(sent.join(' ').length - 'Слушаю. '.length).toBeLessThanOrEqual(80)
  await waitForSlow(() => expect(played).toBe(4))
  expect(spoken).toEqual([])
  await paused()

  // Сервер отказал (потолок на сутки) — эта же реплика звучит голосом устройства
  refuse = true
  sent.length = 0
  phrases = ['что у меня сегодня']
  await user.click(within(stage()).getByRole('button', { name: 'Начать разговор' }))
  // «Слушаю.» звучит из памяти (её звук остался с прошлого разговора); ответ сервер не отдал и на повторную просьбу
  await waitForSlow(() => expect(spoken).toEqual(['Сегодня у вас 3 приёма. Первый, в 9:00, лечение кариеса. Остальное — на экране.']))
  expect(played).toBe(5)
  // Одна заминка голос на весь разговор не меняет: ответ снова просили у сервера — дважды (быстрый отказ повторяем)
  expect(sent.filter((t) => t !== 'Слушаю.')).toEqual(['Сегодня у вас 3 приёма.', 'Сегодня у вас 3 приёма.'])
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
  await waitForSlow(() => expect(sent).toEqual([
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
  await waitForSlow(() => expect(asked).toEqual([{ text: 'что у меня сегодня', fresh: true }]))
  await waitForSlow(() => expect(spoken).toEqual(['Слушаю.', 'Сегодня приёмов нет.']))
  await paused()
  // Экран закрыли — чат остался открытым, с перепиской
  await userEvent.keyboard('{Escape}')
  await closed(panel)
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
