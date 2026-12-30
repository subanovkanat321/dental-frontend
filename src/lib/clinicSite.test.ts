import { clinicWaLink, doctorShort, brandInitial, nameSize, nextVariant, sloganParts, openState, openText, hoursGroups, popularServices, siteAbout, starCounts } from './clinicSite'

/** Бишкек — UTC+6: 2026-12-02 (среда) 10:00 по Бишкеку = 04:00Z. */
const at = (iso: string) => new Date(iso)
const weekdays = { days: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'], start: '09:00', end: '18:00' }

test('«Сейчас открыто до 18:00» / «откроемся сегодня, завтра, в понедельник» — по часам клиники и времени Бишкека', () => {
  expect(openText(openState(weekdays, at('2026-12-02T04:00:00Z')))).toBe('Сейчас открыто до 18:00')
  expect(openText(openState(weekdays, at('2026-12-02T02:00:00Z')))).toBe('Закрыто · откроемся сегодня в 9:00')
  expect(openText(openState(weekdays, at('2026-12-02T13:00:00Z')))).toBe('Закрыто · откроемся завтра в 9:00')
  // Пятница вечером → понедельник
  expect(openText(openState(weekdays, at('2026-12-04T13:30:00Z')))).toBe('Закрыто · откроемся в понедельник в 9:00')
  expect(openText(openState(weekdays, at('2026-12-02T04:00:00Z')), 'ky')).toBe('Азыр ачык, 18:00 чейин')
  expect(openState(null)).toBeNull()
  expect(openState({ days: [], start: '09:00', end: '18:00' })).toBeNull()
})

test('популярные услуги: осмотр первым, затем по первой услуге каждого раздела, без цены — в конце', () => {
  const s = (name: string, group: string, priceSom?: number) => ({ name, group, priceSom })
  const list = [s('Чистка', 'HYGIENE', 2500), s('Пломба', 'THERAPY', 3000), s('Каналы', 'THERAPY', 6000), s('Удаление', 'SURGERY', 1500),
    s('Консультация', 'EXAM', 500), s('Отбеливание', 'AESTHETICS'), s('Коронка', 'PROSTHETICS', 15000)]
  const order = ['EXAM', 'HYGIENE', 'THERAPY', 'SURGERY', 'PROSTHETICS', 'AESTHETICS']
  expect(popularServices(list, order, 6).map((x) => x.name)).toEqual(['Консультация', 'Чистка', 'Пломба', 'Удаление', 'Коронка', 'Каналы'])
})

test('полоски звёзд, короткое имя врача, WhatsApp клиники с готовым текстом', () => {
  expect(starCounts([{ rating: 5 }, { rating: 5 }, { rating: 4 }])).toEqual([
    { stars: 5, count: 2 }, { stars: 4, count: 1 }, { stars: 3, count: 0 }, { stars: 2, count: 0 }, { stars: 1, count: 0 }])
  expect(doctorShort('Айгерим Тестова Бакытовна')).toBe('Айгерим Т.')
  expect(decodeURIComponent(clinicWaLink('996700000111', 'Улыбка Тест')!)).toBe('https://wa.me/996700000111?text=Здравствуйте, Улыбка Тест! Пишу с tish.kg. Хочу записаться на приём')
  expect(clinicWaLink(null, 'Улыбка Тест')).toBeNull()
})

describe('стандартное «О клинике» и варианты', () => {
  const base = { city: 'Бишкек', address: 'ул. Тестовая 7', doctors: [], hours: null }
  const texts = (about: string) => ({ slogan: 'С', about, faq: [], slogans: [], abouts: [] })

  it('siteAbout: стандартный — на языке страницы; свой — как есть; без defaults — автотекст', () => {
    const defaults = { slogan: true, about: true, faq: true, ru: texts('Про клинику'), ky: texts('Клиника жөнүндө') }
    expect(siteAbout({ ...base, profile: { about: 'Про клинику' }, defaults }, 'ky')).toBe('Клиника жөнүндө')
    expect(siteAbout({ ...base, profile: { about: 'Своё' }, defaults: { ...defaults, about: false } }, 'ky')).toBe('Своё')
    expect(siteAbout(base, 'ru')).toBe('Стоматология в Бишкеке, ул. Тестовая 7.')
  })

  it('nextVariant: по кругу; текст не из списка — первый', () => {
    const v = ['a', 'b', 'c', 'd']
    expect(nextVariant(v, 'a')).toBe('b')
    expect(nextVariant(v, 'd')).toBe('a')
    expect(nextVariant(v, 'своё')).toBe('a')
    expect(nextVariant([], 'x')).toBe('x')
  })
})

describe('первый экран: монограмма, размер названия, слоган с акцентом', () => {
  it('brandInitial — буква имени, а не «Стоматологическая клиника»', () => {
    expect(brandInitial('Стоматологическая клиника Ак-Тиш Премиум')).toBe('А')
    expect(brandInitial('Стоматология «Улыбка»')).toBe('У')
    expect(brandInitial('улыбка')).toBe('У')
    expect(brandInitial('Дент Плюс')).toBe('Д')
    expect(brandInitial('Стоматология')).toBe('С')
    expect(brandInitial('')).toBe('T')
  })

  it('nameSize — по длине: короткое крупно, длинное мельче', () => {
    expect(nameSize('Ак-Тиш')).toBe('s')
    expect(nameSize('Стоматология «Улыбка»')).toBe('m')
    expect(nameSize('Стоматологическая клиника Ак-Тиш Премиум')).toBe('l')
  })

  it('sloganParts — хвост после « — »', () => {
    expect(sloganParts('Стоматология в Бишкеке — запись онлайн за минуту')).toEqual({ lead: 'Стоматология в Бишкеке', tail: 'запись онлайн за минуту' })
    expect(sloganParts('Лечим с заботой')).toEqual({ lead: 'Лечим с заботой', tail: null })
  })
})

test('часы короткими строками: подряд идущие рабочие и выходные дни — одной строкой, все семь — «Ежедневно»; строка с сегодняшним днём отмечена', () => {
  const h = (days: string[]) => ({ days, start: '08:00:00', end: '20:00:00' })
  const weekdays = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY']
  const sunday = new Date('2026-12-06T06:00:00Z') // воскресенье, 12:00 в Бишкеке
  const friday = new Date('2026-12-04T06:00:00Z')
  expect(hoursGroups(h([...weekdays, 'SATURDAY']), 'ru', sunday)).toEqual([{ days: 'Пн–Сб', time: '08:00–20:00', today: false }, { days: 'Вс', time: null, today: true }])
  expect(hoursGroups(h(weekdays), 'ru', friday)).toEqual([{ days: 'Пн–Пт', time: '08:00–20:00', today: true }, { days: 'Сб, Вс', time: null, today: false }])
  expect(hoursGroups(h(['MONDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY']), 'ky', friday))
    .toEqual([{ days: 'Дш', time: '08:00–20:00', today: false }, { days: 'Шш', time: null, today: false }, { days: 'Шр–Жк', time: '08:00–20:00', today: true }])
  expect(hoursGroups(h([...weekdays, 'SATURDAY', 'SUNDAY']))).toEqual([{ days: 'Ежедневно', time: '08:00–20:00', today: false }])
  expect(hoursGroups(null)).toEqual([])
})
