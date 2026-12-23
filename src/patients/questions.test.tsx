import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { readDeepLink } from '../lib/deepLink'
import { me, renderApp, findSub } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'

type Question = Schemas['PatientQuestionsQuestionView']

afterEach(() => {
  window.location.hash = ''
  vi.restoreAllMocks()
})

/** Вымышленные пациенты: один из базы, другой написал боту впервые. */
const fromCard: Question = {
  id: 5, channel: 'TELEGRAM', files: [], patientId: 2, patientName: 'Айгуль Т.', patientPhone: '996700333444', status: 'NEW',
  text: 'Здравствуйте\nСколько стоит чистка?', createdAt: '2026-11-03T04:10:00Z', updatedAt: '2026-11-03T04:11:00Z',
}
const stranger: Question = { id: 6, channel: 'TELEGRAM', files: [], status: 'NEW', text: 'Вы работаете в субботу?', createdAt: '2026-11-03T05:00:00Z' }

function backend({ ai }: { ai: boolean }) {
  let questions = [fromCard, stranger]
  const answers: unknown[] = []
  let drafts = 0
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patients/recent', () => HttpResponse.json([])),
    http.get('*/api/patient-questions/new-count', () => HttpResponse.json({ count: questions.filter((q) => q.status === 'NEW').length })),
    http.get('*/api/patient-questions', ({ request }) => {
      const done = new URL(request.url).searchParams.get('done') === 'true'
      return HttpResponse.json({ questions: questions.filter((q) => (q.status !== 'NEW') === done), ai, aiAvailable: ai, botAi: false } satisfies Schemas['QuestionControllerQuestionList'])
    }),
    http.get('*/api/patient-questions/:id', ({ params }) => HttpResponse.json(questions.find((q) => q.id === Number(params.id)))),
    http.post('*/api/patient-questions/:id/draft', () => {
      drafts++
      return HttpResponse.json(ai
        ? { text: 'Здравствуйте! Чистка — от 2500 сом, точная стоимость — после осмотра.', template: false }
        : { text: 'Здравствуйте! Спасибо за вопрос.\n\nРаботаем: пн, вт, ср, чт, пт, сб, 09:00–18:00.', template: true } satisfies Schemas['QuestionControllerDraft'])
    }),
    http.post('*/api/patient-questions/:id/answer', async ({ params, request }) => {
      const body = (await request.json()) as Schemas['QuestionControllerAnswer']
      answers.push(body)
      questions = questions.map((q) => (q.id === Number(params.id)
        ? { ...q, status: 'ANSWERED', answer: body.text, answeredAt: '2026-11-03T06:00:00Z' } : q))
      return HttpResponse.json(questions.find((q) => q.id === Number(params.id)))
    }),
    http.post('*/api/patient-questions/:id/close', ({ params }) => {
      questions = questions.map((q) => (q.id === Number(params.id) ? { ...q, status: 'CLOSED', answeredAt: '2026-11-03T06:00:00Z' } : q))
      return HttpResponse.json(questions.find((q) => q.id === Number(params.id)))
    }),
  )
  return { answers, drafts: () => drafts }
}

test('«Вопросы»: бейдж, список, черновик ИИ правят и отправляют — вопрос уходит в «Отвеченные»', async () => {
  window.location.hash = '/patients'
  const { answers } = backend({ ai: true })
  renderApp()
  // Число новых — у раздела в меню (сумма подразделов: лист ожидания пуст) и у подраздела «Вопросы»
  expect(await screen.findByLabelText('Пациенты: новое — 2')).toHaveTextContent('2')
  await userEvent.click(await findSub('Вопросы: 2 без ответа'))
  const table = await screen.findByRole('list', { name: 'Вопросы пациентов' })
  expect(table).toHaveTextContent('Айгуль Т.')
  expect(table).toHaveTextContent('Нет в базе клиники')
  expect(table).toHaveTextContent('Вы работаете в субботу?')

  await userEvent.click(within(table).getByRole('button', { name: 'Айгуль Т.' }))
  const panel = await screen.findByRole('complementary', { name: 'Вопрос пациента' })
  expect(await within(panel).findByText(/Сколько стоит чистка/)).toBeInTheDocument()
  await userEvent.click(within(panel).getByRole('button', { name: '✨ Черновик ответа' }))
  const field = within(panel).getByLabelText('Ответ пациенту')
  await waitForSlow(() => expect(field).toHaveValue('Здравствуйте! Чистка — от 2500 сом, точная стоимость — после осмотра.'))
  expect(within(panel).getByText(/проверьте и поправьте/)).toBeInTheDocument()
  // Сотрудник правит черновик — уходит его текст, а не текст ИИ
  await userEvent.type(field, ' Ждём вас!')
  await userEvent.click(within(panel).getByRole('button', { name: 'Отправить' }))
  expect(await within(panel).findByRole('status')).toHaveTextContent('Ответ отправлен пациенту')
  expect(answers).toEqual([{ text: 'Здравствуйте! Чистка — от 2500 сом, точная стоимость — после осмотра. Ждём вас!' }])
  expect(await findSub('Вопросы: 1 без ответа')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('tab', { name: 'Отвеченные' }))
  const done = await screen.findByRole('list', { name: 'Вопросы пациентов' })
  expect(done).toHaveTextContent('Айгуль Т.')
  // Метка «ответил ИИ / сотрудник»: ответ человека — «ответил сотрудник» в списке и в вопросе
  expect(done).toHaveTextContent('ответил сотрудник')
  await userEvent.click(within(done).getByRole('button', { name: 'Айгуль Т.' }))
  const answered = await screen.findByRole('complementary', { name: 'Вопрос пациента' })
  expect(await within(answered).findByRole('region', { name: 'Ответ' })).toHaveTextContent('👤 Ответил сотрудник')
})

