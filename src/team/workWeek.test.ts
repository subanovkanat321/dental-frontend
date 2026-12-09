import { expect, test } from 'vitest'

import { shortHours, weekSummary, dayHours } from './workWeek'

test('часы коротко: конец в полночь — «24», ночная смена — с луной', () => {
  expect(shortHours('09:00', '18:00')).toBe('9–18')
  expect(shortHours('18:00', '00:00')).toBe('18–24')
  expect(shortHours('18:00', '02:00')).toBe('18–2 🌙')
})

test('неделя одной строкой — для подписи полоски дней', () => {
  const hours = dayHours([{ weekday: 'MONDAY', start: '09:00', end: '18:00' }, { weekday: 'FRIDAY', start: '18:00', end: '00:00' }])
  expect(weekSummary(hours)).toBe('Пн 9–18, Пт 18–24')
})
