import { quarterAt, recordBrush, streakOf, weekOf, TOTAL_MS } from './brushing'

/** Серия и неделя чистки: чистые функции, без даты «сегодня» из часов. */
test('серия: подряд со вчера не сгорает, пропуск обнуляет', () => {
  const days = { '2026-11-29': 1, '2026-11-30': 2, '2026-12-01': 1 }
  expect(streakOf(days, '2026-12-02')).toBe(3)
  expect(streakOf({ ...days, '2026-12-02': 1 }, '2026-12-02')).toBe(4)
  expect(streakOf(days, '2026-12-03')).toBe(0)
  expect(streakOf({}, '2026-12-02')).toBe(0)
})

test('recordBrush: +1 к дню, не больше 3, старое забывается; неделя — 7 дней, сегодня последним', () => {
  localStorage.clear()
  let days = recordBrush({ '2026-09-01': 1 }, '2026-12-02')
  days = recordBrush(days, '2026-12-02')
  expect(days).toEqual({ '2026-12-02': 2 })
  days = recordBrush(recordBrush(days, '2026-12-02'), '2026-12-02')
  expect(days['2026-12-02']).toBe(3)
  expect(JSON.parse(localStorage.getItem('tish.brush.days')!)).toEqual(days)
  const week = weekOf(days, '2026-12-02')
  expect(week).toHaveLength(7)
  expect(week[6]).toEqual({ date: '2026-12-02', count: 3 })
  expect(week[0]!.date).toBe('2026-11-26')
})

test('четверть по времени', () => {
  expect(quarterAt(0)).toBe(0)
  expect(quarterAt(30_000)).toBe(1)
  expect(quarterAt(TOTAL_MS)).toBe(3)
})
