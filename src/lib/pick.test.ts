import { bayes, catalogLink, cityIn, pickClinics, pickRelaxed, presetAvailable, type PickClinic } from './pick'

/** «Подобрать клинику»: кнопки, порядок и «почему здесь». Клиники — вымышленные. */
const svc = (name: string, priceSom: number | null, topics: string[]) => ({ name, priceSom, group: 'THERAPY', topics })

const A: PickClinic = {
  name: 'Ак-Тиш', pageUrl: '/c/a', city: 'Бишкек', address: 'ул. Киевская 95', rating: { average: 5, count: 4 },
  services: [svc('Лечение кариеса', 2500, ['lechenie-kariesa']), svc('Консультация', 500, ['konsultaciya-stomatologa'])],
  evenings: true, weekends: false, kids: true, installments: false, lat: 42.87, lon: 74.6, doctors: [{ languages: ['ru', 'ky'] }],
}
const B: PickClinic = {
  name: 'Улыбка', pageUrl: '/c/b', city: 'Бишкек', address: 'мкр. Джал 12', rating: { average: 4.8, count: 80 },
  services: [svc('Пломба', 3000, ['lechenie-kariesa']), svc('Осмотр', 800, ['konsultaciya-stomatologa'])],
  evenings: false, weekends: true, kids: false, installments: true, lat: 42.82, lon: 74.58, doctors: [{ languages: ['ru', 'en'] }],
}
const C: PickClinic = {
  name: 'Дент Плюс', pageUrl: '/c/c', city: 'Бишкек', address: 'пр. Чуй 1', rating: { average: 4.1, count: 30 },
  services: [svc('Лечение кариеса', 2500, ['lechenie-kariesa'])], doctors: [],
}
const OSH: PickClinic = {
  name: 'Ош Дент', pageUrl: '/c/osh', city: 'Ош', rating: null, services: [svc('Пломба', 1500, ['lechenie-kariesa'])], doctors: [],
}
const ALL = [A, B, C, OSH]

/** Тысячи Intl пишет с неразрывным пробелом — в ожиданиях обычный. */
const sp = (s: string) => s.replace(/\u00a0/g, ' ')
const texts = (rows: { reasons: { text: string }[] }[]) => rows.map((r) => r.reasons.map((x) => sp(x.text)))

test('байесовская оценка: 5,0 по 4 отзывам ниже, чем 4,8 по 80; «мало отзывов» — после клиник с достаточным числом', () => {
  expect(bayes(5, 4, 4.6)).toBeLessThan(bayes(4.8, 80, 4.6))
  const rows = pickClinics({ clinics: ALL, preset: 'rating', topic: null, city: 'Бишкек', lang: 'ru' })
  expect(rows.map((r) => r.c.name)).toEqual(['Улыбка', 'Дент Плюс', 'Ак-Тиш'])
  expect(rows[0]!.reasons[0]).toEqual({ text: '★ 4,8 по 80 проверенным отзывам — лучшая оценка в Бишкеке', main: true })
  expect(rows[2]!.reasons[0]!.text).toBe('★ 5,0 · мало отзывов (4)')
})

test('«Дешевле всего» по выбранной услуге: только город, «дешевле всех» — одна клиника, ничья — «самая низкая цена»', () => {
  const rows = pickClinics({ clinics: ALL, preset: 'cheap', topic: 'lechenie-kariesa', topicLabel: 'Лечение кариеса', city: 'Бишкек', lang: 'ru' })
  // Ничья по цене — выше та, где отзывов достаточно
  expect(rows.map((r) => r.c.name)).toEqual(['Дент Плюс', 'Ак-Тиш', 'Улыбка'])
  expect(sp(rows[0]!.reasons[0]!.text)).toBe('Лечение кариеса — от 2 500 сом, самая низкая цена в Бишкеке')
  expect(sp(rows[2]!.reasons[0]!.text)).toBe('Лечение кариеса — от 3 000 сом')

  const all = pickClinics({ clinics: ALL, preset: 'cheap', topic: 'lechenie-kariesa', topicLabel: 'Лечение кариеса', city: '', lang: 'ru' })
  expect(sp(all[0]!.reasons[0]!.text)).toBe('Лечение кариеса — от 1 500 сом, дешевле всех в каталоге')
})

test('«Дешевле всего» без услуги — по цене консультации; по-кыргызски', () => {
  const rows = pickClinics({ clinics: ALL, preset: 'cheap', topic: null, city: 'Бишкек', lang: 'ky' })
  expect(rows.map((r) => r.c.name)).toEqual(['Ак-Тиш', 'Улыбка'])
  expect(texts(rows)[0]).toEqual(['Консультация — 500 сомдон, Бишкекте эң арзан', '★ 5,0 · пикир аз (4)'])
})

test('«Ближе всего» — по геопозиции; без неё — по району в адресе', () => {
  const near = pickClinics({ clinics: ALL, preset: 'near', topic: null, city: 'Бишкек', lang: 'ru', near: { lat: 42.821, lon: 74.581 } })
  expect(near.map((r) => r.c.name)).toEqual(['Улыбка', 'Ак-Тиш'])
  expect(near[0]!.reasons[0]!.text).toMatch(/^\d+ м от вас$/)
  const byText = pickClinics({ clinics: ALL, preset: 'near', topic: null, city: 'Бишкек', lang: 'ru', district: 'Джал' })
  expect(byText.map((r) => r.c.name)).toEqual(['Улыбка'])
})

