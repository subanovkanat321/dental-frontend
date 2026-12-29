import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp, medTab, openMedicalTab } from '../test/fixtures'
import { choose } from '../test/select'
import { server } from '../test/server'
import { canalCountKy, planCanalsDefault } from './canals'
import { CanalsEditor } from './CanalsEditor'

type Step = Schemas['TreatmentStepView']
type Template = Schemas['PlanTemplatesView']

/**
 * Число каналов в плане лечения (V335 бэкенда, обращение врача): у лечения каналов — «17 · 3 канала ▾» на зуб, по умолчанию
 * по карте зуба или по типу зуба; цена «за один канал» — подсказка × каналов (итог ставит сервер). Пациент вымышленный.
 */
const CANALS: Template = {
  id: 9, title: 'Лечение каналов (1 зуб)', shared: true, editable: false, usesTeeth: true, steps: [
    { title: 'Снимок зуба', serviceTypeId: 6, serviceName: 'Снимок зуба', priceSom: 250, stage: 1, perTooth: true, canalWork: false, perCanal: false },
    { title: 'Лечение каналов', serviceTypeId: 7, serviceName: 'Лечение каналов', priceSom: 2000, stage: 1, perTooth: true, canalWork: true, perCanal: true },
    { title: 'Постоянная пломба', stage: 2, perTooth: true, canalWork: false, perCanal: false },
    { title: 'Контрольный снимок', serviceTypeId: 6, serviceName: 'Снимок зуба', priceSom: 250, stage: 2, perTooth: true, canalWork: false, perCanal: false },
  ],
}

function backend(teeth: Schemas['ToothView'][] = []) {
  let plan: Step[] = [
    { id: 1, tooth: 36, title: 'Лечение каналов', priceSom: 6000, stage: 1, serviceTypeId: 7, canals: 3, canalPriceSom: 2000 },
  ]
  const sent: Record<string, unknown>[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', () => HttpResponse.json([])),
    http.get('*/api/patients/recent', () => HttpResponse.json([{ id: 2, fullName: 'Айгуль Т.', phone: '996700333444' }])),
    http.get('*/api/appointments/by-patient/2', () => HttpResponse.json({
      patient: { id: 2, fullName: 'Айгуль Т.', phone: '996700333444' }, done: 1, noShow: 0, cancelled: 0, upcoming: [], past: [],
    })),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/patients/2/teeth', () => HttpResponse.json(teeth)),
    http.get('*/api/patients/2/files', () => HttpResponse.json([])),
    http.get('*/api/patients/2/notes', () => HttpResponse.json([])),
    http.get('*/api/service-types', () => HttpResponse.json([
      { id: 6, name: 'Снимок зуба', durationMinutes: 15, active: true, priceSom: 250 },
      { id: 7, name: 'Лечение каналов', durationMinutes: 90, active: true, priceSom: 2000, priceUnit: 'за один канал', perCanal: true, canalWork: true },
    ] satisfies Schemas['ServiceTypeView'][])),
    http.get('*/api/patients/2/plan', () => HttpResponse.json(plan)),
    http.get('*/api/plan-templates', () => HttpResponse.json([CANALS])),
    http.post('*/api/patients/2/plan/templates/:id', async ({ request }) => {
      const body = (await request.json()) as Schemas['PlanTemplatesApply']
      sent.push({ apply: body })
      const n = body.canals?.['17'] ?? 3
      plan = [...plan, { id: 2, tooth: 17, title: 'Лечение каналов', priceSom: 2000 * n, stage: 1, serviceTypeId: 7, canals: n, canalPriceSom: 2000 }]
      return HttpResponse.json(plan)
    }),
    http.put('*/api/patients/2/plan/:id', async ({ request }) => {
      const body = (await request.json()) as Schemas['ChartControllerStep']
      sent.push({ put: body })
      return HttpResponse.json(plan)
    }),
  )
  return sent
}

async function openPlan() {
  window.location.hash = '/patients'
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Айгуль Т.' }))
  await openMedicalTab()
  await screen.findByRole('heading', { name: 'Медкарта · Айгуль Т.' })
  await medTab('План лечения')
  return screen.findByRole('list', { name: 'Этапы лечения' })
}

afterEach(() => {
  window.location.hash = ''
})

test('каналов по умолчанию: по карте зуба, иначе по типу зуба (17 → 3, 36 → 3, 14 → 2, 11 → 1); по-кыргызски «3 канал»', () => {
  expect([17, 36, 14, 24, 15, 11, 55].map((n) => planCanalsDefault(n))).toEqual([3, 3, 2, 2, 1, 1, 3])
  expect(planCanalsDefault(46, [{ name: 'МВ' }, { name: 'МЛ' }, { name: 'Д' }, { name: 'Д2' }])).toBe(4)
  expect(planCanalsDefault(46, [])).toBe(3)
  expect(canalCountKy(3).replace('\u00a0', ' ')).toBe('3 канал')
})

