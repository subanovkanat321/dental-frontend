import { afterEach, expect, test } from 'vitest'

import { festiveHidden, festiveShown, isNewYearSeason, setFestiveHidden } from './season'

afterEach(() => localStorage.clear())

// Та же таблица, что NewYearSeasonTests на сервере
test('сезон — с 20 декабря по 10 января включительно', () => {
  expect(isNewYearSeason(new Date('2026-12-19T12:00:00+06:00'))).toBe(false)
  expect(isNewYearSeason(new Date('2026-12-20T00:00:00+06:00'))).toBe(true)
  expect(isNewYearSeason(new Date('2026-12-31T23:59:00+06:00'))).toBe(true)
  expect(isNewYearSeason(new Date('2027-01-01T00:00:00+06:00'))).toBe(true)
  expect(isNewYearSeason(new Date('2027-01-10T23:59:00+06:00'))).toBe(true)
  expect(isNewYearSeason(new Date('2027-01-11T00:00:00+06:00'))).toBe(false)
  expect(isNewYearSeason(new Date('2026-07-25T12:00:00+06:00'))).toBe(false)
})

test('даты — по Бишкеку, а не по часам устройства', () => {
  // 19.12 18:00 UTC — в Бишкеке уже 20.12
  expect(isNewYearSeason(new Date('2026-12-19T17:59:59Z'))).toBe(false)
  expect(isNewYearSeason(new Date('2026-12-19T18:00:00Z'))).toBe(true)
  expect(isNewYearSeason(new Date('2027-01-10T17:59:59Z'))).toBe(true)
  expect(isNewYearSeason(new Date('2027-01-10T18:00:00Z'))).toBe(false)
})

test('клиника выключила или сотрудник скрыл у себя — не показываем', () => {
  const season = new Date('2026-12-25T10:00:00+06:00')
  expect(festiveShown(undefined, season)).toBe(true)
  expect(festiveShown(true, season)).toBe(false)
  expect(festiveShown(false, new Date('2026-12-01T10:00:00+06:00'))).toBe(false)
  setFestiveHidden(true)
  expect(festiveHidden()).toBe(true)
  expect(festiveShown(false, season)).toBe(false)
  setFestiveHidden(false)
  expect(festiveShown(false, season)).toBe(true)
})
