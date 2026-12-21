import { QueryClient } from '@tanstack/react-query'

import { ApiError } from '../api/client'
import { forget, KEEP_MS, restore, snapshotOf, startScheduleCache, worthKeeping, type Vault } from './scheduleCache'

// Расписание на телефоне без сети. Дата «сегодня» — 22 декабря 2026, 10:00 по Бишкеку; пациенты вымышленные.
const NOW = Date.parse('2026-12-22T04:00:00Z')

function memoryVault(): Vault & { text: string | null; cleared: number } {
  const v = {
    text: null as string | null,
    cleared: 0,
    read: () => Promise.resolve(v.text),
    write: (t: string) => { v.text = t; return Promise.resolve() },
    clear: () => { v.text = null; v.cleared++; return Promise.resolve() },
  }
  return v
}

const day = [{ id: 1, patient: { fullName: 'Тест Тестов' } }]

test('что стоит хранить: кто вошёл и дни от вчера до недели вперёд; остальное — нет', () => {
  expect(worthKeeping(['me'], NOW)).toBe(true)
  expect(worthKeeping(['appointments', '2026-12-22', 5], NOW)).toBe(true)
  expect(worthKeeping(['appointments', '2026-12-21', 5, 'overnight'], NOW)).toBe(true)
  expect(worthKeeping(['slots', '2026-12-29', 5], NOW)).toBe(true)
  expect(worthKeeping(['appointments', '2026-12-30', 5], NOW)).toBe(false)
  expect(worthKeeping(['appointments', '2026-12-10', 5], NOW)).toBe(false)
  expect(worthKeeping(['appointments', 'month-forecast'], NOW)).toBe(false)
  expect(worthKeeping(['patient-card', 7], NOW)).toBe(false)
  expect(worthKeeping(['me-name'], NOW)).toBe(false)
})

test('снимок: только загруженное успешно и не старше трёх дней', () => {
  const client = new QueryClient()
  client.setQueryData(['me'], { id: 1 }, { updatedAt: NOW })
  client.setQueryData(['appointments', '2026-12-22', 5], day, { updatedAt: NOW - 1000 })
  client.setQueryData(['appointments', '2026-12-23', 5], day, { updatedAt: NOW - KEEP_MS - 1 })
  client.setQueryData(['patient-card', 7], { phone: '000' }, { updatedAt: NOW })
  const keys = snapshotOf(client, NOW).entries.map((e) => e.key)
  expect(keys).toEqual([['me'], ['appointments', '2026-12-22', 5]])
})

test('вернули сохранённое в память; уже загруженное заново не затираем; старое пропускаем', async () => {
  const vault = memoryVault()
  const before = new QueryClient()
  before.setQueryData(['me'], { id: 1 }, { updatedAt: NOW })
  before.setQueryData(['appointments', '2026-12-22', 5], day, { updatedAt: NOW - 5000 })
  await vault.write(JSON.stringify(snapshotOf(before, NOW)))

  const after = new QueryClient()
  after.setQueryData(['me'], { id: 2 })
  expect(await restore(after, vault, NOW + 60_000)).toBe(1)
  expect(after.getQueryData(['me'])).toEqual({ id: 2 })
  expect(after.getQueryData(['appointments', '2026-12-22', 5])).toEqual(day)
  // Данные помнят, когда были свежими — связь вернётся, React Query перечитает
  expect(after.getQueryState(['appointments', '2026-12-22', 5])?.dataUpdatedAt).toBe(NOW - 5000)

  const late = new QueryClient()
  expect(await restore(late, vault, NOW + KEEP_MS + 60_000)).toBe(0)
})

test('повреждённый кусок не ломает запуск: стираем и начинаем с чистого', async () => {
  const vault = memoryVault()
  vault.text = '{не json'
  expect(await restore(new QueryClient(), vault, NOW)).toBe(0)
  expect(vault.text).toBeNull()
})

test('изменения сохраняются не сразу, а раз в пару секунд; потерянный вход стирает всё', async () => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  try {
    const vault = memoryVault()
    const client = new QueryClient()
    const stop = await startScheduleCache(client, vault, () => NOW)
    client.setQueryData(['appointments', '2026-12-22', 5], day)
    expect(vault.text).toBeNull()
    await vi.advanceTimersByTimeAsync(2100)
    expect(vault.text).toContain('Тест Тестов')

    await client.fetchQuery({ queryKey: ['me'], retry: false, queryFn: () => Promise.reject(new ApiError(401, 'Войдите')) }).catch(() => {})
    expect(vault.text).toBeNull()
    stop()
  } finally {
    vi.useRealTimers()
  }
})

test('«Выйти» стирает хранилище', async () => {
  const vault = memoryVault()
  vault.text = 'что-то'
  await forget(vault)
  expect(vault.text).toBeNull()
})
