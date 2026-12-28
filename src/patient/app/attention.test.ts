import { patientBooking, patientMe, patientPlan, patientSmile } from '../../test/patient'
import { attentionOf, planWaits } from './attention'

/** «Важно» на главной: что показываем и в каком порядке. Сейчас — 11 ноября 2026. */
const pay = (debtSom: number) => ({ appointmentId: 1, startAt: '2026-11-01T06:00:00Z', clinicId: 1, clinicName: 'Тест', serviceName: 'Осмотр', chargeSom: 5000, paidSom: 5000 - debtSom, debtSom, payments: [] })
const papers = (...payments: ReturnType<typeof pay>[]) => ({ payments, contracts: [], prescriptions: [], images: [], works: [] })

test('план ждёт решения: не согласован, не начат, цены ещё действуют', () => {
  expect(planWaits(patientPlan())).toBe(true)
  expect(planWaits(patientPlan({ agreedAt: '2026-11-10T06:00:00Z' }))).toBe(false)
  // Срок цен: в последний день ещё ждёт, на следующий — нет
  expect(planWaits(patientPlan({ validUntil: '2026-11-11' }))).toBe(true)
  expect(planWaits(patientPlan({ validUntil: '2026-11-10' }))).toBe(false)
})

test('самое срочное — первым: предоплата, план, долг, осмотр, оценка', () => {
  const smile = patientSmile()
  smile.clinics![0]!.visits![0]!.canRate = true
  const list = attentionOf({
    me: patientMe({ booking: patientBooking({ depositStatus: 'WAITING', depositSom: 500 }) }), smile, plans: [patientPlan()], papers: papers(pay(3000), pay(0), pay(1000)),
  })
  expect(list.map((a) => a.kind)).toEqual(['deposit', 'plan', 'debt', 'checkup', 'rate'])
  expect(list.find((a) => a.kind === 'debt')).toEqual({ kind: 'debt', som: 4000, count: 2 })
})

test('делать нечего — список пуст: предоплату уже отправили, долгов нет, на осмотр записаны', () => {
  const smile = patientSmile()
  smile.checkups = smile.checkups!.map((c) => ({ ...c, state: 'BOOKED' }))
  expect(attentionOf({ me: patientMe({ booking: patientBooking({ depositStatus: 'REPORTED', depositSom: 500 }) }), smile, plans: [], papers: papers(pay(0)) })).toEqual([])
})

test('ответы ещё не пришли — молчим, а не падаем', () => {
  expect(attentionOf({ me: patientMe() })).toEqual([])
})
