import { serviceEmoji } from './serviceEmoji'

test('значок по названию; без названия (null, undefined, пусто) — общий зуб, без ошибки', () => {
  expect(serviceEmoji('Профессиональная чистка')).toBe('✨')
  expect(serviceEmoji('Удаление зуба')).toBe('🩹')
  expect(serviceEmoji(null)).toBe('🦷')
  expect(serviceEmoji(undefined)).toBe('🦷')
  expect(serviceEmoji('')).toBe('🦷')
})
