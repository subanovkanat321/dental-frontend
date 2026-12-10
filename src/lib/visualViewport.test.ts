import { expect, test } from 'vitest'

import { panelHeight, startVisualViewport } from './visualViewport'

test('установленное приложение залипло короче настоящего экрана — карточка до наибольшей высоты', () => {
  expect(panelHeight(760, 852, true, false)).toBe(852)
})

test('дрожание в пару пикселей — высота как есть', () => {
  expect(panelHeight(840, 852, true, false)).toBe(840)
})

test('клавиатура открыта — карточка над клавиатурой, как говорит браузер', () => {
  expect(panelHeight(500, 852, true, true)).toBe(500)
})

test('Safari и Telegram: высота законно меняется (панель адреса) — как есть', () => {
  expect(panelHeight(760, 852, false, false)).toBe(760)
})

test('ещё ничего не мерили — как есть', () => {
  expect(panelHeight(760, 0, true, false)).toBe(760)
})

test('клавиатура открылась — у страницы класс kb-open и видимая часть в --vv-*; закрылась — класса нет', () => {
  const vv = Object.assign(new EventTarget(), { height: 844, offsetTop: 0, width: 390 })
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv })
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 })
  const root = document.documentElement
  startVisualViewport()
  expect(root).not.toHaveClass('kb-open')
  // iPhone: клавиатура сжала видимую часть и сдвинула её вниз
  vv.height = 480
  vv.offsetTop = 300
  vv.dispatchEvent(new Event('resize'))
  expect(root).toHaveClass('kb-open')
  expect(root.style.getPropertyValue('--vv-top')).toBe('300px')
  expect(root.style.getPropertyValue('--vv-height')).toBe('480px')
  vv.height = 844
  vv.offsetTop = 0
  vv.dispatchEvent(new Event('resize'))
  expect(root).not.toHaveClass('kb-open')
})
