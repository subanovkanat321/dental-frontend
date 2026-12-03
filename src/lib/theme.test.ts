import { accentChoice, applyLook, setAccentChoice } from './theme'

// «Цвет программы» (2026-12-03): синий по умолчанию, бирюзовый — по выбору; выбор — на устройстве (не данные пациента)
afterEach(() => {
  localStorage.clear()
  delete document.documentElement.dataset.accent
})

test('по умолчанию — синий: data-accent=blue на <html> без сохранённого выбора', () => {
  expect(accentChoice()).toBe('blue')
  applyLook()
  expect(document.documentElement.dataset.accent).toBe('blue')
})

test('бирюзовый ставится сразу и запоминается; обратно на синий — тоже', () => {
  setAccentChoice('teal')
  expect(document.documentElement.dataset.accent).toBe('teal')
  expect(localStorage.getItem('dental.accent')).toBe('teal')
  // Новая загрузка: applyLook из main.tsx берёт сохранённое
  delete document.documentElement.dataset.accent
  applyLook()
  expect(document.documentElement.dataset.accent).toBe('teal')
  setAccentChoice('blue')
  expect(document.documentElement.dataset.accent).toBe('blue')
  expect(accentChoice()).toBe('blue')
})

test('чужое значение в хранилище — синий', () => {
  localStorage.setItem('dental.accent', 'purple')
  applyLook()
  expect(document.documentElement.dataset.accent).toBe('blue')
})
