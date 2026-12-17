import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { findSubs, me, openItem, renderApp } from '../test/fixtures'
import { HANDOFF_DEFAULT, server } from '../test/server'
import { waitForSlow } from '../test/wait'

type Setting = Schemas['VisitReportControllerAiSetting']
type Change = Schemas['VisitReportControllerAiChange']

/** Три согласия клиники на сервере — каждое меняется только своим адресом. */
function backend(reports: Setting, dictation: Setting, who: Schemas['BookingViewsMe'] = me,
  usage: Schemas['AiUsageStoreCounter'] = { month: '2026-11', used: 120, limit: 600 }, post: Setting = { available: reports.available, on: false },
  bot: Setting = { available: reports.available, on: false }) {
  const puts: [string, Change][] = []
  const state = { 'visit-report-ai': reports, 'dictation-ai': dictation, 'post-ai': post, 'bot-ai': bot, 'bot-nudge': { available: reports.available, on: false } }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/clinic/ai-usage', () => HttpResponse.json(usage)),
    http.get('*/api/clinic/bot-handoff', () => HttpResponse.json(HANDOFF_DEFAULT)),
    http.get('*/api/clinic/:what', ({ params }) => HttpResponse.json(state[params.what as keyof typeof state])),
    http.put('*/api/clinic/:what', async ({ params, request }) => {
      const key = params.what as keyof typeof state
      const body = (await request.json()) as Change
      puts.push([key, body])
      state[key] = { ...state[key], on: Boolean(body.on) }
      // Как сервер: выключили общий ИИ — выключились и ответы в боте
      if (key === 'visit-report-ai' && !body.on) state['bot-ai'] = { ...state['bot-ai'], on: false }
      return HttpResponse.json(state[key])
    }),
  )
  return puts
}

afterEach(() => { window.location.hash = '' })

test('«ИИ в клинике»: диктовка включается отдельно от отчётов, с подписью, что уходит в ИИ', async () => {
  const puts = backend({ available: true, on: true }, { available: true, on: false })
  renderApp()
  openItem('ai')
  const dictation = await screen.findByRole('region', { name: 'ИИ разбирает голосовую диктовку' })
  const reports = screen.getByRole('region', { name: 'ИИ пишет отчёты пациенту' })
  expect(dictation).toHaveTextContent('В ИИ уходит текст диктовки — без имени и телефона пациента')
  // Доверие руководителя (Dr. Mazin п.2): одной строкой, что ИИ не видит имён и телефонов
  expect(screen.getByText(/ИИ не видит имён и телефонов пациентов/)).toBeInTheDocument()
  // Тот же переключатель — и ИИ-черновики приглашений «Позвать снова»
  expect(reports).toHaveTextContent('приглашений «Позвать снова»')
  const reportBox = within(reports).getByRole('checkbox')
  await waitForSlow(() => expect(reportBox).toBeChecked())
  const box = within(dictation).getByRole('checkbox')
  expect(box).not.toBeChecked()

  await userEvent.click(box)
  await waitForSlow(() => expect(box).toBeChecked())
  expect(puts).toEqual([['dictation-ai', { on: true }]])
  // Отчёты не тронуты
  expect(reportBox).toBeChecked()

  await userEvent.click(reportBox)
  await waitForSlow(() => expect(reportBox).not.toBeChecked())
  expect(box).toBeChecked()
  expect(puts).toEqual([['dictation-ai', { on: true }], ['visit-report-ai', { on: false }]])
})

test('«ИИ для постов «до / после»» — отдельный переключатель: подпись про фото, остальные не трогает', async () => {
  const puts = backend({ available: true, on: true }, { available: true, on: false })
  renderApp()
  openItem('ai')
  const post = await screen.findByRole('region', { name: 'ИИ для постов «до / после»' })
  expect(post).toHaveTextContent('ИИ не меняет фото — только подбирает кадр и пишет текст')
  expect(post).toHaveTextContent('В ИИ уходят уменьшенные копии двух выбранных фото')
  const box = within(post).getByRole('checkbox')
  await waitForSlow(() => expect(box).toBeEnabled())
  expect(box).not.toBeChecked()
  await userEvent.click(box)
  await waitForSlow(() => expect(box).toBeChecked())
  expect(puts).toEqual([['post-ai', { on: true }]])
  expect(within(screen.getByRole('region', { name: 'ИИ разбирает голосовую диктовку' })).getByRole('checkbox')).not.toBeChecked()
})

test('ИИ на сервере не подключён — переключатели не нажать', async () => {
  backend({ available: false, on: false }, { available: false, on: false })
  renderApp()
  openItem('ai')
  const dictation = await screen.findByRole('region', { name: 'ИИ разбирает голосовую диктовку' })
  await waitForSlow(() => expect(dictation).toHaveTextContent('ИИ на сервере не подключён'))
  expect(within(dictation).getByRole('checkbox')).toBeDisabled()
})

