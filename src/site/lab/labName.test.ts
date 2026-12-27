import { initials, nameTone, shortNames } from './labName'

test('Буквы на плитке — первая и последняя, кавычки и дефисы не мешают', () => {
  expect(initials('Дент-Арт «Проба»')).toBe('ДП')
  expect(initials('улыбка')).toBe('У')
  expect(initials('')).toBe('')
})

test('Цвет плитки у одного имени всегда один', () => {
  expect(nameTone('Улыбка')).toBe(nameTone('Улыбка'))
  for (const name of ['Улыбка', 'Жемчуг', 'Клиника-А']) expect(nameTone(name)).toBeLessThan(5)
})

test('Техники в строке — по имени; тёзкам нужна буква фамилии; кто сдал свою часть — с галочкой', () => {
  const all = ['Азамат Пробный', 'Азамат Тестов', 'Бакыт Пробный', 'Нурбек']
  expect(shortNames('Бакыт Пробный ✓, Нурбек', all)).toBe('Бакыт ✓, Нурбек')
  expect(shortNames('Азамат Пробный ✓, Азамат Тестов', all)).toBe('Азамат П. ✓, Азамат Т.')
})
