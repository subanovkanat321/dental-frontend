import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, openItem, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'

type Thread = Schemas['SupportTicketsThread']

const INFO: Schemas['SupportBotInfo'] = { ai: true, dailyLimit: 30, usedToday: 2, maxLength: 1000 }

/** Вымышленная переписка: вопрос сотрудника и ответ бота (или «передал команде»). */
function thread(answer: string, extra: Partial<Schemas['SupportTicketsTicket']> = {}): Thread {
  return {
    ticket: { id: 9, clinicId: 1, kind: 'QUESTION', status: extra.escalated ? 'OPEN' : 'ANSWERED', viaBot: true, escalated: false, ...extra },
    messages: [
      { id: 1, fromPlatform: false, fromBot: false, author: 'Айгерим', text: 'Как принять доплату?', createdAt: '2026-11-02T05:00:00Z', hasImage: false },
      { id: 2, fromPlatform: true, fromBot: true, author: 'Помощник Tish', text: answer, createdAt: '2026-11-02T05:00:05Z', hasImage: false },
    ],
  }
}

beforeEach(() => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, admin: false })),
    http.get('*/api/support/tickets', () => HttpResponse.json([])),
    http.get('*/api/platform-info', () => HttpResponse.json({})),
  )
})
afterEach(() => {
  window.location.hash = ''
})

async function openChat() {
  const user = userEvent.setup()
  renderApp()
  openItem('help')
  const panel = await screen.findByRole('complementary', { name: 'Помощь' })
  return { user, panel }
}

test('вопрос — ответ бота; предупреждение о данных пациентов и остаток вопросов', async () => {
  let body: unknown = null
  server.use(
    http.get('*/api/support/chat', () => HttpResponse.json(INFO)),
    http.post('*/api/support/chat', async ({ request }) => {
      body = await request.json()
      return HttpResponse.json(thread('Карточка приёма → «Принять доплату».'))
    }),
    http.get('*/api/support/tickets/9', () => HttpResponse.json(thread('Карточка приёма → «Принять доплату».'))),
  )
  const { user, panel } = await openChat()
  expect(within(panel).getByText(/в вопросах о Tish данных пациентов не пишите/)).toBeInTheDocument()
  expect(await within(panel).findByText('Осталось сегодня: 28')).toBeInTheDocument()
  await user.type(within(panel).getByRole('textbox', { name: 'Ваш вопрос' }), 'Как принять доплату?')
  await user.click(within(panel).getByRole('button', { name: 'Спросить' }))
  expect(await within(panel).findByText('Карточка приёма → «Принять доплату».')).toBeInTheDocument()
  expect(within(panel).getByText(/🤖 Помощник Tish/)).toBeInTheDocument()
  expect(body).toEqual({ text: 'Как принять доплату?' })
  expect(within(panel).queryByRole('status')).not.toBeInTheDocument()
  // Дальше — в ту же переписку
  expect(within(panel).getByRole('textbox', { name: 'Дописать' })).toBeInTheDocument()
})

test('бот не уверен — вопрос передан команде Tish', async () => {
  const passed = thread('Передал вопрос команде Tish — ответ придёт сюда и в Telegram.', { escalated: true })
  server.use(
    http.get('*/api/support/chat', () => HttpResponse.json(INFO)),
    http.post('*/api/support/chat', () => HttpResponse.json(passed)),
    http.get('*/api/support/tickets/9', () => HttpResponse.json(passed)),
  )
  const { user, panel } = await openChat()
  await user.type(within(panel).getByRole('textbox', { name: 'Ваш вопрос' }), 'Пропала оплата')
  await user.click(within(panel).getByRole('button', { name: 'Спросить' }))
  expect(await within(panel).findByRole('status')).toHaveTextContent('Вопрос передан команде Tish')
})

test('без ключа ИИ — честно пишем, что вопрос сразу уйдёт команде', async () => {
  server.use(http.get('*/api/support/chat', () => HttpResponse.json({ ...INFO, ai: false })))
  const { panel } = await openChat()
  expect(await within(panel).findByRole('note')).toHaveTextContent('Помощник сейчас не отвечает сам')
  expect(within(panel).queryByText(/Осталось сегодня/)).not.toBeInTheDocument()
})

