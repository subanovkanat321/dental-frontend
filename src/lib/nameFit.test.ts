import { nameEm, oneLineName } from './nameFit'

test('короткое имя — целиком, длинное — фамилия с инициалом', () => {
  expect(oneLineName('Асель Ким')).toBe('Асель Ким')
  expect(oneLineName('Терапевтова Айжан')).toBe('Терапевтова А.')
  expect(oneLineName('Эргешова Айнура Маратовна')).toBe('Эргешова А.')
})

test('одно слово не сокращаем, каким бы длинным оно ни было', () => {
  expect(oneLineName('Токтогулова-Асанова')).toBe('Токтогулова-Асанова')
})

test('широкие буквы считаются шире', () => {
  expect(nameEm('Шамшиева')).toBeGreaterThan(nameEm('Токтоева'))
})
