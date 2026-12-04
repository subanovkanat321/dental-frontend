import { educationItems, tidyEducation } from './doctorEducation'

test('пробелы перед запятой и точкой, диапазон лет через короткое тире', () => {
  expect(tidyEducation('КГМА ,  факультет 2016 - 2021 .')).toBe('КГМА, факультет 2016–2021.')
  expect(tidyEducation('Курс( Москва ),Бишкек')).toBe('Курс(Москва), Бишкек')
})

test('свободный текст владельца: два пункта, годы вынесены', () => {
  expect(educationItems('КГМА , стоматологический факультет 2016-2021 . ОШГУ 2021-2023 ординатура')).toEqual([
    { years: '2016–2021', text: 'КГМА, стоматологический факультет' },
    { years: '2021–2023', text: 'ОШГУ, ординатура' },
  ])
})

test('строки и «;» — отдельные пункты; пустые строки и маркеры пропадают', () => {
  expect(educationItems('- КГМА, 2011\n\nКурс по брекетам, 2019; Сертификат Straumann')).toEqual([
    { years: '2011', text: 'КГМА' },
    { years: '2019', text: 'Курс по брекетам' },
    { years: null, text: 'Сертификат Straumann' },
  ])
})

test('сокращения не режут предложение: «г. Бишкек», «им. Ахунбаева»', () => {
  expect(educationItems('КГМА им. Ахунбаева, г. Бишкек, 2010 г.')).toEqual([
    { years: '2010', text: 'КГМА им. Ахунбаева, г. Бишкек' },
  ])
})

test('несколько годов в пункте или только год — текст как есть', () => {
  expect(educationItems('Курсы 2018 и 2020 в Алматы')).toEqual([{ years: null, text: 'Курсы 2018 и 2020 в Алматы' }])
  expect(educationItems('2019')).toEqual([{ years: null, text: '2019' }])
  expect(educationItems('')).toEqual([])
  expect(educationItems(null)).toEqual([])
})

test('текст не теряется: все слова исходника остаются', () => {
  const raw = 'Ординатура по ортопедии (КРСУ) 2015-2017. Стажировка в Сеуле, клиника Yonsei 2019'
  const out = educationItems(raw).map((i) => `${i.years ?? ''} ${i.text}`).join(' ')
  for (const w of raw.replace(/[().,]/g, ' ').split(/\s+/).filter(Boolean)) expect(out.replace('–', '-')).toContain(w)
})
