import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { choicesOf, commonPercent, scheduleOf, termsOf, workKind } from './estimate'
import { PlanEstimate } from './PlanEstimate'

/** «Смета» плана: выбор материала, скидка и платежи одним окном. Пациент вымышленный. */

type Step = Schemas['TreatmentStepView']
type Service = Schemas['ServiceTypeView']

const service = (id: number, name: string, priceSom: number, active = true): Service => ({ id, name, priceSom, active, durationMinutes: 60 })
const CROWN = service(10, 'Коронка металлокерамика', 12000)
const ZIRCON = service(11, 'Коронка циркониевая', 18000)
const services = [CROWN, ZIRCON, service(12, 'Снятие коронки', 800), service(13, 'Коронка на имплант', 30000), service(14, 'Коронка пластмассовая', 3000, false), service(15, 'Лечение кариеса', 4000)]
const step = (id: number, over: Partial<Step>): Step => ({ id, stage: 1, overdue: false, ...over })
const steps = [
  step(1, { tooth: 16, title: CROWN.name, serviceTypeId: 10, priceSom: 12000 }),
  step(2, { tooth: 46, title: CROWN.name, serviceTypeId: 10, priceSom: 12000 }),
  step(3, { tooth: 36, title: 'Лечение кариеса', serviceTypeId: 15, priceSom: 4000 }),
]

test('вид работы: снятие — не выбор, коронка на имплант и временная — отдельно от обычной', () => {
  expect(workKind('Коронка циркониевая')).toBe('корон')
  expect(workKind('Коронка на имплант')).toBe('корон на импланте')
  expect(workKind('Временная коронка')).toBe('корон временная')
  expect(workKind('Имплант Osstem')).toBe('имплант')
  expect(workKind('Снятие коронки')).toBeNull()
  expect(workKind('Чистка')).toBeNull()
})

test('выбор: одинаковые коронки — одной строкой, только действующие услуги того же вида, дешёвые первыми', () => {
  const choices = choicesOf(steps, services)
  expect(choices).toHaveLength(1)
  expect(choices[0]!.steps.map((s) => s.tooth)).toEqual([16, 46])
  expect(choices[0]!.options.map((s) => s.id)).toEqual([10, 11])
  // Сделанное и лечение по каналам не меняем; одна услуга в прайсе — выбирать не из чего
  expect(choicesOf([step(4, { ...steps[0], doneAt: '2026-11-01T04:00:00Z' })], services)).toEqual([])
  expect(choicesOf(steps, [CROWN])).toEqual([])
})

test.each([[29700, 40, 6], [1000, 30, 12], [100, 50, 12], [81250, 0, 5], [500000, 80, 1]])('график на %i сом (%i %%, %i мес.) сходится до сома, без нулевых платежей', (total, deposit, months) => {
  const rows = scheduleOf(total, { deposit, months }, '2026-11-11')
  if (rows.length) expect(rows.reduce((sum, r) => sum + Number(r.amount), 0)).toBe(total)
  for (const r of rows) expect(Number(r.amount)).toBeGreaterThan(0)
  expect(new Set(rows.map((r) => r.dueOn)).size).toBe(rows.length)
})

test('скидка у всех одна — ползунок на ней; разные — не выдумываем', () => {
  expect(commonPercent(steps)).toBe(0)
  expect(commonPercent(steps.map((s) => ({ ...s, discountPercent: 10, discountSom: s.priceSom! / 10 })))).toBe(10)
  expect(commonPercent([{ ...steps[0]!, discountPercent: 10, discountSom: 1200 }, steps[1]!])).toBeNull()
  expect(termsOf({ installments: [], totalSom: 0, planSom: 0, receivedSom: 0 }).months).toBe(0)
})

