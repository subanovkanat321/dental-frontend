import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { ClinicAwards, DoctorAwards } from './ClinicAwards'
import type { ClinicPage } from './web'

/** Вымышленная клиника: лицензия клиники и диплом врача. */
const page: ClinicPage = {
  name: 'Тест', settingUp: false, services: [],
  doctors: [{ id: 7, fullName: 'Айгуль Тестова', pageUrl: '/c/test1/d/7' }],
  awards: [
    { id: 1, url: '/web/clinic-awards/1', title: 'Лицензия Минздрава КР' },
    { id: 2, url: '/web/clinic-awards/2', title: 'Диплом конгресса', year: 2025, doctorId: 7 },
  ],
}

test('сайт клиники: карточки с подписью, годом и врачом; нажатие — крупно, листается, Esc закрывает', async () => {
  const user = userEvent.setup()
  render(<ClinicAwards d={page} lang="ru" id="nagrady" />)
  const section = screen.getByRole('region', { name: 'Сертификаты и награды' })
  expect(within(section).getByText('Документы · 2 документа')).toBeInTheDocument()
  expect(within(section).getByRole('img', { name: 'Лицензия Минздрава КР' })).toHaveAttribute('src', '/web/clinic-awards/1')
  expect(within(section).getByText('2025')).toBeInTheDocument()
  expect(within(section).getByRole('link', { name: 'Айгуль Тестова' })).toHaveAttribute('href', '/c/test1/d/7')

  await user.click(within(section).getByRole('button', { name: 'Диплом конгресса · 2025 — открыть крупно' }))
  const dialog = screen.getByRole('dialog')
  expect(dialog).toHaveTextContent('Диплом конгресса · 2025 · 2 / 2')
  await user.click(within(dialog).getByRole('button', { name: 'Следующее' }))
  expect(dialog).toHaveTextContent('Лицензия Минздрава КР · 1 / 2')
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('нет показанных — раздела нет; кыргызский и английский заголовки', () => {
  const { container } = render(<ClinicAwards d={{ ...page, awards: [] }} lang="ru" />)
  expect(container).toBeEmptyDOMElement()
  render(<ClinicAwards d={page} lang="ky" />)
  expect(screen.getByRole('heading', { name: 'Сертификаттар жана сыйлыктар' })).toBeInTheDocument()
  render(<ClinicAwards d={page} lang="en" />)
  expect(screen.getByRole('heading', { name: 'Certificates and awards' })).toBeInTheDocument()
})

test('страница врача: свой раздел, без ссылки на врача; пусто — ничего', () => {
  const { container } = render(<DoctorAwards awards={[]} lang="ru" />)
  expect(container).toBeEmptyDOMElement()
  render(<DoctorAwards awards={[page.awards![1]!]} lang="ru" />)
  expect(screen.getByRole('heading', { name: 'Сертификаты и награды' })).toBeInTheDocument()
  expect(screen.getByRole('img', { name: 'Диплом конгресса' })).toBeInTheDocument()
  expect(screen.queryByRole('link')).toBeNull()
})
