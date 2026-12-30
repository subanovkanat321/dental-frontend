import { afterEach, expect, test } from 'vitest'

import { hashParts, isDownloadPath, isLoginPath, questionsKindInHash, setQuestionsKindInHash } from './route'

test('вход — «/login» в любом виде, как набирают; остальное — нет', () => {
  for (const p of ['/login', '/login/', '/Login', '/LOGIN/', '/%D0%B2%D1%85%D0%BE%D0%B4', '/crm', '/admin/']) expect(isLoginPath(p)).toBe(true)
  for (const p of ['/', '/clinics', '/loginx', '/c/abc']) expect(isLoginPath(p)).toBe(false)
})

test('«Скачать Tish» — /app, /download, /скачать; остальное — нет', () => {
  for (const p of ['/app', '/app/', '/APP', '/download', '/%D1%81%D0%BA%D0%B0%D1%87%D0%B0%D1%82%D1%8C']) expect(isDownloadPath(p)).toBe(true)
  for (const p of ['/', '/apps', '/app/x', '/login']) expect(isDownloadPath(p)).toBe(false)
})

afterEach(() => window.history.replaceState(null, '', '/'))

/**
 * Переезды 2026-12-09 («расположи по смыслу», «убери дубли»): старые адреса — закладки, кнопки бота, руководство — ведут на
 * новые места, адрес заменяется на месте (без лишнего шага «назад»).
 */
test.each([
  ['#/patients/calls', '#/patients/tasks'],
  ['#/patients/leads', '#/patients/tasks'],
  ['#/schedule/calls', '#/patients/tasks'],
  ['#/patients/opinions', '#/patients/questions/opinions'],
  ['#/patients/beforeafter', '#/clinic/beforeafter'],
])('старый адрес %s ведёт в %s', (from, to) => {
  window.history.replaceState(null, '', `/${from}`)
  const length = window.history.length
  const [page, item] = hashParts()
  expect(window.location.hash).toBe(to)
  expect([page, item]).toEqual(to.slice(2).split('/').slice(0, 2))
  expect(window.history.length).toBe(length)
})

test('«Вопросы»: «Запросы города» — третьим куском адреса; «Из бота» — без него', () => {
  window.history.replaceState(null, '', '/#/patients/opinions')
  expect(questionsKindInHash()).toBe('opinions')
  setQuestionsKindInHash('bot')
  expect(window.location.hash).toBe('#/patients/questions')
  expect(questionsKindInHash()).toBeNull()
  setQuestionsKindInHash('opinions')
  expect(window.location.hash).toBe('#/patients/questions/opinions')
  // Не в «Вопросах» — адрес не трогаем
  window.history.replaceState(null, '', '/#/patients/tasks')
  setQuestionsKindInHash('opinions')
  expect(window.location.hash).toBe('#/patients/tasks')
})