function show(schedule: Partial<Schemas['PlanInstallmentsSchedule']> = {}, policy: Schemas['DiscountPoliciesPolicy'] = { canGive: true, myMaxPercent: 20 } as Schemas['DiscountPoliciesPolicy'], failSchedule = false) {
  const sent: { what: string; body: unknown }[] = []
  let now = steps
  const net = (s: Step, percent?: number) => (percent ? { ...s, discountPercent: percent, discountSom: s.priceSom! * percent / 100, netSom: s.priceSom! * (1 - percent / 100) } : s)
  server.use(
    http.get('*/api/patients/2/plan/installments', () => HttpResponse.json({ installments: [], totalSom: 0, planSom: 28000, receivedSom: 0, ...schedule })),
    http.put('*/api/patients/2/plan/discount', async ({ request }) => {
      const body = (await request.json()) as { discount?: { percent?: number } }
      sent.push({ what: 'discount', body })
      now = now.map((s) => net(s, body.discount?.percent))
      return HttpResponse.json(now)
    }),
    http.put('*/api/patients/2/plan/installments', async ({ request }) => {
      sent.push({ what: 'schedule', body: await request.json() })
      return failSchedule ? HttpResponse.json({ status: 422, title: 'Нельзя', detail: 'График не сошёлся' }, { status: 422 })
        : HttpResponse.json({ installments: [], totalSom: 0, planSom: 0, receivedSom: 0 })
    }),
    http.put('*/api/patients/2/plan/:id', async ({ request, params }) => {
      const body = (await request.json()) as { serviceTypeId: number; priceSom: number; title: string }
      sent.push({ what: `step ${String(params.id)}`, body })
      now = now.map((s) => (s.id === Number(params.id) ? { ...s, title: body.title, serviceTypeId: body.serviceTypeId, priceSom: body.priceSom } : s))
      return HttpResponse.json(now)
    }),
  )
  const onSaved = vi.fn()
  const onClose = vi.fn()
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <PlanEstimate patientId={2} patientName="Айгуль Вымышленная" steps={steps} services={services} policy={policy} onSaved={onSaved} onClose={onClose} />
  </QueryClientProvider>)
  return { sent, onSaved, onClose }
}

test('цирконий на обе коронки, скидка 10 % и три платежа: итог сразу на листе, на сервер — этапы, скидка, график', async () => {
  const { sent, onSaved, onClose } = show()
  const save = await screen.findByRole('button', { name: 'Сохранить в план' })
  expect(save).toBeDisabled()
  const zircon = screen.getByRole('radio', { name: /Коронка циркониевая/ })
  expect(zircon.closest('label')).toHaveTextContent(/\+12\s000 сом/)
  await userEvent.click(zircon)
  fireEvent.change(screen.getByRole('slider', { name: 'Скидка' }), { target: { value: '10' } })
  fireEvent.change(screen.getByRole('slider', { name: 'Платежей после первого' }), { target: { value: '2' } })
  // (18 000 × 2 + 4 000) − 10 % = 36 000
  expect(screen.getByText('Итого', { selector: 'dt' }).nextElementSibling).toHaveTextContent(/36\s000 сом/)
  expect(within(screen.getByRole('region', { name: 'График платежей' })).getAllByRole('listitem')).toHaveLength(3)
  await userEvent.click(save)
  await waitFor(() => expect(onClose).toHaveBeenCalled())
  expect(sent.map((s) => s.what)).toEqual(['step 1', 'step 2', 'discount', 'schedule'])
  expect(sent[0]!.body).toMatchObject({ tooth: 16, serviceTypeId: 11, priceSom: 18000, done: false })
  const plan = (sent[3]!.body as { installments: { amountSom: number }[] }).installments
  expect(plan.reduce((sum, i) => sum + i.amountSom, 0)).toBe(36000)
  expect(onSaved).toHaveBeenCalledTimes(1)
})

test('график не сохранился — ошибка видна, окно открыто, а уже сохранённые этапы показаны в плане', async () => {
  const { onSaved, onClose } = show({}, undefined, true)
  await userEvent.click(await screen.findByRole('radio', { name: /Коронка циркониевая/ }))
  fireEvent.change(screen.getByRole('slider', { name: 'Платежей после первого' }), { target: { value: '2' } })
  await userEvent.click(screen.getByRole('button', { name: 'Сохранить в план' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('График не сошёлся')
  expect(onSaved).toHaveBeenCalledTimes(1)
  expect(onClose).not.toHaveBeenCalled()
})

test('скидку давать нельзя — ползунка нет; по графику уже платят — его не трогаем', async () => {
  const { sent, onClose } = show({ totalSom: 28000, installments: [
    { id: 1, number: 1, dueOn: '2026-11-01', amountSom: 14000, status: 'PAID', paidSom: 14000, manual: false },
    { id: 2, number: 2, dueOn: '2026-12-01', amountSom: 14000, status: 'DUE', paidSom: 0, manual: false },
  ] }, { canGive: false } as Schemas['DiscountPoliciesPolicy'])
  expect(await screen.findByText(/По графику платежей уже платят/)).toBeInTheDocument()
  expect(screen.queryByRole('slider')).toBeNull()
  await userEvent.click(screen.getByRole('radio', { name: /Коронка циркониевая/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Сохранить в план' }))
  await waitFor(() => expect(onClose).toHaveBeenCalled())
  expect(sent.map((s) => s.what)).toEqual(['step 1', 'step 2'])
})
