import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { HomeLogin } from './HomeLogin'

/**
 * «Вход» в шапке главной: клиника и лаборатория выбирают свой кабинет (2026-12-28, владелец: «вход для лабораторий сделай
 * заметнее или для клиники / лаборатории»).
 */
test('«Вход»: три двери — пациент, клиника, лаборатория — и регистрация клиники или лаборатории', async () => {
  const user = userEvent.setup()
  render(<HomeLogin lang="ru" />)
  const button = screen.getByRole('button', { name: 'Вход' })
  expect(button).toHaveAttribute('aria-expanded', 'false')
  // Пока закрыто — ссылок для скринридера и Tab нет
  expect(screen.queryByRole('link')).not.toBeInTheDocument()

  await user.click(button)
  expect(button).toHaveAttribute('aria-expanded', 'true')
  const panel = within(screen.getByRole('group', { name: 'Кто входит?' }))
  expect(panel.getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
    ['ПациентМои записи, зубы и план лечения', '/my'],
    ['КлиникаВрачи, регистратура, руководитель', '/login'],
    ['ЛабораторияЗубные техники и руководитель', '/l'],
    ['Клинику', '/start?from=header'],
    ['Лабораторию', '/l?new=1'],
  ])
})

test('закрывается по Escape (фокус — обратно на кнопку), нажатием мимо и когда Tab ушёл дальше', async () => {
  const user = userEvent.setup()
  render(<><HomeLogin lang="ru" /><button type="button">Дальше на странице</button></>)
  const button = screen.getByRole('button', { name: 'Вход' })

  await user.click(button)
  await user.tab()
  expect(screen.getByRole('link', { name: /Пациент/ })).toHaveFocus()
  await user.keyboard('{Escape}')
  expect(button).toHaveAttribute('aria-expanded', 'false')
  expect(button).toHaveFocus()

  await user.click(button)
  await user.click(document.body)
  expect(button).toHaveAttribute('aria-expanded', 'false')

  await user.click(button)
  // Кнопка → пять ссылок → следующая кнопка страницы: окошко не остаётся висеть над ней
  for (let i = 0; i < 6; i++) await user.tab()
  expect(screen.getByRole('button', { name: 'Дальше на странице' })).toHaveFocus()
  expect(button).toHaveAttribute('aria-expanded', 'false')
})

test.each([
  ['ky', 'Кирүү', 'Ким кирет?', /Лаборатория.*Тиш техниктери/, 'Лабораторияны'],
  ['en', 'Log in', 'Who is logging in?', /Dental lab.*Technicians/, 'Dental lab'],
] as const)('на языке страницы (%s)', async (lang, enter, who, lab, join) => {
  const user = userEvent.setup()
  render(<HomeLogin lang={lang} />)
  await user.click(screen.getByRole('button', { name: enter }))
  const panel = within(screen.getByRole('group', { name: who }))
  expect(panel.getByRole('link', { name: lab })).toHaveAttribute('href', '/l')
  expect(panel.getByRole('link', { name: join })).toHaveAttribute('href', '/l?new=1')
})
