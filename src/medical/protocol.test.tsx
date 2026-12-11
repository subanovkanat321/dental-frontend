import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { appointment, me } from '../test/fixtures'
import { server } from '../test/server'
import { VisitNote } from '../schedule/VisitNote'
import { ProtocolsBox } from '../platform/ProtocolsBox'
import { PROTOCOL_DISCLAIMER } from './protocols'

// Вымышленный пациент; протокол — тестовый текст, не медицинский
const visit = appointment(20, 1, '10:00', 'Бакыт Тестов', { status: 'DONE', patient: { id: 7, fullName: 'Бакыт Тестов', phone: '996555000777', telegram: false } })

const view = (check?: Schemas['TreatmentProtocolsCheck']): Schemas['TreatmentProtocolsView'] => ({
  id: 'test-pulpitis', title: 'Тест: пульпит', codes: ['K04.0'], usesTeeth: true, check,
  source: { title: 'Тестовый источник', publisher: 'Тест', year: 2024, url: 'https://example.org/test' },
  sections: [
    { kind: 'EXAM', title: 'Обследование', items: [{ text: 'Тестовый осмотр', ref: '2.1' }] },
    { kind: 'TREATMENT', title: 'Лечение по этапам', items: [{ text: 'Тестовый этап', ref: '3.1', stage: 1 }] },
  ],
  plan: [{ title: 'Тест: снимок', stage: 1, perTooth: true, serviceName: 'Снимок', priceSom: 500 }],
})

const summary: Schemas['TreatmentProtocolsSummary'] = { id: 'test-pulpitis', title: 'Тест: пульпит', codes: ['K04.0'], sourceTitle: 'Тестовый источник', sourceYear: 2024 }

function renderWith(node: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}>{node}</QueryClientProvider>)
}

function note() {
  server.use(
    http.get('*/api/appointments/:id/note', () => HttpResponse.json({
      editable: true, sectionsOn: true,
      sections: { diagnosisCodes: [{ code: 'K04.0', title: 'Пульпит', tooth: 36 }, { code: 'K05.0', title: 'Острый гингивит' }] },
    } satisfies Schemas['ChartControllerNoteView'])),
    http.get('*/api/patients/:id/notes', () => HttpResponse.json([] satisfies Schemas['VisitNoteView'][])),
  )
}

test('«📋 Протокол» — только у диагноза с проверенным протоколом; лист: источник, проверка, подпись; «Сделать планом» — с зубом', async () => {
  note()
  const applied: Schemas['PlanTemplatesApply'][] = []
  server.use(
    // Сервер отдаёт клинике только проверенные врачом — у K05.0 протокола нет
    http.get('*/api/protocols', () => HttpResponse.json([{ ...summary, check: { doctorName: 'Тестов Т. Т.', checkedOn: '2026-12-10', due: false } }])),
    http.get('*/api/protocols/:id', () => HttpResponse.json(view({ doctorName: 'Тестов Т. Т.', checkedOn: '2026-12-10', due: false }))),
    http.post('*/api/patients/:pid/plan/protocols/:id', async ({ request }) => {
      applied.push(await request.json() as Schemas['PlanTemplatesApply'])
      return HttpResponse.json([] satisfies Schemas['TreatmentStepView'][])
    }),
  )
  const user = userEvent.setup()
  renderWith(<VisitNote appointment={visit} me={me} />)
  const chips = await screen.findByRole('list', { name: 'Диагнозы МКБ-10' })
  await user.click(await within(chips).findByRole('button', { name: 'Протокол лечения K04.0' }))
  expect(within(chips).queryByRole('button', { name: 'Протокол лечения K05.0' })).toBeNull()
  const sheet = await screen.findByRole('dialog', { name: 'Протокол: Тест: пульпит' })
  expect(sheet).toHaveTextContent('Обследование')
  expect(sheet).toHaveTextContent('Этап 1Тестовый этап п. 3.1')
  expect(within(sheet).getByRole('link', { name: 'Тестовый источник' })).toHaveAttribute('href', 'https://example.org/test')
  expect(sheet).toHaveTextContent('Проверил врач: Тестов Т. Т., 10.12.2026')
  expect(within(sheet).getByRole('note')).toHaveTextContent(PROTOCOL_DISCLAIMER)
  expect(within(sheet).getByRole('textbox', { name: 'Зубы для плана' })).toHaveValue('36')
  await user.click(within(sheet).getByRole('button', { name: 'Сделать планом' }))
  expect(await within(sheet).findByRole('status')).toHaveTextContent('Этапы добавлены в «План лечения»')
  expect(applied).toEqual([{ teeth: [36] }])
})

test('нет проверенных протоколов — ссылок нет', async () => {
  note()
  renderWith(<VisitNote appointment={visit} me={me} />)
  const chips = await screen.findByRole('list', { name: 'Диагнозы МКБ-10' })
  expect(within(chips).queryByRole('button', { name: /Протокол лечения/ })).toBeNull()
})

test('«Платформа → Настройки → Протоколы»: черновик — отметить «Проверено врачом» с ФИО и датой', async () => {
  const puts: Schemas['TreatmentProtocolsCheckFields'][] = []
  server.use(
    http.get('*/api/platform/protocols', () => HttpResponse.json([summary])),
    http.get('*/api/platform/protocols/:id', () => HttpResponse.json({ ...view(), reviewNote: 'Черновик: тестовая заметка, что сверить' })),
    http.put('*/api/platform/protocols/:id/check', async ({ request }) => {
      const body = await request.json() as Schemas['TreatmentProtocolsCheckFields']
      puts.push(body)
      return HttpResponse.json(view({ doctorName: body.doctorName!, checkedOn: body.checkedOn!, due: false }))
    }),
  )
  const user = userEvent.setup()
  renderWith(<ProtocolsBox />)
  expect(await screen.findByText('Ждут проверки врачом: 1 — клиники их не видят')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Тест: пульпит' }))
  const sheet = await screen.findByRole('dialog', { name: 'Проверка протокола: Тест: пульпит' })
  expect(sheet).toHaveTextContent('Проверено врачом: нет — клиники этот протокол не видят')
  expect(within(sheet).getByText('Черновик: тестовая заметка, что сверить')).toBeInTheDocument()
  expect(within(sheet).getByRole('note')).toHaveTextContent(PROTOCOL_DISCLAIMER)
  const submit = within(sheet).getByRole('button', { name: /Проверено врачом — показать клиникам/ })
  expect(submit).toBeDisabled()
  await user.type(within(sheet).getByRole('textbox', { name: 'Кто проверил (ФИО врача)' }), 'Тестова А. Б.')
  fireEvent.change(within(sheet).getByLabelText('Дата проверки'), { target: { value: '2026-11-10' } })
  await user.click(submit)
  expect(await within(sheet).findByText('Проверил врач: Тестова А. Б., 10.11.2026')).toBeInTheDocument()
  expect(puts).toEqual([{ doctorName: 'Тестова А. Б.', checkedOn: '2026-11-10' }])
  expect(within(sheet).queryByText('Черновик: тестовая заметка, что сверить')).not.toBeInTheDocument()
  expect(within(sheet).getByRole('button', { name: 'Снять отметку' })).toBeInTheDocument()
})