test('черновик ИИ поверх своего текста — «Вернуть мой текст»', async () => {
  window.location.hash = '/patients'
  backend({ ai: true })
  renderApp()
  await userEvent.click(await findSub('Вопросы: 2 без ответа'))
  await userEvent.click(within(await screen.findByRole('list', { name: 'Вопросы пациентов' })).getByRole('button', { name: 'Айгуль Т.' }))
  const panel = await screen.findByRole('complementary', { name: 'Вопрос пациента' })
  const field = await within(panel).findByLabelText('Ответ пациенту')
  await userEvent.type(field, 'Мой ответ')
  await userEvent.click(within(panel).getByRole('button', { name: '✨ Черновик ответа' }))
  await waitForSlow(() => expect(field).toHaveValue('Здравствуйте! Чистка — от 2500 сом, точная стоимость — после осмотра.'))
  await userEvent.click(within(panel).getByRole('button', { name: 'Вернуть мой текст' }))
  expect(field).toHaveValue('Мой ответ')
  expect(within(panel).queryByRole('button', { name: 'Вернуть мой текст' })).toBeNull()
})

test('без ИИ — «📝 Черновик по шаблону» с тихой пометкой; «Закрыть без ответа» переспрашивает', async () => {
  window.location.hash = '/patients'
  const { answers, drafts } = backend({ ai: false })
  renderApp()
  await userEvent.click(await findSub(/Вопросы/))
  await userEvent.click(await screen.findByRole('button', { name: 'Нет в базе клиники' }))
  const panel = await screen.findByRole('complementary', { name: 'Вопрос пациента' })
  expect(await within(panel).findByText(/впервые/)).toBeInTheDocument()
  expect(within(panel).queryByRole('button', { name: /✨/ })).not.toBeInTheDocument()
  expect(within(panel).getByRole('button', { name: 'Отправить' })).toBeDisabled()
  await userEvent.click(within(panel).getByRole('button', { name: '📝 Черновик по шаблону' }))
  await waitForSlow(() => expect(within(panel).getByLabelText('Ответ пациенту')).toHaveValue('Здравствуйте! Спасибо за вопрос.\n\nРаботаем: пн, вт, ср, чт, пт, сб, 09:00–18:00.'))
  expect(within(panel).getByText(/Составлено по шаблону из данных клиники/)).toBeInTheDocument()
  expect(drafts()).toBe(1)
  await userEvent.clear(within(panel).getByLabelText('Ответ пациенту'))

  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
  await userEvent.click(within(panel).getByRole('button', { name: 'Закрыть без ответа' }))
  expect(confirm).toHaveBeenCalledTimes(1)
  await userEvent.click(within(panel).getByRole('button', { name: 'Закрыть без ответа' }))
  expect(await within(panel).findByText(/Закрыт без ответа/)).toBeInTheDocument()
  expect(answers).toEqual([])
})

test('кнопка уведомления «Открыть вопрос» (?question=ID) ведёт в «Пациенты → Вопросы»', () => {
  expect(readDeepLink('?question=5')).toEqual({ page: 'patients', questionId: 5 })
  expect(readDeepLink('?question=abc')).toBeNull()
})

