import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { appointment, me, medTab, openMedicalTab, renderApp } from '../test/fixtures'
import { server } from '../test/server'

type Step = Schemas['TreatmentStepView']

/**
 * Галочка «сделано» в плане (2026-12-10, «после выполнения плана сразу включать стоимость»): сервер кладёт цену этапа в
 * счёт сегодняшнего приёма и возвращает doneAppointmentId — под этапом «Добавлено в счёт приёма 14:00 · К оплате» и
 * «Принять оплату», которая открывает карточку именно этого приёма. Пациент и цены вымышленные; сервер — MSW.
 */
const PATIENT = { id: 2, fullName: 'Айгуль Т.', phone: '996700333444', telegram: false }

function backend(o: { visit: number | null; who?: Schemas['BookingViewsMe'] }) {
  let plan: Step[] = [{ id: 1, tooth: 16, title: 'Лечение кариеса', priceSom: 3500, stage: 1, serviceTypeId: 3 }]
  const visit = appointment(21, 1, '14:00', 'Айгуль Т.', { status: 'DONE', patient: PATIENT, servicesTotalSom: 3500,
    services: [{ id: 5, serviceTypeId: 3, name: 'Лечение кариеса', priceSom: 3500, qty: 1, teeth: [16], amountSom: 3500, netSom: 3500 }] })
  const opened: number[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(o.who ?? me)),
    http.get('*/api/clinic/discounts', () => HttpResponse.json({ who: 'ADMIN', maxPercent: 10, canGive: true, myMaxPercent: 100 })),
    http.get('*/api/appointments', () => HttpResponse.json([])),
    http.get('*/api/patients/recent', () => HttpResponse.json([PATIENT])),
    http.get('*/api/appointments/by-patient/2', () => HttpResponse.json({ patient: PATIENT, done: 1, noShow: 0, cancelled: 0, upcoming: [], past: [] })),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/appointments/21', () => { opened.push(21); return HttpResponse.json(visit) }),
    http.get('*/api/appointments/21/payments', () => HttpResponse.json([])),
    http.get('*/api/patients/2/teeth', () => {
      teethReads++
      const done = plan.some((s) => s.doneAt)
      // Сервер сам ставит пломбу на зуб сделанного этапа (2026-12-10)
      return HttpResponse.json((done ? [{ number: 16, state: 'FILLING', surfaces: [], updatedAt: '2026-12-10T08:00:00Z', endo: 'NONE', canals: [] }]
        : []) satisfies Schemas['ToothView'][])
    }),
    http.get('*/api/patients/2/files', () => HttpResponse.json([])),
    http.get('*/api/patients/2/notes', () => HttpResponse.json([])),
    http.get('*/api/service-types', () => HttpResponse.json([{ id: 3, name: 'Лечение кариеса', durationMinutes: 60, active: true, priceSom: 3500 }])),
    http.get('*/api/patients/2/plan', () => HttpResponse.json(plan)),
    http.get('*/api/patients/2/plan/variants', () => HttpResponse.json({ switchable: true, variants: [] })),
    http.put('*/api/patients/2/plan/:stepId', async ({ request, params }) => {
      const body = (await request.json()) as Schemas['ChartControllerStep']
      readsAtPut = teethReads
      plan = plan.map((s) => (s.id === Number(params.stepId)
        ? { ...s, doneAt: body.done ? new Date().toISOString() : undefined, doneAppointmentId: body.done && o.visit != null ? o.visit : undefined } : s))
      return HttpResponse.json(plan)
    }),
  )
  return opened
}

let teethReads = 0
let readsAtPut = -1

async function tick() {
  window.location.hash = '/patients'
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Айгуль Т.' }))
  await openMedicalTab()
  await screen.findByRole('heading', { name: 'Медкарта · Айгуль Т.' })
  await medTab('План лечения')
  const list = await screen.findByRole('list', { name: 'Этапы лечения' })
  await userEvent.click(within(list).getByRole('checkbox', { name: 'Сделано: Лечение кариеса' }))
  return list
}

afterEach(() => {
  window.location.hash = ''
  localStorage.clear()
})

test('отметили этап — «Добавлено в счёт приёма 14:00 · К оплате», «Принять оплату» открывает этот приём', async () => {
  const opened = backend({ visit: 21 })
  const list = await tick()
  const hint = await within(list).findByText(/Добавлено в счёт приёма 14:00/)
  const row = hint.closest('.plan-bill') as HTMLElement
  expect(row).toHaveTextContent(/К оплате: 3\s500 сом/)
  await userEvent.click(within(row).getByRole('button', { name: 'Принять оплату' }))
  const card = await screen.findByRole('complementary', { name: 'Карточка приёма' }, { timeout: 5000 })
  expect(opened).toContain(21)
  expect(await within(card).findByText(/Айгуль Т\./)).toBeInTheDocument()
  // Оплата — блок этой же карточки приёма (своего пути оплаты у плана нет)
  expect(await within(card).findByRole('button', { name: 'Принять оплату' })).toBeInTheDocument()
})

test('сегодня приёма нет — мягкая подсказка, в счёт не добавлено', async () => {
  backend({ visit: null })
  const list = await tick()
  expect(await within(list).findByText('Нет приёма сегодня — в счёт не добавлено')).toBeInTheDocument()
  expect(within(list).queryByRole('button', { name: 'Принять оплату' })).not.toBeInTheDocument()
})

test('врач чужого приёма денег не видит — «передано на кассу», без суммы и без кнопки', async () => {
  // «Врачи работают отдельно»: деньги приёма коллеги (врач 1) врачу 2 не видны
  backend({ visit: 21, who: { ...me, doctorId: 2, clinic: { ...me.clinic!, independentDoctors: true } } })
  const list = await tick()
  const hint = await within(list).findByText(/Добавлено в счёт приёма 14:00/)
  const row = hint.closest('.plan-bill') as HTMLElement
  expect(row).toHaveTextContent('передано на кассу')
  expect(row).not.toHaveTextContent('К оплате')
  expect(within(row).queryByRole('button', { name: 'Принять оплату' })).not.toBeInTheDocument()
})

test('отметили этап — «Зубы» перечитываются сразу: зуб на карте сервер поменял сам', async () => {
  backend({ visit: 21 })
  await tick()
  await screen.findByText(/Добавлено в счёт приёма 14:00/)
  expect(readsAtPut).toBeGreaterThanOrEqual(0)
  await waitFor(() => expect(teethReads).toBeGreaterThan(readsAtPut))
})
