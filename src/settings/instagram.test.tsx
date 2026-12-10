import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { instagramTexts } from './instagram'

/** «Привлечение пациентов → Instagram» (шаг 0 «Instagram Direct»): ссылка записи и готовые тексты — с данными клиники, «Скопировать» кладёт их в буфер. Клиника вымышленная. */
afterEach(() => {
  window.location.hash = ''
})

const clinic: Schemas['ClinicView'] = {
  ...me.clinic!, code: 'smile7', brandName: 'Стоматология «Улыбка»', city: 'Бишкек', address: 'ул. Тестовая, 1',
  mapUrl: 'https://2gis.kg/bishkek/firm/1', phones: ['+996 555 000 111'],
}

test('ссылка, приветствие, 4 частых вопроса и шапка — с названием, адресом и ссылкой клиники; копируются одной кнопкой', async () => {
  window.location.hash = '/settings/attract/instagram'
  server.use(http.get('*/api/patient/me', () => HttpResponse.json({ ...me, clinic } satisfies Schemas['BookingViewsMe'])))
  const user = userEvent.setup()
  renderApp()
  const link = `${window.location.origin}/c/smile7?from=instagram#book`
  expect(await screen.findByRole('link', { name: link })).toHaveAttribute('href', link)

  await user.click(screen.getByRole('button', { name: 'Скопировать: ссылка на запись' }))
  expect(await screen.findByText('Скопировано — вставьте в Instagram')).toBeInTheDocument()
  await expect(navigator.clipboard.readText()).resolves.toBe(link)

  // Приветствие — с названием и ссылкой
  const greeting = screen.getByRole('region', { name: '2. Приветствие в Директ' })
  expect(greeting).toHaveTextContent('Здравствуйте! Это Стоматология «Улыбка».')
  await user.click(within(greeting).getByRole('button', { name: 'Скопировать: приветствие' }))
  const copied = await navigator.clipboard.readText()
  expect(copied).toContain(link)
  expect(copied).toContain('Стоматология «Улыбка»')

  // Частые вопросы: четыре, вопрос и ответ копируются отдельно
  const faq = screen.getByRole('region', { name: '3. Частые вопросы' })
  for (const q of ['Сколько стоит?', 'Есть свободное время?', 'Где вы находитесь?', 'Записаться']) expect(within(faq).getByText(q)).toBeInTheDocument()
  await user.click(within(faq).getByRole('button', { name: 'Скопировать вопрос: Где вы находитесь?' }))
  await expect(navigator.clipboard.readText()).resolves.toBe('Где вы находитесь?')
  await user.click(within(faq).getByRole('button', { name: 'Скопировать: ответ на «Где вы находитесь?»' }))
  const where = await navigator.clipboard.readText()
  expect(where).toContain('Наш адрес: Бишкек, ул. Тестовая, 1.')
  expect(where).toContain('https://2gis.kg/bishkek/firm/1')
  expect(where).toContain(link)

  // Шапка профиля
  await user.click(screen.getByRole('button', { name: 'Скопировать: строка для шапки профиля' }))
  await expect(navigator.clipboard.readText()).resolves.toBe('Стоматология «Улыбка» · Бишкек, ул. Тестовая, 1\nЗапись онлайн — по ссылке ниже')
})

test('без страницы записи — подсказка, где её завести', async () => {
  window.location.hash = '/settings/attract/instagram'
  server.use(http.get('*/api/patient/me', () => HttpResponse.json({ ...me, clinic: { ...me.clinic!, code: undefined } } satisfies Schemas['BookingViewsMe'])))
  renderApp()
  expect(await screen.findByText(/У клиники ещё нет страницы записи/)).toBeInTheDocument()
})

test('тексты не обещают лечения, шапка — не длиннее 150 знаков, без адреса — ссылка на страницу', () => {
  const t = instagramTexts('https://tish.kg', 'abc', { ...clinic, address: undefined, city: undefined, brandName: 'Клиника '.repeat(30) })
  expect(t.bio.length).toBeLessThanOrEqual(150)
  expect(t.faq[2]!.a).toContain('Адрес и карта — на нашей странице: https://tish.kg/c/abc?from=instagram#book')
  expect(t.faq[0]!.a).toContain('врач назовёт после осмотра')
  for (const text of [t.greeting, ...t.faq.map((f) => f.a)]) expect(text).not.toMatch(/вылечим|гарантир|диагноз/i)
})