test('ИИ-администратор бота: «🤖 Ответил ИИ» с текстом в «Отвеченных», «Передано сотрудникам» — в «Ждут ответа»', async () => {
  window.location.hash = '/patients'
  const byAi: Question = {
    id: 7, channel: 'TELEGRAM', files: [], status: 'ANSWERED', text: 'Где вы находитесь?', createdAt: '2026-11-03T04:00:00Z', answeredAt: '2026-11-03T04:00:05Z',
    answer: 'Мы на Киевской, 1.', aiOutcome: 'ANSWERED', aiAnswer: 'Мы на Киевской, 1.',
  }
  const passed: Question = {
    id: 8, channel: 'TELEGRAM', files: [], status: 'NEW', text: 'Почему болит зуб?', createdAt: '2026-11-03T05:00:00Z', aiOutcome: 'ESCALATED',
    aiAnswer: 'Это лучше обсудить с врачом на приёме.\n\nПередал администратору — ответим здесь в рабочее время 🙏',
  }
  const questions = [byAi, passed]
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patients/recent', () => HttpResponse.json([])),
    http.get('*/api/patient-questions/new-count', () => HttpResponse.json({ count: 1 })),
    http.get('*/api/patient-questions', ({ request }) => {
      const done = new URL(request.url).searchParams.get('done') === 'true'
      return HttpResponse.json({ questions: questions.filter((q) => (q.status !== 'NEW') === done), ai: true, aiAvailable: true, botAi: true } satisfies Schemas['QuestionControllerQuestionList'])
    }),
    http.get('*/api/patient-questions/week', () => HttpResponse.json({ asked: 12, aiAnswered: 7, aiBooked: 2, night: 4, notBooked: 1, slow: 2, lost: [{ questionId: 7, name: 'Айбек Вымышленный', channel: 'TELEGRAM', askedAt: '2026-11-03T04:00:00Z' }] } satisfies Schemas['PatientQuestionsWeek'])),
    http.get('*/api/patient-questions/:id', ({ params }) => HttpResponse.json(questions.find((q) => q.id === Number(params.id)))),
  )
  renderApp()
  await userEvent.click(await findSub(/Вопросы/))
  // Сводка за 7 дней одной строкой — сколько ИИ снял с регистратуры
  expect(await screen.findByLabelText('Вопросы за 7 дней')).toHaveTextContent('За 7 дней: 12 вопросов · ИИ ответил сам на 7 · записал 2 · ночью (21–09) 4 · ждали ответа больше часа: 2')
  // Пояснение про ИИ — не абзацем над списком, а в «?» полосы вкладок
  await userEvent.click(await screen.findByRole('button', { name: 'Подсказка: Вопросы' }))
  expect(screen.getByRole('note', { name: 'Подсказка: Вопросы' })).toHaveTextContent(/сначала отвечает ИИ-помощник/)
  const waiting = await screen.findByRole('list', { name: 'Вопросы пациентов' })
  // В «Ждут ответа» пометок нет — все ждут сотрудника; подробности — в вопросе справа
  expect(waiting).not.toHaveTextContent('Передано сотрудникам')
  await userEvent.click(within(waiting).getByRole('button', { name: 'Нет в базе клиники' }))
  let panel = await screen.findByRole('complementary', { name: 'Вопрос пациента' })
  expect(await within(panel).findByText(/ИИ не стал отвечать сам/)).toBeInTheDocument()
  expect(within(panel).getByRole('region', { name: 'Передано сотрудникам' })).toHaveTextContent('Это лучше обсудить с врачом')
  // Отвечает сотрудник — как обычно
  expect(within(panel).getByLabelText('Ответ пациенту')).toBeInTheDocument()

  await userEvent.click(within(panel).getByRole('button', { name: 'Закрыть' }))
  await userEvent.click(screen.getByRole('tab', { name: 'Отвеченные' }))
  const done = await screen.findByRole('list', { name: 'Вопросы пациентов' })
  await waitForSlow(() => expect(done).toHaveTextContent('ответил ИИ'))
  await userEvent.click(within(done).getByRole('button', { name: 'Нет в базе клиники' }))
  panel = await screen.findByRole('complementary', { name: 'Вопрос пациента' })
  const answer = await within(panel).findByRole('region', { name: 'Ответ ИИ' })
  expect(answer).toHaveTextContent('🤖 Ответил ИИ')
  expect(answer).toHaveTextContent('Мы на Киевской, 1.')
  expect(within(panel).queryByLabelText('Ответ пациенту')).not.toBeInTheDocument()

  // Отчёт руководителю: «Написали и не записались» — список, имя открывает последний вопрос человека
  await userEvent.click(within(panel).getByRole('button', { name: 'Закрыть' }))
  await userEvent.click(screen.getByText(/Написали и не записались/))
  const lost = screen.getByRole('list', { name: 'Написали и не записались' })
  expect(lost).toHaveTextContent('Telegram')
  await userEvent.click(within(lost).getByRole('button', { name: 'Айбек Вымышленный' }))
  panel = await screen.findByRole('complementary', { name: 'Вопрос пациента' })
  expect(await within(panel).findByRole('region', { name: 'Ответ ИИ' })).toHaveTextContent('Мы на Киевской, 1.')
})

