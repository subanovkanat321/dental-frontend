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

test('детская клиника: «Первый осмотр» — адаптация, «Профилактика» — фторлак; взрослая — без «Ребёнку»', () => {
  const kids = [
    s(1, 'Осмотр ребёнка', 'KIDS'), s(2, 'Адаптационный визит', 'KIDS'), s(3, 'Покрытие фторлаком', 'KIDS'), s(4, 'Герметизация фиссур', 'KIDS'),
    s(5, 'Трейнер', 'KIDS'), s(6, 'Лечение кариеса молочного зуба', 'KIDS'),
  ]
  expect(visitReasons(kids, 'KIDS').map((r) => [r.key, r.service.id])).toEqual([['firstExam', 2], ['pain', 1], ['prevent', 3], ['ortho', 5], ['unsure', 1]])
  const mixed = [s(1, 'Консультация', 'EXAM'), s(2, 'Осмотр ребёнка', 'KIDS'), s(3, 'Лечение кариеса', 'THERAPY')]
  expect(visitReasons(mixed).map((r) => r.key)).toContain('kid')
  expect(visitReasons(mixed, 'ADULTS').map((r) => r.key)).not.toContain('kid')
})

test('чистка при имплантах, урок чистки и удаление кисты — не то, что ищет пациент с обычной просьбой', () => {
  const services = [
    s(1, 'Чистка при брекетах', 'HYGIENE'), s(2, 'Чистка при имплантах', 'HYGIENE'), s(3, 'Урок чистки зубов', 'KIDS'), s(4, 'Профессиональная чистка', 'HYGIENE'),
    s(5, 'Удаление кисты', 'SURGERY'), s(6, 'Удаление импланта', 'IMPLANTS'), s(7, 'Удаление зуба сложное', 'SURGERY'),
  ]
  const by = Object.fromEntries(visitReasons(services).map((r) => [r.key, r.service.id]))
  expect(by).toMatchObject({ clean: 4, remove: 7 })
})
