import { signDate } from './paper'

test('дата под подписями: день по Бишкеку, месяц словом', () => {
  expect(signDate(new Date('2026-12-23T10:00:00Z'))).toBe('«23» декабря 2026 г.')
  // 19:30 UTC — в Бишкеке уже следующий день и год
  expect(signDate(new Date('2026-12-31T19:30:00Z'))).toBe('«1» января 2027 г.')
})