test('ИИ недоступен — бот ответил по шаблону: «🤖 Автоответ по шаблону» в «Отвеченных»', async () => {
  window.location.hash = '/patients'
  const byTemplate: Question = {
    id: 9, channel: 'TELEGRAM', files: [], status: 'ANSWERED', text: 'Где вы находитесь?', createdAt: '2026-11-03T04:00:00Z', answeredAt: '2026-11-03T04:00:01Z',
    answer: 'Наш адрес: ул. Киевская, 1.', aiOutcome: 'TEMPLATE', aiAnswer: 'Наш адрес: ул. Киевская, 1.',
  }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patients/recent', () => HttpResponse.json([])),
    http.get('*/api/patient-questions/new-count', () => HttpResponse.json({ count: 0 })),
    http.get('*/api/patient-questions', ({ request }) => {
      const done = new URL(request.url).searchParams.get('done') === 'true'
      return HttpResponse.json({ questions: done ? [byTemplate] : [], ai: false, aiAvailable: false, botAi: true } satisfies Schemas['QuestionControllerQuestionList'])
    }),
    http.get('*/api/patient-questions/:id', () => HttpResponse.json(byTemplate)),
  )
  renderApp()
  await userEvent.click(await findSub(/Вопросы/))
  await userEvent.click(await screen.findByRole('tab', { name: 'Отвеченные' }))
  const done = await screen.findByRole('list', { name: 'Вопросы пациентов' })
  await waitForSlow(() => expect(done).toHaveTextContent('автоответ'))
  await userEvent.click(within(done).getByRole('button', { name: 'Нет в базе клиники' }))
  const panel = await screen.findByRole('complementary', { name: 'Вопрос пациента' })
  const answer = await within(panel).findByRole('region', { name: 'Автоответ по шаблону' })
  expect(answer).toHaveTextContent('🤖 Автоответ по шаблону')
  expect(answer).toHaveTextContent('Наш адрес: ул. Киевская, 1.')
  expect(within(panel).queryByRole('region', { name: 'Ответ' })).not.toBeInTheDocument()
})

test('ИИ записал по «Да» пациента — пометка в списке и в вопросе', async () => {
  window.location.hash = '/patients'
  const booked: Question = {
    id: 9, channel: 'TELEGRAM', files: [], status: 'ANSWERED', text: 'Запишите на чистку', createdAt: '2026-11-03T04:00:00Z', answeredAt: '2026-11-03T04:00:05Z',
    answer: 'Могу записать вас 👍', aiOutcome: 'ANSWERED', aiAnswer: 'Могу записать вас 👍\n\nЗаписать вас: суббота, 9 ноября, в 10:00 · Профчистка · врач Айгерим?',
    aiAction: 'BOOKED', patientId: 3, patientName: 'Айпери Вымышленная',
  }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patients/recent', () => HttpResponse.json([])),
    http.get('*/api/patient-questions/new-count', () => HttpResponse.json({ count: 0 })),
    http.get('*/api/patient-questions', ({ request }) => {
      const done = new URL(request.url).searchParams.get('done') === 'true'
      return HttpResponse.json({ questions: done ? [booked] : [], ai: true, aiAvailable: true, botAi: true } satisfies Schemas['QuestionControllerQuestionList'])
    }),
    http.get('*/api/patient-questions/:id', () => HttpResponse.json(booked)),
  )
  renderApp()
  await userEvent.click(await findSub(/Вопросы/))
  await userEvent.click(await screen.findByRole('tab', { name: 'Отвеченные' }))
  const done = await screen.findByRole('list', { name: 'Вопросы пациентов' })
  await waitForSlow(() => expect(done).toHaveTextContent('ИИ записал'))
  await userEvent.click(within(done).getByRole('button', { name: 'Айпери Вымышленная' }))
  const panel = await screen.findByRole('complementary', { name: 'Вопрос пациента' })
  const answer = await within(panel).findByRole('region', { name: 'Ответ ИИ' })
  expect(answer).toHaveTextContent('заявка в расписании')
  expect(answer).toHaveTextContent('Записать вас: суббота, 9 ноября')
})

