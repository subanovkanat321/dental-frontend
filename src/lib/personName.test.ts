import { expect, test } from 'vitest'

import { nameProblem, NO_DIGITS } from './personName'

test('цифра в имени — подсказка; обычные имена проходят', () => {
  for (const name of ['', 'Айгерим Садыкова', 'Асан уулу Бакыт', 'Анна-Мария О’Коннор', 'Өмүрбек Үсөнов']) expect(nameProblem(name)).toBeNull()
  for (const name of ['Асан 0555000111', 'Айбек2', 'Дочка 5 лет']) expect(nameProblem(name)).toBe(NO_DIGITS)
})

test('имя, записанное раньше, править не заставляем', () => {
  expect(nameProblem('Асан 2', 'Асан 2')).toBeNull()
  expect(nameProblem('Асан 3', 'Асан 2')).toBe(NO_DIGITS)
})
