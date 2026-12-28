import { initials, nameTone, shortClinic, shortNames } from './labName'

test('Буквы на плитке — первая и последняя, кавычки и дефисы не мешают', () => {
  expect(initials('Дент-Арт «Проба»')).toBe('ДП')
  expect(initials('улыбка')).toBe('У')
  expect(initials('')).toBe('')
})

test('Клиника в тесной строке — по имени, без общего слова', () => {
  expect(shortClinic('Стоматология «Улыбка Проба»')).toBe('Улыбка Проба')
  expect(shortClinic('Стоматологическая клиника Жемчуг')).toBe('Жемчуг')
  expect(shortClinic('Доктор Примеров')).toBe('Доктор Примеров')
  expect(shortClinic('Клиника А')).toBe('Клиника А')
  expect(shortClinic('Клиника-А')).toBe('Клиника-А')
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
