import { REASON_MARK, serviceMark } from './marks'

test('значок услуги — по словам в названии, регистр и «ё» не важны; незнакомая — зуб', () => {
  expect(serviceMark('Лечение кариеса').icon).toBe('filling')
  expect(serviceMark('КОРРЕКЦИЯ БРЕКЕТОВ').icon).toBe('braces')
  expect(serviceMark('Профессиональная чистка').icon).toBe('sparkles')
  expect(serviceMark('Удаление зуба').icon).toBe('toothOut')
  expect(serviceMark('Приём ребёнка').icon).toBe('family')
  expect(serviceMark('Имплантация').icon).toBe('implant')
  expect(serviceMark('Что-то особенное').icon).toBe('tooth')
  expect(serviceMark(undefined).icon).toBe('tooth')
})

test('у каждой причины визита свой рисунок', () => {
  const icons = Object.values(REASON_MARK).map((m) => m.icon)
  expect(new Set(icons).size).toBe(icons.length)
})