test('пункт «ИИ в клинике» — только у администратора', async () => {
  backend({ available: true, on: false }, { available: true, on: false }, { ...me, admin: false })
  renderApp()
  openItem('')
  const tabs = await findSubs('Настройки')
  expect(tabs.get('Документы для пациента')).toBeInTheDocument()
  // «ИИ в клинике» — вкладка «Клиники в Tish»: у врача без прав руководителя нет ни пункта, ни вкладки
  expect(tabs.query(/Клиника в Tish/)).not.toBeInTheDocument()
})

test('лимит ИИ клинике пока не показываем: счётчика «N из M» нет', async () => {
  backend({ available: true, on: true }, { available: true, on: false })
  renderApp()
  openItem('ai')
  await screen.findByRole('region', { name: 'ИИ пишет отчёты пациенту' })
  expect(screen.queryByRole('region', { name: 'ИИ в этом месяце' })).not.toBeInTheDocument()
  expect(screen.queryByText(/использовано/)).not.toBeInTheDocument()
})

test('«ИИ отвечает пациентам в боте»: предупреждение, без общего согласия не нажать, выключили общий — выключился и бот', async () => {
  const puts = backend({ available: true, on: false }, { available: true, on: false })
  renderApp()
  openItem('ai')
  const bot = await screen.findByRole('region', { name: 'ИИ отвечает пациентам в боте' })
  expect(bot).toHaveTextContent('без имени, телефона и медкарты')
  expect(bot).toHaveTextContent('без проверки сотрудником')
  const box = within(bot).getByRole('checkbox')
  await waitForSlow(() => expect(bot).toHaveTextContent('Сначала включите «ИИ пишет отчёты пациенту»'))
  expect(box).toBeDisabled()

  const reportBox = within(screen.getByRole('region', { name: 'ИИ пишет отчёты пациенту' })).getByRole('checkbox')
  await userEvent.click(reportBox)
  await waitForSlow(() => expect(box).toBeEnabled())
  await userEvent.click(box)
  await waitForSlow(() => expect(box).toBeChecked())

  await userEvent.click(reportBox)
  await waitForSlow(() => expect(box).not.toBeChecked())
  expect(puts).toEqual([['visit-report-ai', { on: true }], ['bot-ai', { on: true }], ['visit-report-ai', { on: false }]])
})

test('«Проверить бота»: пример вопроса — ответ ИИ; второй вопрос уходит с прошлой репликой; «Начать заново» очищает', async () => {
  backend({ available: true, on: true }, { available: true, on: false })
  const bodies: Schemas['QuestionControllerTrial'][] = []
  server.use(http.post('*/api/bot-ai/try', async ({ request }) => {
    const body = await request.json() as Schemas['QuestionControllerTrial']
    bodies.push(body)
    const reply: Schemas['BotTrialReply'] = bodies.length === 1
      ? { text: 'Чистка зубов — от 2500 сом.', source: 'AI', handOff: false, left: 39 }
      : { text: '', source: 'HANDOFF', handOff: true, left: 38 }
    return HttpResponse.json(reply)
  }))
  renderApp()
  openItem('ai')
  const box = await screen.findByRole('region', { name: 'Проверить бота' })
  await userEvent.click(within(box).getByRole('button', { name: 'Сколько стоит чистка?' }))
  expect(await within(box).findByText('Чистка зубов — от 2500 сом.')).toBeInTheDocument()
  expect(within(box).getByText('🤖 Ответил ИИ')).toBeInTheDocument()
  expect(within(box).getByText(/осталось проверок: 39/)).toBeInTheDocument()

  await userEvent.type(within(box).getByRole('textbox', { name: 'Вопрос как от пациента' }), 'Позовите администратора')
  await userEvent.click(within(box).getByRole('button', { name: 'Спросить' }))
  expect(await within(box).findByText('👤 Передал бы администратору')).toBeInTheDocument()
  expect(bodies[1]).toEqual({ text: 'Позовите администратора', history: [{ question: 'Сколько стоит чистка?', answer: 'Чистка зубов — от 2500 сом.' }] })

  await userEvent.click(within(box).getByRole('button', { name: 'Начать заново' }))
  expect(within(box).queryByRole('log')).not.toBeInTheDocument()
  expect(within(box).getByRole('button', { name: 'Сколько стоит чистка?' })).toBeInTheDocument()
})

test('«Бот напоминает замолчавшим»: без ответов в боте не нажать; включили бот — включается отдельно', async () => {
  const puts = backend({ available: true, on: true }, { available: true, on: false })
  renderApp()
  openItem('ai')
  const nudge = await screen.findByRole('region', { name: 'Бот напоминает замолчавшим' })
  expect(nudge).toHaveTextContent('один раз')
  const box = within(nudge).getByRole('checkbox')
  await waitForSlow(() => expect(within(nudge).getByText('Сначала включите «ИИ отвечает пациентам в боте».')).toBeInTheDocument())
  expect(box).toBeDisabled()
  await userEvent.click(within(screen.getByRole('region', { name: 'ИИ отвечает пациентам в боте' })).getByRole('checkbox'))
  await waitForSlow(() => expect(box).toBeEnabled())
  await userEvent.click(box)
  await waitForSlow(() => expect(box).toBeChecked())
  expect(puts).toEqual([['bot-ai', { on: true }], ['bot-nudge', { on: true }]])
})