test('вопросы из WhatsApp: пометка в списке; окно 24 ч открыто — ответ из Tish, закрыто — «Ответить в WhatsApp» вручную', async () => {
  window.location.hash = '/patients'
  const open: Question = {
    id: 21, channel: 'WHATSAPP', files: [], waWindowOpen: true, waPhone: '996555700001', patientId: 3, patientName: 'Асель В.',
    patientPhone: '996555700001', status: 'NEW', text: 'Можно на пятницу?', createdAt: '2026-11-03T04:10:00Z',
    // Пришёл на номер врача (V440 бэкенда) — ответ уйдёт с него
    waDoctorId: 7, waDoctorName: 'Бермет Касымова',
  }
  const closed: Question = {
    id: 22, channel: 'WHATSAPP', files: [], waWindowOpen: false, waPhone: '996555700050', status: 'NEW', text: 'Сколько стоит чистка?',
    createdAt: '2026-11-02T04:10:00Z',
  }
  const answers: unknown[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patients/recent', () => HttpResponse.json([])),
    http.get('*/api/patient-questions/new-count', () => HttpResponse.json({ count: 2 })),
    http.get('*/api/patient-questions', () => HttpResponse.json(
      { questions: [closed, open], ai: false, aiAvailable: false, botAi: false } satisfies Schemas['QuestionControllerQuestionList'])),
    http.get('*/api/patient-questions/:id', ({ params }) => HttpResponse.json(Number(params.id) === 21 ? open : closed)),
    http.post('*/api/patient-questions/:id/answer', async ({ request }) => {
      answers.push(await request.json())
      return HttpResponse.json({ ...open, status: 'ANSWERED', answer: 'Да', answeredAt: '2026-11-03T06:00:00Z' } satisfies Question)
    }),
  )
  const opened = vi.spyOn(window, 'open').mockReturnValue(null)
  renderApp()
  await userEvent.click(await findSub(/Вопросы/))
  const list = await screen.findByRole('list', { name: 'Вопросы пациентов' })
  expect(within(list).getAllByText(/^WhatsApp/)).toHaveLength(2)
  expect(within(list).getByText('WhatsApp · Бермет Касымова')).toBeInTheDocument()

  // Окно открыто — обычная отправка, ответ уйдёт в WhatsApp
  await userEvent.click(within(list).getByRole('button', { name: 'Асель В.' }))
  let panel = await screen.findByRole('complementary', { name: 'Вопрос пациента' })
  expect(await within(panel).findByText(/· в WhatsApp на номер врача Бермет Касымова/)).toBeInTheDocument()
  expect(within(panel).getByText(/уйдёт пациенту в WhatsApp с номера врача Бермет Касымова/)).toBeInTheDocument()
  await userEvent.type(within(panel).getByLabelText('Ответ пациенту'), 'Да')
  await userEvent.click(within(panel).getByRole('button', { name: 'Отправить' }))
  await waitForSlow(() => expect(answers).toEqual([{ text: 'Да' }]))

  // Окно закрыто — из Tish не отправить: подсказка и кнопка, которая открывает WhatsApp с текстом
  await userEvent.click(within(list).getByRole('button', { name: 'Нет в базе клиники' }))
  panel = await screen.findByRole('complementary', { name: 'Вопрос пациента' })
  expect(await within(panel).findByText(/Окно 24 ч закрыто — ответьте в WhatsApp вручную/)).toBeInTheDocument()
  expect(within(panel).queryByRole('button', { name: 'Отправить' })).not.toBeInTheDocument()
  await userEvent.type(within(panel).getByLabelText('Ответ пациенту'), 'От 2000 сом')
  await userEvent.click(within(panel).getByRole('button', { name: 'Ответить в WhatsApp' }))
  expect(opened).toHaveBeenCalledWith(expect.stringContaining('996555700050'), '_blank', 'noopener')
  expect(answers).toHaveLength(1)
})

