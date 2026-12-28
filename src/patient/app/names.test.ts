import { callName, monogram } from './names'

test('Обращение — по имени, в каком бы порядке ни записали', () => {
  expect(callName('Асанова Айгуль')).toBe('Айгуль')
  expect(callName('Айгуль Асанова')).toBe('Айгуль')
  expect(callName('Петров Иван Сергеевич')).toBe('Иван')
  expect(callName('Иван Сергеевич')).toBe('Иван')
  expect(callName('Ильина Марина')).toBe('Марина')
  expect(callName('Марина Ильина')).toBe('Марина')
  expect(callName('Садыков Лев')).toBe('Лев')
  expect(callName('Лев Садыков')).toBe('Лев')
  expect(callName('Коваленко Ева')).toBe('Ева')
  expect(callName('Асанов Нуридин')).toBe('Нуридин')
  expect(callName('Вымышленная Айгуль')).toBe('Айгуль')
})

test('«уулу» и «кызы»: имя отца — не имя пациента', () => {
  expect(callName('Асан уулу Бакыт')).toBe('Бакыт')
  expect(callName('Бакыт Асан уулу')).toBe('Бакыт')
  expect(callName('Айпери Асан кызы')).toBe('Айпери')
})

test('Одно слово, маленькие буквы, пусто', () => {
  expect(callName('айгуль')).toBe('Айгуль')
  expect(callName('  Бекзат ')).toBe('Бекзат')
  expect(callName('')).toBe('')
  expect(callName(null)).toBe('')
  expect(callName('Токтогул Бакыт')).toBe('Токтогул')
})

test('Буквы на кружке', () => {
  expect(monogram('Асанова Айгуль Бакытовна')).toBe('АА')
  expect(monogram('Мама «Айгуль»')).toBe('МА')
  expect(monogram('')).toBe('')
})
