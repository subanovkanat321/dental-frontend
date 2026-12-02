import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { Privacy, Terms } from './Legal'
import { PRIVACY, TERMS } from './legal/content'

beforeEach(() => {
  localStorage.clear()
  window.history.replaceState(null, '', '/privacy')
})

test('/privacy: оглавление, все разделы, честный список сервисов, пометка-черновик и подсвеченные места для реквизитов', async () => {
  const { container } = render(<Privacy />)
  expect(screen.getByRole('heading', { level: 1, name: 'Политика конфиденциальности Tish' })).toBeInTheDocument()
  const toc = screen.getByRole('navigation', { name: 'Содержание' })
  expect(within(toc).getAllByRole('link')).toHaveLength(PRIVACY.ru.sections.length)
  for (const s of PRIVACY.ru.sections) expect(screen.getByRole('heading', { level: 2, name: s.title })).toBeInTheDocument()
  // Владельцу видно, что текст ещё проверяет юрист, и что не заполнено
  expect(screen.getByRole('note')).toHaveTextContent('юрист')
  expect(container.querySelectorAll('mark.legal-todo').length).toBeGreaterThan(3)
  // То, что правда в коде: SMS нет, в push FCM нет данных пациента, ИИ и WhatsApp — по выбору клиники
  const text = document.body.textContent ?? ''
  expect(text).toContain('SMS Tish не отправляет')
  expect(text).toContain('без имён, телефонов и времени')
  expect(text).toMatch(/Anthropic.*только если руководитель клиники включил ИИ/)
  expect(text).toMatch(/Meta.*только если клиника сама подключила/)
  expect(screen.getByRole('link', { name: 'Удаление аккаунта' })).toHaveAttribute('href', '/account-delete')

  await userEvent.click(screen.getByRole('button', { name: 'Кыргызча' }))
  expect(screen.getByRole('heading', { level: 1, name: PRIVACY.ky.title })).toBeInTheDocument()
  expect(document.documentElement.lang).toBe('ky')
})

test('/privacy?lang=ky — сразу на кыргызском (ссылка из карточки магазина)', () => {
  window.history.replaceState(null, '', '/privacy?lang=ky')
  render(<Privacy />)
  expect(screen.getByRole('heading', { level: 1, name: PRIVACY.ky.title })).toBeInTheDocument()
})

test('ru и ky — одни и те же разделы', () => {
  for (const docs of [PRIVACY, TERMS]) expect(docs.ky.sections.map((s) => s.id)).toEqual(docs.ru.sections.map((s) => s.id))
})

test('/terms: условия со ссылкой на политику', () => {
  render(<Terms />)
  expect(screen.getByRole('heading', { level: 1, name: 'Условия использования Tish' })).toBeInTheDocument()
  expect(screen.getByText(/не ставит диагнозов/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Политика конфиденциальности' })).toHaveAttribute('href', '/privacy')
})
