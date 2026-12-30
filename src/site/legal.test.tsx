import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { AccountDelete, Privacy, Terms } from './Legal'
import { DELETION, PRIVACY, TERMS } from './legal/content'

beforeEach(() => {
  localStorage.clear()
  window.history.replaceState(null, '', '/privacy')
})

test('/privacy: оглавление, все разделы, честный список сервисов, без «черновика» и незаполненных мест', async () => {
  const { container } = render(<Privacy />)
  expect(screen.getByRole('heading', { level: 1, name: 'Политика конфиденциальности Tish' })).toBeInTheDocument()
  const toc = screen.getByRole('navigation', { name: 'Содержание' })
  expect(within(toc).getAllByRole('link')).toHaveLength(PRIVACY.ru.sections.length)
  for (const s of PRIVACY.ru.sections) expect(screen.getByRole('heading', { level: 2, name: s.title })).toBeInTheDocument()
  // Посетитель не видит ни «черновика», ни «[заполнит владелец …]» — ни на русском, ни на кыргызском
  expect(screen.queryByRole('note')).toBeNull()
  expect(container.querySelectorAll('mark.legal-todo')).toHaveLength(0)
  expect(JSON.stringify([PRIVACY, TERMS])).not.toContain('заполнит владелец')
  expect(document.body.textContent).toContain('Удалить мои данные')
  expect(document.body.textContent).toContain('tish.kg.app@gmail.com')
  // То, что правда в коде: SMS нет, в push FCM нет данных пациента, ИИ и WhatsApp — по выбору клиники
  const text = document.body.textContent ?? ''
  expect(text).toContain('SMS Tish не отправляет')
  expect(text).toContain('без имён, телефонов и времени')
  expect(text).toMatch(/Anthropic.*только если в клинике включён ИИ.*может выключить/)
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
  for (const docs of [PRIVACY, TERMS, DELETION]) expect(docs.ky.sections.map((s) => s.id)).toEqual(docs.ru.sections.map((s) => s.id))
})

test('/terms: условия со ссылкой на политику', () => {
  render(<Terms />)
  expect(screen.getByRole('heading', { level: 1, name: 'Условия использования Tish' })).toBeInTheDocument()
  expect(screen.getByText(/не ставит диагнозов/)).toBeInTheDocument()
  expect(screen.getByText(/за неиспользованные дни не возвращаются/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Политика конфиденциальности' })).toHaveAttribute('href', '/privacy')
})

test('/account-delete: как удалить аккаунт, клинику и данные пациента; после удаления — «Ваш аккаунт удалён», без пометки-черновика', () => {
  window.history.replaceState(null, '', '/account-delete?done=1')
  render(<AccountDelete />)
  expect(screen.getByRole('heading', { level: 1, name: 'Как удалить аккаунт Tish' })).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('Ваш аккаунт удалён')
  expect(screen.queryByRole('note')).not.toBeInTheDocument()
  expect(screen.getByText(/«Мой профиль» → внизу «Удалить аккаунт»/)).toBeInTheDocument()
  expect(screen.getByText(/Попросить удалить клинику/)).toBeInTheDocument()
})