test('ошибка сервера (лимит) — текст ошибки под формой', async () => {
  server.use(
    http.get('*/api/support/chat', () => HttpResponse.json(INFO)),
    http.post('*/api/support/chat', () => HttpResponse.json(
      { status: 409, detail: 'Сегодня вы уже задали 30 вопросов помощнику — продолжим завтра.', code: 'too-many' },
      { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
    )),
  )
  const { user, panel } = await openChat()
  await user.type(within(panel).getByRole('textbox', { name: 'Ваш вопрос' }), 'Ещё вопрос')
  await user.click(within(panel).getByRole('button', { name: 'Спросить' }))
  expect(await within(panel).findByRole('alert')).toHaveTextContent('Сегодня вы уже задали 30 вопросов')
})

test('«Написать в Tish»: без дубля «Спросить помощника» — подсказка про Tish AI; строка обращения «Помощник: текст» нажимается целиком и открывает чат', async () => {
  server.use(
    http.get('*/api/support/chat', () => HttpResponse.json(INFO)),
    http.get('*/api/clinic', () => HttpResponse.json({})),
    http.get('*/api/support/tickets', () => HttpResponse.json([
      { id: 9, kind: 'QUESTION', status: 'ANSWERED', viaBot: true, escalated: false, preview: 'Как принять доплату?', clinicId: 0 },
    ] satisfies Schemas['SupportTicketsTicket'][])),
    http.get('*/api/support/tickets/9', () => HttpResponse.json(thread('Карточка приёма → «Принять доплату».'))),
  )
  const user = userEvent.setup()
  renderApp()
  openItem('support')
  // «Мои обращения»: «[Помощник] текст вопроса» — без «› ·» и эмодзи; нажимается вся строка, не только ссылка
  const link = await screen.findByRole('button', { name: /^Помощник\s*Как принять доплату\?$/ })
  // Список, а не таблица (2026-12-18): строка — чип типа и текст, справа статус-чип и дата
  const row = link.closest('li')!
  expect(row).toHaveClass('clickable')
  expect(link.textContent).not.toMatch(/[›·]|💬/u)
  expect(within(link).getByText('Помощник')).toHaveClass('chip')
  expect(within(row).getByText('есть ответ')).toHaveClass('chip')
  await user.click(within(row).getByText('есть ответ'))
  const panel = await screen.findByRole('complementary', { name: 'Помощь' })
  expect(await within(panel).findByText('Карточка приёма → «Принять доплату».')).toBeInTheDocument()
  // Тот же чат, что из меню «Помощь»: окно поверх экрана, а не панель страницы в рабочей области
  expect(within(screen.getByRole('main')).queryByRole('complementary', { name: 'Помощь' })).not.toBeInTheDocument()
  await user.click(within(panel).getByRole('button', { name: 'Закрыть' }))
  // Ассистент — в одном месте (Tish AI), на странице обращений только подсказка, где он
  expect(screen.queryByRole('button', { name: 'Спросить помощника' })).not.toBeInTheDocument()
  expect(screen.getByText(/Нужен ответ сразу — спросите Tish AI/)).toBeInTheDocument()
})

test('«Мои обращения»: фильтр «С ответом / Все»; без ответов фильтра нет', async () => {
  server.use(
    http.get('*/api/support/chat', () => HttpResponse.json(INFO)),
    http.get('*/api/clinic', () => HttpResponse.json({})),
    http.get('*/api/support/tickets', () => HttpResponse.json([
      { id: 1, kind: 'PROBLEM', status: 'OPEN', viaBot: false, escalated: false, preview: 'Не сохраняется анкета', clinicId: 0, author: 'Тестов А.' },
      { id: 2, kind: 'IDEA', status: 'ANSWERED', viaBot: false, escalated: false, preview: 'Печать плана с логотипом', clinicId: 0 },
      { id: 3, kind: 'QUESTION', status: 'CLOSED', viaBot: false, escalated: false, preview: 'Где часы работы', clinicId: 0 },
    ] satisfies Schemas['SupportTicketsTicket'][])),
  )
  const user = userEvent.setup()
  renderApp()
  openItem('support')
  const list = await screen.findByRole('list', { name: 'Мои обращения' })
  const texts = () => within(screen.getByRole('list', { name: 'Мои обращения' })).getAllByRole('listitem').map((li) => li.querySelector('.ticket-preview')?.textContent)
  expect(texts()).toEqual(['Не сохраняется анкета', 'Печать плана с логотипом', 'Где часы работы'])
  // Кто писал — мелко под текстом
  expect(within(list).getByText('Тестов А.')).toHaveClass('ticket-author')
  const filter = screen.getByRole('group', { name: 'Какие обращения показать' })
  expect(within(filter).getByRole('button', { name: 'Все · 3' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(within(filter).getByRole('button', { name: 'С ответом · 1' }))
  expect(texts()).toEqual(['Печать плана с логотипом'])
  expect(within(filter).getByRole('button', { name: 'С ответом · 1' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(within(filter).getByRole('button', { name: 'Все · 3' }))
  expect(texts()).toHaveLength(3)
})

test('«Мои обращения» без ответов — без фильтра', async () => {
  server.use(
    http.get('*/api/support/chat', () => HttpResponse.json(INFO)),
    http.get('*/api/clinic', () => HttpResponse.json({})),
    http.get('*/api/support/tickets', () => HttpResponse.json([
      { id: 1, kind: 'PROBLEM', status: 'OPEN', viaBot: false, escalated: false, preview: 'Не сохраняется анкета', clinicId: 0 },
    ] satisfies Schemas['SupportTicketsTicket'][])),
  )
  renderApp()
  openItem('support')
  await screen.findByRole('list', { name: 'Мои обращения' })
  expect(screen.queryByRole('group', { name: 'Какие обращения показать' })).not.toBeInTheDocument()
})

test('по ссылке «Спросить помощника» (#/help/chat, «Памятка») — сразу чат-окно; страница — без пустой колонки справа', async () => {
  server.use(
    http.get('*/api/support/chat', () => HttpResponse.json(INFO)),
    http.get('*/api/clinic', () => HttpResponse.json({})),
  )
  renderApp()
  openItem('help')
  const chat = await screen.findByRole('complementary', { name: 'Помощь' })
  expect(within(screen.getByRole('main')).queryByRole('complementary', { name: 'Помощь' })).not.toBeInTheDocument()
  expect(within(chat).getByRole('textbox', { name: 'Ваш вопрос' })).toBeInTheDocument()
  expect(document.querySelector('.with-panel')).toBeNull()
})

describe('ассистент: рабочие вопросы — сначала ему, как в боте (2026-12-12)', () => {
  type Answered = Schemas['AssistChatAnswered']

  test('чип «Кто не подтвердил» — ответ ассистента с кнопками; техподдержку не зовём; «Открыть приём» — переход в приложении', async () => {
    const asked: unknown[] = []
    let support = 0
    server.use(
      http.get('*/api/support/chat', () => HttpResponse.json(INFO)),
      http.post('*/api/support/chat', () => { support++; return HttpResponse.json(thread('—')) }),
      http.post('*/api/assist/chat', async ({ request }) => {
        asked.push(await request.json())
        return HttpResponse.json({
          handled: true, keepButtons: false, template: false,
          text: '❓ Завтра не подтвердили: 1\n10:00 — Тестова А.',
          rows: [[{ text: 'Открыть приём', link: 'appointment=5' }]],
        } satisfies Answered)
      }),
    )
    const { user, panel } = await openChat()
    const chips = within(panel).getByRole('group', { name: 'Быстрые вопросы' })
    // Сервер не прислал готовых вопросов (старый бэкенд) — прежние подсказки
    await within(chips).findByRole('button', { name: 'Кто не подтвердил' })
    expect(within(chips).getAllByRole('button').map((b) => b.textContent)).toEqual(['Расписание на сегодня', 'Кто не подтвердил', 'Свободные окна завтра'])
    await user.click(within(chips).getByRole('button', { name: 'Кто не подтвердил' }))
    expect(await within(panel).findByText(/Завтра не подтвердили: 1/)).toBeInTheDocument()
    expect(asked).toEqual([{ text: 'Кто не подтвердил' }])
    expect(support).toBe(0)
    // Свой вопрос — тоже в разговоре; приветствие с чипами ушло
    expect(within(panel).getByText('Кто не подтвердил')).toBeInTheDocument()
    expect(within(panel).queryByRole('group', { name: 'Быстрые вопросы' })).not.toBeInTheDocument()
    await user.click(within(panel).getByRole('button', { name: 'Открыть приём' }))
    await waitForSlow(() => expect(screen.queryByRole('complementary', { name: 'Помощь' })).not.toBeInTheDocument())
  })

  test('готовые вопросы по роли: 5 на виду и «Ещё вопросы ▾»; ответ — программа по шаблону, «⚡ без ИИ», в ИИ не уходит', async () => {
    const quick: unknown[] = []
    let chat = 0
    let support = 0
    const CHIPS: Schemas['AssistChatQuickChip'][] = [
      { id: 'TODAY', label: 'Мой день сегодня' }, { id: 'NEXT', label: 'Кто следующий' }, { id: 'TOMORROW', label: 'Завтра у меня' },
      { id: 'UNCONFIRMED', label: 'Кто не подтвердил завтра' }, { id: 'CALL', label: 'Кому позвонить' }, { id: 'TASKS', label: 'Мои задачи' },
      { id: 'DEBTS', label: 'Долги моих пациентов' },
    ]
    server.use(
      http.get('*/api/support/chat', () => HttpResponse.json(INFO)),
      http.post('*/api/support/chat', () => { support++; return HttpResponse.json(thread('—')) }),
      http.post('*/api/assist/chat', () => { chat++; return HttpResponse.json({ handled: false, rows: [], keepButtons: false, template: false } satisfies Answered) }),
      http.get('*/api/assist/quick', () => HttpResponse.json(CHIPS)),
      http.post('*/api/assist/quick', async ({ request }) => {
        quick.push(await request.json())
        return HttpResponse.json({
          handled: true, keepButtons: false, template: true,
          text: '💳 Должны 1 пациент — всего 2 000 сом:\n• Тестова А. — 2 000 сом',
          rows: [[{ text: 'Открыть должников', link: 'screen=debtors' }]],
        } satisfies Answered)
      }),
    )
    const { user, panel } = await openChat()
    const chips = within(panel).getByRole('group', { name: 'Быстрые вопросы' })
    expect(await within(chips).findByRole('button', { name: 'Мой день сегодня' })).toBeInTheDocument()
    expect(within(chips).queryByRole('button', { name: 'Долги моих пациентов' })).not.toBeInTheDocument()
    expect(within(panel).getByText(/лимит не тратится/)).toBeInTheDocument()
    await user.click(within(chips).getByRole('button', { name: 'Ещё вопросы ▾' }))
    await user.click(within(chips).getByRole('button', { name: 'Долги моих пациентов' }))
    expect(await within(panel).findByText(/Должны 1 пациент/)).toBeInTheDocument()
    expect(quick).toEqual([{ id: 'DEBTS' }])
    expect(within(panel).getByText(/без ИИ — лимит не тратится/)).toBeInTheDocument()
    expect(chat).toBe(0)
    expect(support).toBe(0)
    await user.click(within(panel).getByRole('button', { name: 'Открыть должников' }))
    await waitForSlow(() => expect(screen.queryByRole('complementary', { name: 'Помощь' })).not.toBeInTheDocument())
  })

  test('«запиши …» — карточка; ничего не меняется до «✅ Да»; после ответа кнопки под карточкой убраны', async () => {
    const pressed: unknown[] = []
    server.use(
      http.get('*/api/support/chat', () => HttpResponse.json(INFO)),
      http.post('*/api/assist/chat', () => HttpResponse.json({
        handled: true, keepButtons: false, template: false,
        text: '📅 Записать?\n🦷 Пробный Б.\n⏰ пятница, 15:00–15:30',
        rows: [[{ text: '✅ Да', data: 'as:tok_0123456789abcd:y' }], [{ text: '✏️ Изменить', link: 'assist=tok_0123456789abcd' }],
          [{ text: '✖ Отмена', data: 'as:tok_0123456789abcd:n' }]],
      } satisfies Answered)),
      http.post('*/api/assist/press', async ({ request }) => {
        pressed.push(await request.json())
        return HttpResponse.json({ handled: true, keepButtons: false, template: false, text: '✅ Записал: Пробный Б., пятница, 15:00.', rows: [] } satisfies Answered)
      }),
    )
    const { user, panel } = await openChat()
    await user.type(within(panel).getByRole('textbox', { name: 'Ваш вопрос' }), 'запиши Бакыта Пробного на пятницу в 15')
    await user.click(within(panel).getByRole('button', { name: 'Спросить' }))
    expect(await within(panel).findByText(/📅 Записать\?/)).toBeInTheDocument()
    expect(pressed).toEqual([])
    const yes = within(panel).getByRole('button', { name: '✅ Да' })
    expect(yes).toHaveClass('primary')
    await user.click(yes)
    expect(await within(panel).findByText('✅ Записал: Пробный Б., пятница, 15:00.')).toBeInTheDocument()
    expect(pressed).toEqual([{ data: 'as:tok_0123456789abcd:y' }])
    expect(within(panel).queryByRole('button', { name: '✅ Да' })).not.toBeInTheDocument()
    expect(within(panel).queryByRole('button', { name: '✖ Отмена' })).not.toBeInTheDocument()
    // «Новый вопрос» — разговор с начала, снова чипы
    await user.click(within(panel).getByRole('button', { name: 'Новый вопрос' }))
    expect(within(panel).getByRole('group', { name: 'Быстрые вопросы' })).toBeInTheDocument()
  })

  test('не его (handled: false) или ассистент недоступен — тот же текст помощнику техподдержки', async () => {
    const bodies: unknown[] = []
    let fail = false
    server.use(
      http.get('*/api/support/chat', () => HttpResponse.json(INFO)),
      http.post('*/api/assist/chat', () => (fail
        ? HttpResponse.json({ status: 409, detail: 'Демо' }, { status: 409, headers: { 'Content-Type': 'application/problem+json' } })
        : HttpResponse.json({ handled: false, rows: [], keepButtons: false, template: false } satisfies Answered))),
      http.post('*/api/support/chat', async ({ request }) => {
        bodies.push(await request.json())
        return HttpResponse.json(thread('Меню → Врачи → «Добавить».'))
      }),
      http.get('*/api/support/tickets/9', () => HttpResponse.json(thread('Меню → Врачи → «Добавить».'))),
    )
    const { user, panel } = await openChat()
    await user.type(within(panel).getByRole('textbox', { name: 'Ваш вопрос' }), 'Как добавить врача?')
    await user.click(within(panel).getByRole('button', { name: 'Спросить' }))
    expect(await within(panel).findByText('Меню → Врачи → «Добавить».')).toBeInTheDocument()
    expect(bodies).toEqual([{ text: 'Как добавить врача?' }])

    await user.click(within(panel).getByRole('button', { name: 'Новый вопрос' }))
    fail = true
    await user.type(within(panel).getByRole('textbox', { name: 'Ваш вопрос' }), 'Где касса?')
    await user.click(within(panel).getByRole('button', { name: 'Спросить' }))
    await waitForSlow(() => expect(bodies).toEqual([{ text: 'Как добавить врача?' }, { text: 'Где касса?' }]))
  })
})

/** Поддельный микрофон: запись — пара байт webm, остановка отдаёт их как настоящий MediaRecorder. */
class FakeRecorder {
  static isTypeSupported = (t: string) => t.startsWith('audio/webm')
  state: 'inactive' | 'recording' = 'inactive'
  mimeType = 'audio/webm;codecs=opus'
  ondataavailable: ((e: { data: Blob }) => void) | null = null
  onstop: (() => void) | null = null
  constructor(readonly stream: MediaStream) {}
  start() { this.state = 'recording' }
  stop() {
    this.state = 'inactive'
    this.ondataavailable?.({ data: new Blob([new Uint8Array([26, 69, 223, 163])], { type: 'audio/webm' }) })
    this.onstop?.()
  }
}

test('голос в Tish AI: «Голосом» → «Готово» — распознанный текст встаёт в поле, вопрос сам не уходит', async () => {
  const track = { stop: vi.fn() }
  vi.stubGlobal('MediaRecorder', FakeRecorder)
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true,
    value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [track] })) } })
  let uploaded: File | null = null
  let asked = 0
  server.use(
    http.get('*/api/support/chat', () => HttpResponse.json(INFO)),
    http.get('*/api/assist/voice', () => HttpResponse.json({ available: true, speech: false, speechMaxChars: 600 } satisfies Schemas['AssistControllerVoice'])),
    http.post('*/api/assist/voice', async ({ request }) => {
      uploaded = (await request.formData()).get('file') as File
      return HttpResponse.json({ text: 'Кто не подтвердил завтра' } satisfies Schemas['AssistControllerHeard'])
    }),
    http.post('*/api/assist/chat', () => {
      asked++
      return HttpResponse.json({ handled: false, rows: [], keepButtons: false, template: false } satisfies Schemas['AssistChatAnswered'])
    }),
  )
  try {
    const { user, panel } = await openChat()
    await user.click(await within(panel).findByRole('button', { name: 'Сказать голосом' }))
    await user.click(await within(panel).findByRole('button', { name: 'Остановить запись и распознать' }))
    const field = within(panel).getByRole('textbox', { name: 'Ваш вопрос' })
    await waitForSlow(() => expect(field).toHaveValue('Кто не подтвердил завтра'))
    // Имя файла jsdom теряет при разборе формы — сервер смотрит на тип
    expect(uploaded!.type).toBe('audio/webm')
    expect(track.stop).toHaveBeenCalled()
    expect(asked).toBe(0)
  }
  finally {
    vi.unstubAllGlobals()
    Reflect.deleteProperty(navigator, 'mediaDevices')
  }
})

test('распознавания на сервере нет — кнопки «Голосом» нет', async () => {
  server.use(http.get('*/api/support/chat', () => HttpResponse.json(INFO)))
  const { panel } = await openChat()
  await within(panel).findByText('Осталось сегодня: 28')
  expect(within(panel).queryByRole('button', { name: 'Сказать голосом' })).not.toBeInTheDocument()
})

test('распознавания на сервере нет — «Голосом» слушает браузер: сказанное встаёт в поле, на сервер звук не уходит', async () => {
  let uploads = 0
  class FakeSpeech {
    lang = ''
    continuous = false
    interimResults = true
    onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null = null
    onerror: ((e: { error: string }) => void) | null = null
    onend: (() => void) | null = null
    start() {}
    stop() {
      expect(this.lang).toBe('ru-RU')
      this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: 'Что у меня ' } }, { isFinal: true, 0: { transcript: 'сегодня' } }] })
      this.onend?.()
    }
  }
  vi.stubGlobal('webkitSpeechRecognition', FakeSpeech)
  server.use(
    http.get('*/api/support/chat', () => HttpResponse.json(INFO)),
    http.post('*/api/assist/voice', () => {
      uploads++
      return HttpResponse.json({ text: '' })
    }),
  )
  try {
    const { user, panel } = await openChat()
    await user.click(await within(panel).findByRole('button', { name: 'Сказать голосом' }))
    await user.click(await within(panel).findByRole('button', { name: 'Остановить запись и распознать' }))
    expect(within(panel).getByRole('textbox', { name: 'Ваш вопрос' })).toHaveValue('Что у меня сегодня')
    expect(uploads).toBe(0)
  }
  finally {
    vi.unstubAllGlobals()
  }
})
