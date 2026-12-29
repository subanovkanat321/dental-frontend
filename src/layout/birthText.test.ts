import { birthProblem, birthText, fullYear, parseBirth, typeBirth } from './birthText'

const MIN = '1900-01-01'
const MAX = '2026-11-11'

/** Набрать знак за знаком в конец поля, как пальцем на телефоне. */
const typed = (keys: string, start = '') => [...keys].reduce((text, key) => typeBirth(text + key, text, text.length + 1).text, start)

test.each([
  ['15031990', '15.03.1990'],
  // Нуля впереди не набрали: день не начинается с 4–9, месяц — с 2–9
  ['531990', '05.03.1990'],
  // С точками, косыми и дефисами — тоже
  ['5.3.1990', '05.03.1990'],
  ['5/3/1990', '05.03.1990'],
  ['1-1-2015', '01.01.2015'],
  ['15.03.1990', '15.03.1990'],
  // Лишние цифры не принимаются
  ['150319907', '15.03.1990'],
  // Буквы не мешают
  ['15 марта', '15'],
])('набрали «%s» — в поле «%s»', (keys, text) => {
  expect(typed(keys)).toBe(text)
})

test('стирают с конца — точки уходят сами', () => {
  expect(typeBirth('15.03.', '15.03.1', 6).text).toBe('15.03')
  expect(typeBirth('15.0', '15.03', 4).text).toBe('15.0')
  expect(typeBirth('', '1', 0).text).toBe('')
})

test('вставили дату целиком — в любом виде', () => {
  expect(typeBirth('1990-03-15', '', 10).text).toBe('15.03.1990')
  expect(typeBirth('15.03.1990', '', 10).text).toBe('15.03.1990')
  expect(typeBirth(' 5.3.1990 ', '', 10).text).toBe('05.03.1990')
})

test('ошиблись в середине: новая цифра встаёт вместо следующей, курсор — за ней', () => {
  // «15.0|3.1990» → набрали 4: было 03, стало 04
  expect(typeBirth('15.043.1990', '15.03.1990', 5)).toEqual({ text: '15.04.1990', caret: 5 })
  // Первая цифра дня: «|15…» → 2
  expect(typeBirth('215.03.1990', '15.03.1990', 1)).toEqual({ text: '25.03.1990', caret: 1 })
  // Год: «15.03.19|90» → 8
  expect(typeBirth('15.03.19890', '15.03.1990', 9)).toEqual({ text: '15.03.1980', caret: 9 })
})

test('стёрли цифру в середине — остальное не съезжает, дописали — дата снова целая', () => {
  const { text } = typeBirth('15.0.1990', '15.03.1990', 4)
  expect(text).toBe('15.0.1990')
  expect(parseBirth(text)).toBeNull()
  expect(parseBirth(typeBirth('15.05.1990', text, 5).text)).toBe('1990-05-15')
})

test('дата из набранного: есть такой день — ГГГГ-ММ-ДД, нет — null', () => {
  expect(parseBirth('15.03.1990')).toBe('1990-03-15')
  expect(parseBirth('5.3.1990')).toBe('1990-03-05')
  expect(parseBirth('29.02.2020')).toBe('2020-02-29')
  expect(parseBirth('29.02.2019')).toBeNull()
  expect(parseBirth('31.04.1990')).toBeNull()
  expect(parseBirth('15.03')).toBeNull()
  expect(birthText('1990-03-15')).toBe('15.03.1990')
  expect(birthText('')).toBe('')
})

test('год двумя цифрами: «90» — 1990, «15» — 2015; «19» и «20» могут быть началом года', () => {
  expect(fullYear('15.03.90', MAX)).toBe('15.03.1990')
  expect(fullYear('15.03.15', MAX)).toBe('15.03.2015')
  expect(fullYear('15.03.26', MAX)).toBe('15.03.2026')
  expect(fullYear('15.03.27', MAX)).toBe('15.03.1927')
  expect(fullYear('15.03.19', MAX)).toBe('15.03.19')
  expect(fullYear('15.03.20', MAX)).toBe('15.03.20')
  expect(fullYear('15.03', MAX)).toBe('15.03')
})

test('ошибка: невозможный день или месяц — сразу, недописанное — только когда ушли с поля', () => {
  const now = (text: string) => birthProblem(text, MIN, MAX, false)
  const left = (text: string) => birthProblem(text, MIN, MAX, true)
  expect(now('32')).toBe('none')
  expect(now('15.13')).toBe('none')
  expect(now('31.02')).toBe('none')
  expect(now('29.02.2019')).toBe('none')
  expect(now('01.01.2030')).toBe('future')
  expect(now('01.01.1890')).toBe('old')
  expect(now('15.03.19')).toBeNull()
  expect(left('15.03')).toBe('unfinished')
  expect(left('15.03.199')).toBe('unfinished')
  expect(left('15.03.19')).toBe('year')
  // Сегодня — можно: новорождённый
  expect(left('11.11.2026')).toBeNull()
  expect(left('')).toBeNull()
})
