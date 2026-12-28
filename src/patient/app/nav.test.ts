import type { Screen } from './model'
import { hashOf, parentOf, screenOf, sectionOf } from './nav'

test('Адрес экрана читается обратно; личное в адрес не попадает', () => {
  const screens: Screen[] = [{ name: 'home' }, { name: 'visits' }, { name: 'visits', past: true }, { name: 'booking', id: 55 }, { name: 'ticket', id: 55 },
    { name: 'reschedule', id: 55 }, { name: 'plan' }, { name: 'plan', id: 7 }, { name: 'papers' }, { name: 'papers', tab: 'rx' }, { name: 'family' }, { name: 'family', add: true },
    { name: 'treatment' }, { name: 'teeth' }, { name: 'bonuses' }, { name: 'brush' }, { name: 'clinics' }, { name: 'clinic' }, { name: 'doctors' },
    { name: 'find' }, { name: 'opinion' }, { name: 'news' }, { name: 'profile' }, { name: 'privacy' }, { name: 'more' }, { name: 'book' }]
  for (const s of screens) expect(screenOf(hashOf(s))).toEqual(s)
  expect(hashOf({ name: 'book', forName: 'Алина', doctorId: 3 })).toBe('#/book')
  expect(hashOf({ name: 'visits', who: 'алина' })).toBe('#/visits')
})

test('Чужой адрес — не наш экран: раздел сотрудника, данные запуска Telegram, пусто', () => {
  for (const hash of ['', '#', '#/schedule', '#/cash/day', '#tgWebAppData=query_id%3DAA&tgWebAppVersion=8.0']) expect(screenOf(hash)).toBeNull()
  expect(screenOf('#/visit/abc')).toEqual({ name: 'visits' })
})

test('Раздел в меню и куда ведёт «Назад» без истории', () => {
  expect(sectionOf({ name: 'reschedule', id: 1 })).toBe('visits')
  expect(sectionOf({ name: 'plan' })).toBe('treatment')
  expect(sectionOf({ name: 'book' })).toBeNull()
  expect(parentOf({ name: 'ticket', id: 9 })).toEqual({ name: 'booking', id: 9 })
  expect(parentOf({ name: 'booking', id: 9 })).toEqual({ name: 'visits' })
  expect(parentOf({ name: 'family', add: true })).toEqual({ name: 'family' })
  expect(parentOf({ name: 'privacy' })).toEqual({ name: 'profile' })
  // Сами разделы открывают из меню — «Назад» над ними нет
  expect(parentOf({ name: 'home' })).toBeNull()
  expect(parentOf({ name: 'papers' })).toBeNull()
})
