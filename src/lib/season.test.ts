import { afterEach, describe, expect, it, test } from 'vitest'

import { applySeasonIcons, festiveHidden, festiveShown, isNewYearSeason, setFestiveHidden } from './season'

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

describe('applySeasonIcons', () => {
  function page() {
    document.head.innerHTML =
      '<link rel="icon" href="/tishka-icon.svg"><link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/apple-touch-icon.png">'
    return document
  }
  const href = (rel: string) => document.querySelector(`link[rel="${rel}"]`)?.getAttribute('href')

  it('в сезон — новогодний манифест и значки', () => {
    applySeasonIcons(page(), new Date('2026-12-25T06:00:00Z'))
    expect(href('manifest')).toBe('/manifest-ny.webmanifest')
    expect(href('icon')).toBe('/tishka-icon-ny.svg')
    expect(href('apple-touch-icon')).toBe('/apple-touch-icon-ny.png')
  })

  it('вне сезона — обычные', () => {
    applySeasonIcons(page(), new Date('2027-01-11T06:00:00Z'))
    expect(href('manifest')).toBe('/manifest.webmanifest')
    expect(href('icon')).toBe('/tishka-icon.svg')
  })

  it('новогодний манифест — тот же id, другие только иконки', async () => {
    const fs = await import('node:fs')
    const a = JSON.parse(fs.readFileSync('public/manifest.webmanifest', 'utf8'))
    const b = JSON.parse(fs.readFileSync('public/manifest-ny.webmanifest', 'utf8'))
    expect(b.id).toBe(a.id)
    expect({ ...b, icons: [] }).toEqual({ ...a, icons: [] })
    for (const i of b.icons) expect(fs.existsSync(`public${i.src}`)).toBe(true)
  })
})
