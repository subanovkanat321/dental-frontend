import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp, medTab, openMedicalTab } from '../test/fixtures'
import { sheetRoute } from '../test/planSheet'
import { server } from '../test/server'

type Step = Schemas['TreatmentStepView']

/**
 * Печать плана: рисунок обеих челюстей с состоянием и работами, «По этапам / По зубам», «С ценами» — вид и цены просим у
 * сервера (GET …/plan/sheet), лист рисуем из его ответа. Пациент вымышленный.
 */
const PLAN: Step[] = [
  { id: 1, tooth: 46, title: 'Имплантация', priceSom: 40000, stage: 1, doctorName: 'Дастан Т.', dueOn: '2026-01-10', overdue: true },
  { id: 2, tooth: 36, title: 'Пломба', priceSom: 4000, stage: 1 },
  { id: 3, tooth: 46, title: 'Коронка', priceSom: 15000, stage: 2 },
  { id: 4, title: 'Профчистка', priceSom: 2500, stage: 2, doneAt: '2026-10-20T05:00:00Z' },
]

/** `asked` — какой лист просили у сервера: вид, цены, язык */
function backend() {
  const asked: string[] = []
  const patient = { id: 2, fullName: 'Айгуль Т.', phone: '996700333444', telegram: false }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', () => HttpResponse.json([])),
    http.get('*/api/patients/recent', () => HttpResponse.json([patient])),
    http.get('*/api/appointments/by-patient/2', () => HttpResponse.json({ patient, done: 1, noShow: 0, cancelled: 0, upcoming: [], past: [] })),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/patients/2/teeth', () => HttpResponse.json([
      { number: 36, state: 'CARIES' }, { number: 46, state: 'MISSING' }, { number: 16, state: 'CROWN' },
    ] satisfies Schemas['ToothView'][])),
    http.get('*/api/patients/2/files', () => HttpResponse.json([])),
    http.get('*/api/patients/2/plan', () => HttpResponse.json(PLAN)),
    http.get('*/api/service-types', () => HttpResponse.json([])),
    http.get('*/api/patients/2/plan/offers', () => HttpResponse.json([])),
    sheetRoute(() => PLAN, {}, asked),
  )
  return asked
}

beforeEach(() => {
  vi.spyOn(window, 'print').mockImplementation(() => {})
  vi.spyOn(window, 'open').mockImplementation(() => null)
})
afterEach(() => {
  vi.restoreAllMocks()
  window.location.hash = ''
})

async function openPrint() {
  window.location.hash = '/patients'
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Айгуль Т.' }))
  await openMedicalTab()
  await screen.findByRole('heading', { name: 'Медкарта · Айгуль Т.' })
  await medTab('План лечения')
  await userEvent.click(await screen.findByRole('button', { name: 'Печать: план лечения' }))
  return screen.findByRole('dialog', { name: 'Печать: План лечения' })
}

test('лист плана: обе челюсти, на зубах — что сейчас и что сделаем, номера цветом работы, легенда; вид «По зубам»', async () => {
  const asked = backend()
  const sheet = await openPrint()
  const chart = await within(sheet).findByRole('region', { name: 'Зубы в плане' })
  expect(within(chart).getByRole('group', { name: 'Верхняя челюсть' })).toBeInTheDocument()
  expect(within(chart).getByRole('group', { name: 'Нижняя челюсть' })).toBeInTheDocument()
  expect(await within(chart).findByLabelText('36 · кариес · Пломба')).toHaveClass('planned')
  expect(within(chart).getByLabelText('46 · нет зуба · Имплант · Коронка')).toHaveClass('planned')
  // Стоит коронка, в плане её нет — просто зуб с коронкой
  expect(within(chart).getByLabelText('16 · коронка')).not.toHaveClass('planned')
  // Легенда — сразу с номерами: что с какими зубами делаем
  expect(within(chart).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Пломба36', 'Коронка46', 'Имплант46'])

  const titles = (name: string) => within(within(sheet).getByRole('region', { name })).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
  expect(titles('Лечение по этапам')).toEqual(['Этап 1', 'Этап 2', 'Уже сделано'])
  await userEvent.click(within(sheet).getByRole('button', { name: 'По зубам' }))
  await within(sheet).findByRole('region', { name: 'Лечение по зубам' })
  expect(titles('Лечение по зубам')).toEqual(['Зуб 36', 'Зуб 46', 'Уже сделано'])
  expect(asked).toEqual(['STAGES true ru', 'TEETH true ru'])
})

test('«С ценами» снять — просим у сервера лист без цен; лист — только печать, отправка — одной кнопкой под планом', async () => {
  const asked = backend()
  const sheet = await openPrint()
  expect(await within(sheet).findByRole('region', { name: 'Итого' })).toHaveTextContent(/Итого 61[\s ]500 сом/)
  await userEvent.click(within(sheet).getByRole('checkbox', { name: 'С ценами' }))
  await waitFor(() => expect(within(sheet).queryByRole('region', { name: 'Итого' })).not.toBeInTheDocument())
  expect(asked.at(-1)).toBe('STAGES false ru')
  expect(sheet).not.toHaveTextContent('сом')
  // Прежние «📤 Пациенту» и «📷 Отправить листом» — теперь в «📤 Отправить план пациенту» (2026-12-10)
  expect(within(sheet).queryByRole('button', { name: '📤 Пациенту' })).not.toBeInTheDocument()
  expect(within(sheet).queryByRole('button', { name: 'Отправить листом: план лечения' })).not.toBeInTheDocument()
})
