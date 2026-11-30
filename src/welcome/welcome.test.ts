import { welcomeWord } from './word'

// Часы по Бишкеку (UTC+6): 03:00Z = 09:00
test('слово приветствия по часам Бишкека, не по часам компьютера', () => {
  expect(welcomeWord(new Date('2026-11-30T03:00:00Z'))).toBe('Доброе утро')
  expect(welcomeWord(new Date('2026-11-30T07:30:00Z'))).toBe('Добрый день')
  expect(welcomeWord(new Date('2026-11-30T12:00:00Z'))).toBe('Добрый вечер')
  expect(welcomeWord(new Date('2026-11-30T19:00:00Z'))).toBe('Доброй ночи')
})
