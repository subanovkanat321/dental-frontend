import { visitReasons } from './reasons'

/** «Причина визита»: какой чип какую услугу выбирает. Прайс — вымышленный. */
const s = (id: number, name: string, group: string) => ({ id, name, group: group as never })

test('чипы по разделам прайса и словам; «Болит зуб» — острая боль, если есть', () => {
  const services = [
    s(1, 'Лечение кариеса', 'THERAPY'), s(2, 'Первичный осмотр', 'EXAM'), s(3, 'Консультация ортодонта', 'EXAM'),
    s(4, 'Удаление зуба мудрости', 'SURGERY'), s(5, 'Удаление зуба', 'SURGERY'), s(6, 'Осмотр ребёнка', 'KIDS'),
    s(7, 'Профессиональная чистка зубов', 'HYGIENE'), s(8, 'Острая боль — неотложный приём', 'THERAPY'),
  ]
  const by = Object.fromEntries(visitReasons(services).map((r) => [r.key, r.service.id]))
  expect(by).toEqual({ pain: 8, exam: 2, treat: 1, kid: 6, clean: 7, remove: 5, ortho: 3, unsure: 2 })
})

test('нет острой боли — «Болит зуб» ведёт на консультацию; нет подходящей услуги — чипа нет', () => {
  const reasons = visitReasons([s(1, 'Лечение кариеса без боли', 'THERAPY'), s(2, 'Консультация', 'EXAM'), s(3, 'Удаление зубного камня', 'HYGIENE')])
  expect(reasons.map((r) => [r.key, r.service.id])).toEqual([['pain', 2], ['exam', 2], ['treat', 1], ['clean', 3], ['unsure', 2]])
  expect(visitReasons([s(1, 'Имплант', 'IMPLANTS')])).toEqual([])
})