test('фото и голосовое из WhatsApp — вложения в вопросе: картинка и плеер с расшифровкой, файл — по запросу с входом, не по прямой ссылке', async () => {
  window.location.hash = '/patients'
  const q: Question = {
    id: 31, channel: 'WHATSAPP', files: [{ id: 5, kind: 'IMAGE' }, { id: 6, kind: 'AUDIO', transcript: 'Вымышленная расшифровка: можно завтра в десять?' }],
    waWindowOpen: true, waPhone: '996555700002',
    patientId: 4, patientName: 'Тест Нурай', status: 'NEW', text: '📷 Фото: вымышленная подпись', createdAt: '2026-11-03T04:10:00Z',
  }
  const asked: string[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patients/recent', () => HttpResponse.json([])),
    http.get('*/api/patient-questions/new-count', () => HttpResponse.json({ count: 1 })),
    http.get('*/api/patient-questions', () => HttpResponse.json(
      { questions: [q], ai: false, aiAvailable: false, botAi: false } satisfies Schemas['QuestionControllerQuestionList'])),
    http.get('*/api/patient-questions/:id/files/:fileId', ({ params }) => {
      asked.push(String(params.fileId))
      return new HttpResponse(new Uint8Array([1, 2, 3]), { headers: { 'Content-Type': params.fileId === '5' ? 'image/jpeg' : 'audio/ogg' } })
    }),
    http.get('*/api/patient-questions/:id', () => HttpResponse.json(q)),
  )
  URL.createObjectURL = vi.fn(() => 'blob:file')
  URL.revokeObjectURL = vi.fn()
  renderApp()
  await userEvent.click(await findSub(/Вопросы/))
  const list = await screen.findByRole('list', { name: 'Вопросы пациентов' })
  await userEvent.click(within(list).getByRole('button', { name: 'Тест Нурай' }))
  const panel = await screen.findByRole('complementary', { name: 'Вопрос пациента' })
  const files = await within(panel).findByRole('list', { name: 'Вложения пациента' })
  expect(await within(files).findByRole('img', { name: 'Фото пациента 1' })).toHaveAttribute('src', 'blob:file')
  await waitForSlow(() => expect(files.querySelector('audio')).not.toBeNull())
  // Распознанное голосовое (V326 бэкенда) — расшифровка под плеером
  expect(within(files).getByText('Вымышленная расшифровка: можно завтра в десять?')).toBeInTheDocument()
  expect(within(files).getByText('Расшифровка:')).toBeInTheDocument()
  expect(asked.sort()).toEqual(['5', '6'])
})

test('«🌐 Перевести»: сообщение пациента — на русский, ответ — на кыргызский, можно вернуть свой текст; без ИИ кнопок нет', async () => {
  window.location.hash = '/patients'
  backend({ ai: true })
  const sent: Schemas['QuestionControllerTranslate'][] = []
  server.use(http.post('*/api/patient-questions/:id/translate', async ({ request }) => {
    const body = (await request.json()) as Schemas['QuestionControllerTranslate']
    sent.push(body)
    return HttpResponse.json({ text: body.to === 'RU' ? 'Здравствуйте, сколько стоит чистка?' : 'Тазалоо 2500 сом турат' } satisfies Schemas['QuestionControllerTranslated'])
  }))
  renderApp()
  await userEvent.click(await findSub('Вопросы: 2 без ответа'))
  await userEvent.click(within(await screen.findByRole('list', { name: 'Вопросы пациентов' })).getByRole('button', { name: 'Айгуль Т.' }))
  const panel = await screen.findByRole('complementary', { name: 'Вопрос пациента' })
  await userEvent.click(await within(panel).findByRole('button', { name: '🌐 Перевести на русский' }))
  expect(await within(panel).findByText('Здравствуйте, сколько стоит чистка?')).toBeInTheDocument()
  expect(sent[0]).toEqual({ to: 'RU' })

  const field = within(panel).getByLabelText('Ответ пациенту')
  await userEvent.type(field, 'Чистка стоит 2500 сом')
  await userEvent.click(within(panel).getByRole('button', { name: '🌐 Перевести ответ на кыргызский' }))
  await waitForSlow(() => expect(field).toHaveValue('Тазалоо 2500 сом турат'))
  expect(sent[1]).toEqual({ text: 'Чистка стоит 2500 сом', to: 'KY' })
  expect(within(panel).getByText(/Перевёл ИИ — проверьте/)).toBeInTheDocument()
  await userEvent.click(within(panel).getByRole('button', { name: 'Вернуть мой текст' }))
  expect(field).toHaveValue('Чистка стоит 2500 сом')
})