test('шаблон «Лечение каналов» на 17: «17 · 3 канала ▾», врач ставит 2 — каналы уходят на сервер, подсказка × каналов', async () => {
  const sent = backend()
  const list = await openPlan()
  // Этап в плане — «36 · Лечение каналов · 3 канала × 2 000 сом»
  expect(list).toHaveTextContent(/Лечение каналов · 3[\s\u00a0]канала × 2[\s\u00a0]000 сом/)

  await userEvent.click(screen.getByRole('button', { name: '📄 Из шаблона' }))
  const sheet = await screen.findByRole('dialog', { name: 'Шаблон плана' })
  await userEvent.click(await within(sheet).findByRole('button', { name: /Лечение каналов \(1 зуб\)/ }))
  const form = within(sheet).getByRole('form', { name: 'Применить шаблон «Лечение каналов (1 зуб)»' })
  expect(form).toHaveTextContent(/2[\s\u00a0]000 сом за канал/)
  await userEvent.type(within(form).getByLabelText('Зубы для шаблона'), '17')
  const canals = within(form).getByRole('combobox', { name: 'Каналов: зуб 17' })
  expect(canals).toHaveTextContent(/17 · 3[\s\u00a0]канала/)
  // 250 + 2 000 × 3 + 250
  expect(form).toHaveTextContent(/Примерно 6[\s\u00a0]500 сом/)
  await choose(canals, '17 · 2')
  expect(form).toHaveTextContent(/Примерно 4[\s\u00a0]500 сом/)
  await userEvent.click(within(form).getByRole('button', { name: 'Добавить в план' }))
  expect(sent).toContainEqual({ apply: expect.objectContaining({ teeth: [17], canals: { 17: 2 } }) })
  expect(await within(list).findByText(/2[\s\u00a0]канала/)).toBeInTheDocument()
})

test('каналы на карте зуба — число по карте', async () => {
  backend([{ number: 17, state: 'TREATING', surfaces: [], canals: [{ name: 'МВ' }, { name: 'МВ2' }, { name: 'ДВ' }, { name: 'Н' }] }])
  await openPlan()
  await userEvent.click(screen.getByRole('button', { name: '📄 Из шаблона' }))
  const sheet = await screen.findByRole('dialog', { name: 'Шаблон плана' })
  await userEvent.click(await within(sheet).findByRole('button', { name: /Лечение каналов \(1 зуб\)/ }))
  await userEvent.type(within(sheet).getByLabelText('Зубы для шаблона'), '17')
  expect(within(sheet).getByRole('combobox', { name: 'Каналов: зуб 17' })).toHaveTextContent(/17 · 4[\s\u00a0]канала/)
})

test('ориентир канала свёрнут: «＋ ориентир» раскрывает поле, заполненный виден сразу', async () => {
  render(<CanalsEditor number={26} endo="NONE" onEndo={() => {}} expanded value={[{ name: 'МВ', mm: '', file: '', ref: 'щёчный бугор' }, { name: 'ДВ', mm: '', file: '', ref: '' }]}
    onChange={() => {}} />)
  expect(screen.getByLabelText('Ориентир МВ')).not.toHaveClass('collapsed')
  expect(screen.queryByRole('button', { name: 'Добавить ориентир МВ' })).not.toBeInTheDocument()
  expect(screen.getByLabelText('Ориентир ДВ')).toHaveClass('collapsed')
  await userEvent.click(screen.getByRole('button', { name: 'Добавить ориентир ДВ' }))
  expect(screen.getByLabelText('Ориентир ДВ')).not.toHaveClass('collapsed')
  expect(screen.getByLabelText('Ориентир ДВ')).toHaveAttribute('placeholder', 'Ориентир, напр. щёчный бугор')
})

test('этап про каналы узнаётся и по диагнозу: «Лечение пульпита», «Периодонтит», «Эндодонтия» — без слова «канал»', async () => {
  const { CANAL_WORK } = await import('./canals')
  for (const t of ['Лечение каналов', 'Лечение пульпита', 'Лечение периодонтита', 'Эндодонтическое лечение', 'Депульпирование', 'Пломбирование корневых каналов', 'Распломбировка'])
    expect(CANAL_WORK.test(t), t).toBe(true)
  for (const t of ['Лечение кариеса', 'Удаление зуба', 'Резекция верхушки корня']) expect(CANAL_WORK.test(t), t).toBe(false)
})