test('фильтры: «Свободно сегодня» — ближайшее окно первым, «Вечером», «Рассрочка», «Детский врач», языки', () => {
  const now = new Date('2026-12-02T04:00:00Z')
  const free = new Map([['/c/b', { startAt: '2026-12-02T09:30:00Z', bookingUrl: '/c/b?at=1#book' }], ['/c/c', { startAt: '2026-12-03T04:00:00Z', bookingUrl: '/c/c#book' }]])
  const today = pickClinics({ clinics: ALL, preset: 'today', topic: null, city: 'Бишкек', lang: 'ru', free, now })
  expect(today.map((r) => [r.c.name, r.reasons[0]!.text])).toEqual([['Улыбка', 'Сегодня свободно в 15:30'], ['Дент Плюс', 'Завтра свободно в 10:00']])
  const pick = (preset: Parameters<typeof pickClinics>[0]['preset']) =>
    pickClinics({ clinics: ALL, preset, topic: null, city: 'Бишкек', lang: 'ru' }).map((r) => [r.c.name, r.reasons[0]!.text])
  expect(pick('evening')).toEqual([['Ак-Тиш', 'Принимают до 19:00 и позже']])
  expect(pick('installments')).toEqual([['Улыбка', 'Есть рассрочка']])
  expect(pick('kids')).toEqual([['Ак-Тиш', 'Принимают детей']])
  expect(pick('ky')).toEqual([['Ак-Тиш', 'Врач говорит: кыргызский']])
  expect(pick('en')).toEqual([['Улыбка', 'Врач говорит: английский']])
})

test('с услугой — у каждой строки цена; клиники без услуги — не в подборке', () => {
  const rows = pickClinics({ clinics: [A, { ...B, services: [] }], preset: 'evening', topic: 'lechenie-kariesa', topicLabel: 'Кариес и пломба', city: '', lang: 'ru' })
  expect(texts(rows)).toEqual([['Принимают до 19:00 и позже', 'Кариес и пломба — от 2 500 сом', '★ 5,0 · мало отзывов (4)']])
})

test('кнопка — только если есть под неё клиники; ссылка в каталог с теми же фильтрами; город в предложном', () => {
  expect(presetAvailable('installments', [A, C], new Map())).toBe(false)
  expect(presetAvailable('installments', [A, B], new Map())).toBe(true)
  expect(presetAvailable('today', [A], new Map([['/c/a', { startAt: 'x', bookingUrl: 'y' }]]))).toBe(true)
  expect(catalogLink('kids', 'Кариес и пломба')).toBe('/clinics?q=%D0%9A%D0%B0%D1%80%D0%B8%D0%B5%D1%81+%D0%B8+%D0%BF%D0%BB%D0%BE%D0%BC%D0%B1%D0%B0&kids=1')
  expect(catalogLink(null, '')).toBe('/clinics')
  expect(cityIn('Ош', 'ru')).toBe('в Оше')
  expect(cityIn('Ош', 'ky')).toBe('Ошто')
  expect(cityIn('Джалал-Абад', 'ky')).toBe('Жалал-Абадда')
})

test('«Детский врач»: детская клиника (V310 бэкенда) — «Детская клиника — лечат только детей»', () => {
  const kids = ALL.map((c) => (c.name === 'Ак-Тиш' ? { ...c, audience: 'KIDS' as const } : c))
  expect(pickClinics({ clinics: kids, preset: 'kids', topic: null, city: 'Бишкек', lang: 'ru' }).map((r) => [r.c.name, r.reasons[0]!.text]))
    .toEqual([['Ак-Тиш', 'Детская клиника — лечат только детей']])
})

test('pickRelaxed: точно ничего нет — ослабляем по одному условию: кнопку, услугу, обе, потом город', () => {
  const names = (r: ReturnType<typeof pickRelaxed<PickClinic>>) => [r.relaxed, r.rows.map((x) => x.c.name)]
  const base = { clinics: ALL, lang: 'ru' as const }
  expect(names(pickRelaxed({ ...base, preset: 'rating', topic: 'lechenie-kariesa', city: 'Бишкек' }))[0]).toBeNull()
  // В Оше нет рассрочки — без кнопки
  expect(names(pickRelaxed({ ...base, preset: 'installments', topic: null, city: 'Ош' }))).toEqual(['preset', ['Ош Дент']])
  // В Оше нет консультации в прайсе — без услуги, но в Оше
  expect(names(pickRelaxed({ ...base, preset: null, topic: 'konsultaciya-stomatologa', city: 'Ош' }))).toEqual(['topic', ['Ош Дент']])
  // Рассрочка + консультация в Оше — ни то ни другое
  expect(names(pickRelaxed({ ...base, preset: 'installments', topic: 'konsultaciya-stomatologa', city: 'Ош' }))).toEqual(['both', ['Ош Дент']])
  // В Караколе клиник нет — другие города с тем же выбором
  expect(names(pickRelaxed({ ...base, preset: 'installments', topic: null, city: 'Каракол' }))).toEqual(['city', ['Улыбка']])
})