test('без ИИ кнопок перевода нет', async () => {
  window.location.hash = '/patients'
  backend({ ai: false })
  renderApp()
  await userEvent.click(await findSub('Вопросы: 2 без ответа'))
  await userEvent.click(within(await screen.findByRole('list', { name: 'Вопросы пациентов' })).getByRole('button', { name: 'Айгуль Т.' }))
  const panel = await screen.findByRole('complementary', { name: 'Вопрос пациента' })
  await within(panel).findByText(/Сколько стоит чистка/)
  expect(within(panel).queryByRole('button', { name: /Перевести/ })).not.toBeInTheDocument()
})

test('«✍️ Мой стиль ответов» — у врача: описание сохраняется, видно, сколько черновиков отправлено без правок', async () => {
  backend({ ai: true })
  const saved: unknown[] = []
  server.use(
    http.get('*/api/patient-questions/style', () => HttpResponse.json({ about: '', examples: 3, drafts: 10, kept: 8 } satisfies Schemas['ReplyStylesView'])),
    http.put('*/api/patient-questions/style', async ({ request }) => {
      const body = (await request.json()) as Schemas['QuestionControllerStyleRequest']
      saved.push(body)
      return HttpResponse.json({ about: body.about ?? '', examples: 3, drafts: 10, kept: 8 } satisfies Schemas['ReplyStylesView'])
    }),
  )
  window.location.hash = '/patients'
  renderApp()
  await userEvent.click(await findSub('Вопросы: 2 без ответа'))
  const box = (await screen.findByText(/✍️ Мой стиль ответов/)).closest('details')!
  await userEvent.click(within(box).getByText(/✍️ Мой стиль ответов/))
  expect(box).toHaveTextContent('Из последних 10 черновиков в вашем стиле без правок отправлено 8.')
  await userEvent.type(within(box).getByLabelText('Как вы общаетесь с пациентами'), 'Пишу на «вы», коротко')
  await userEvent.click(within(box).getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(saved).toEqual([{ about: 'Пишу на «вы», коротко' }]))
  expect(await within(box).findByRole('status')).toHaveTextContent('Сохранено')
})

test('не врачу (регистратура) «Мой стиль ответов» не показываем', async () => {
  backend({ ai: true })
  server.use(http.get('*/api/patient/me', () => HttpResponse.json({ ...me, doctorId: undefined, reception: true, admin: false })))
  window.location.hash = '/patients'
  renderApp()
  await userEvent.click(await findSub('Вопросы: 2 без ответа'))
  await screen.findByRole('list', { name: 'Вопросы пациентов' })
  expect(screen.queryByText(/Мой стиль ответов/)).not.toBeInTheDocument()
})

test('передано сотрудникам — с причиной (V459): «Передано сотрудникам: просит скидку или торгуется»', async () => {
  window.location.hash = '/patients'
  const passed: Question = {
    id: 9, channel: 'TELEGRAM', files: [], status: 'NEW', text: 'А скидку сделаете?', createdAt: '2026-11-03T05:00:00Z', aiOutcome: 'HANDOFF',
    aiReason: 'DISCOUNT', aiAnswer: 'Передал администратору — ответим здесь в рабочее время 🙏',
  }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patients/recent', () => HttpResponse.json([])),
    http.get('*/api/patient-questions/new-count', () => HttpResponse.json({ count: 1 })),
    http.get('*/api/patient-questions', ({ request }) => {
      const done = new URL(request.url).searchParams.get('done') === 'true'
      return HttpResponse.json({ questions: done ? [] : [passed], ai: true, aiAvailable: true, botAi: true } satisfies Schemas['QuestionControllerQuestionList'])
    }),
    http.get('*/api/patient-questions/:id', () => HttpResponse.json(passed)),
  )
  renderApp()
  await userEvent.click(await findSub(/Вопросы/))
  const waiting = await screen.findByRole('list', { name: 'Вопросы пациентов' })
  await userEvent.click(within(waiting).getByRole('button', { name: 'Нет в базе клиники' }))
  const panel = await screen.findByRole('complementary', { name: 'Вопрос пациента' })
  expect(await within(panel).findByText('Передано сотрудникам: просит скидку или торгуется.')).toBeInTheDocument()
})

