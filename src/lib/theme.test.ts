import { accentChoice, applyLook, setAccentChoice } from './theme'

// «Цвет программы»: бирюзовый по умолчанию (с 2026-12-10; с 2026-12-03 был синий), синий — по выбору; выбор — на устройстве
afterEach(() => {
  localStorage.clear()
  delete document.documentElement.dataset.accent
})

test('по умолчанию — бирюзовый: data-accent=teal на <html> без сохранённого выбора', () => {
  expect(accentChoice()).toBe('teal')
  applyLook()
  expect(document.documentElement.dataset.accent).toBe('teal')
})

test('явно выбранный синий остаётся синим после смены цвета по умолчанию', () => {
  localStorage.setItem('dental.accent', 'blue')
  applyLook()
  expect(document.documentElement.dataset.accent).toBe('blue')
})

test('синий ставится сразу и запоминается; обратно на бирюзовый — тоже', () => {
  setAccentChoice('blue')
  expect(document.documentElement.dataset.accent).toBe('blue')
  expect(localStorage.getItem('dental.accent')).toBe('blue')
  // Новая загрузка: applyLook из main.tsx берёт сохранённое
  delete document.documentElement.dataset.accent
  applyLook()
  expect(document.documentElement.dataset.accent).toBe('blue')
  setAccentChoice('teal')
  expect(document.documentElement.dataset.accent).toBe('teal')
  expect(accentChoice()).toBe('teal')
})

test('чужое значение в хранилище — бирюзовый', () => {
  localStorage.setItem('dental.accent', 'purple')
  applyLook()
  expect(document.documentElement.dataset.accent).toBe('teal')
})
