import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { appointment, me } from '../test/fixtures'
import { server } from '../test/server'
import { VisitNote } from '../schedule/VisitNote'
import { ProtocolsPage } from '../settings/ProtocolsPage'
import { PROTOCOL_DISCLAIMER } from './protocols'

// Вымышленный пациент; протокол — тестовый текст, не медицинский
const visit = appointment(20, 1, '10:00', 'Бакыт Тестов', { status: 'DONE', patient: { id: 7, fullName: 'Бакыт Тестов', phone: '996555000777', telegram: false } })

const view: Schemas['TreatmentProtocolsView'] = {
  id: 'test-pulpitis', title: 'Тест: пульпит', codes: ['K04.0'], usesTeeth: true,
  sources: [{ title: 'Тестовый источник', publisher: 'Тест, приказ № 1', year: 2024, url: 'https://example.org/test' }],
  sections: [
    { kind: 'EXAM', title: 'Обследование', items: [{ text: 'Тестовый осмотр', ref: 'п. 2.1' }] },
    { kind: 'TREATMENT', title: 'Лечение по этапам', items: [{ text: 'Тестовый этап', ref: 'п. 3.1', stage: 1 }] },
  ],
  plan: [{ title: 'Тест: снимок', stage: 1, perTooth: true, serviceName: 'Снимок', priceSom: 500 }],
}

const summary: Schemas['TreatmentProtocolsSummary'] = { id: 'test-pulpitis', title: 'Тест: пульпит', codes: ['K04.0'], sourcePublisher: 'Тест, приказ № 1' }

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

test('«📋 Протокол» — у диагноза с протоколом: место в источнике, ссылка, оговорка; «Сделать планом» — с зубом, без отметок', async () => {
  note()
  const applied: Schemas['PlanTemplatesApply'][] = []
  server.use(
    // У K05.0 протокола нет
    http.get('*/api/protocols', () => HttpResponse.json([summary])),
    http.get('*/api/protocols/:id', () => HttpResponse.json(view)),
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
  expect(sheet).toHaveTextContent('Тест, приказ № 1')
  expect(within(chips).getByRole('button', { name: 'Протокол лечения K04.0' })).toHaveTextContent(/^📋 Протокол$/)
  expect(within(sheet).getByRole('note')).toHaveTextContent(PROTOCOL_DISCLAIMER)
  expect(within(sheet).getByRole('textbox', { name: 'Зубы для плана' })).toHaveValue('36')
  await user.click(within(sheet).getByRole('button', { name: 'Сделать планом' }))
  expect(await within(sheet).findByRole('status')).toHaveTextContent('Этапы добавлены в «План лечения»')
  expect(applied).toEqual([{ teeth: [36] }])
})

test('нет протоколов — ссылок нет', async () => {
  note()
  renderWith(<VisitNote appointment={visit} me={me} />)
  const chips = await screen.findByRole('list', { name: 'Диагнозы МКБ-10' })
  expect(within(chips).queryByRole('button', { name: /Протокол лечения/ })).toBeNull()
})

test('«Настройки → Протоколы лечения»: памятки с кодами и тем, кто утвердил источник; отметок нет', async () => {
  server.use(
    http.get('*/api/protocols', () => HttpResponse.json([summary, { ...summary, id: 'test-caries', title: 'Тест: кариес', codes: ['K02.1'] }])),
    http.get('*/api/protocols/:id', () => HttpResponse.json(view)),
  )
  const user = userEvent.setup()
  renderWith(<ProtocolsPage onBack={() => {}} />)
  const rows = within(await screen.findByRole('list')).getAllByRole('listitem')
  expect(rows.map((li) => li.querySelector('strong')?.textContent)).toEqual(['Тест: пульпит', 'Тест: кариес'])
  expect(rows[1]).toHaveTextContent('K02.1')
  expect(rows[1]).toHaveTextContent('Тест, приказ № 1')
  expect(screen.queryByText(/проверен/i)).toBeNull()
  // Без пациента плана нет: памятку просто читают
  await user.click(within(rows[0]!).getByRole('button'))
  const sheet = await screen.findByRole('dialog', { name: 'Протокол: Тест: пульпит' })
  expect(within(sheet).getByRole('note')).toHaveTextContent(PROTOCOL_DISCLAIMER)
  expect(within(sheet).queryByRole('button', { name: 'Сделать планом' })).toBeNull()
})