test('пауза ИИ в чате (V467): «▶ Вернуть боту» у переданного вопроса, «⏸ Остановить ИИ» — «ИИ молчит до …»; без ИИ в боте кнопок нет', async () => {
  window.location.hash = '/patients'
  let q: Question = {
    id: 9, channel: 'TELEGRAM', files: [], status: 'NEW', text: 'Позовите администратора', createdAt: '2026-11-03T05:00:00Z', aiOutcome: 'HANDOFF',
    aiReason: 'HUMAN',
  }
  const calls: string[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patients/recent', () => HttpResponse.json([])),
    http.get('*/api/patient-questions/new-count', () => HttpResponse.json({ count: 1 })),
    http.get('*/api/patient-questions', ({ request }) => {
      const done = new URL(request.url).searchParams.get('done') === 'true'
      return HttpResponse.json({ questions: done ? [] : [q], ai: true, aiAvailable: true, botAi: true } satisfies Schemas['QuestionControllerQuestionList'])
    }),
    http.get('*/api/patient-questions/:id', () => HttpResponse.json(q)),
    http.post('*/api/patient-questions/:id/ai-pause', () => {
      calls.push('pause')
      q = { ...q, aiPausedUntil: '2026-11-04T05:00:00Z' }
      return HttpResponse.json(q)
    }),
    http.delete('*/api/patient-questions/:id/ai-pause', () => {
      calls.push('resume')
      q = { ...q, aiPausedUntil: undefined }
      return HttpResponse.json(q)
    }),
  )
  renderApp()
  await userEvent.click(await findSub(/Вопросы/))
  const waiting = await screen.findByRole('list', { name: 'Вопросы пациентов' })
  await userEvent.click(within(waiting).getByRole('button', { name: 'Нет в базе клиники' }))
  const panel = await screen.findByRole('complementary', { name: 'Вопрос пациента' })
  await userEvent.click(await within(panel).findByRole('button', { name: '⏸ Остановить ИИ в этом чате' }))
  expect(await within(panel).findByText(/ИИ молчит в этом чате до/)).toBeInTheDocument()
  await userEvent.click(within(panel).getByRole('button', { name: '▶ Вернуть боту' }))
  await waitForSlow(() => expect(within(panel).queryByText(/ИИ молчит в этом чате до/)).not.toBeInTheDocument())
  // Переданный вопрос ещё ждёт ответа — его можно вернуть боту и без паузы
  expect(within(panel).getByRole('button', { name: '▶ Вернуть боту' })).toBeInTheDocument()
  expect(calls).toEqual(['pause', 'resume'])
})

test('«Вопросы»: «Взять себе», фильтры «Мои» и «Без ответственного»', async () => {
  window.location.hash = '/patients'
  let questions: Question[] = [
    { ...fromCard, assigneeId: 9, assigneeName: 'Жылдыз', mine: false },
    stranger,
  ]
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patients/recent', () => HttpResponse.json([])),
    http.get('*/api/patient-questions/new-count', () => HttpResponse.json({ count: 2 })),
    http.get('*/api/patient-questions', () =>
      HttpResponse.json({ questions, ai: false, aiAvailable: false, botAi: false } satisfies Schemas['QuestionControllerQuestionList'])),
    http.get('*/api/patient-questions/:id', ({ params }) => HttpResponse.json(questions.find((q) => q.id === Number(params.id)))),
    http.post('*/api/patient-questions/:id/assign', ({ params }) => {
      questions = questions.map((q) => (q.id === Number(params.id) ? { ...q, assigneeId: 1, assigneeName: 'Вы', mine: true } : q))
      return HttpResponse.json(questions.find((q) => q.id === Number(params.id)))
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await findSub('Вопросы: 2 без ответа'))
  const list = await screen.findByRole('list', { name: 'Вопросы пациентов' })
  expect(list).toHaveTextContent('Ведёт Жылдыз')
  // «Без ответственного» — только незнакомец; «Мои» — пока никого
  await user.click(screen.getByRole('button', { name: 'Без ответственного' }))
  expect(screen.getByRole('list', { name: 'Вопросы пациентов' })).not.toHaveTextContent('Айгуль Т.')
  expect(screen.getByRole('list', { name: 'Вопросы пациентов' })).toHaveTextContent('Вы работаете в субботу?')
  await user.click(screen.getByRole('button', { name: 'Мои' }))
  expect(await screen.findByText('У вас нет вопросов')).toBeInTheDocument()
  // Берём вопрос незнакомца себе — он появляется в «Мои»
  await user.click(screen.getByRole('button', { name: 'Все' }))
  await user.click(await screen.findByText('Вы работаете в субботу?'))
  await user.click(await screen.findByRole('button', { name: 'Взять себе' }))
  await user.click(screen.getByRole('button', { name: 'Мои' }))
  expect(await screen.findByRole('list', { name: 'Вопросы пациентов' })).toHaveTextContent('Вы работаете в субботу?')
})
