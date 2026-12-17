import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, openItem, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'

afterEach(() => { window.location.hash = '' })

const READY: Schemas['AiReadinessView'] = {
  percent: 63,
  items: [
    { id: 'ADDRESS', title: 'Адрес клиники', why: '«Где вы находитесь?»', done: true },
    { id: 'HOURS', title: 'Часы работы клиники', why: '«До скольки работаете?» — сейчас часы по умолчанию', done: false },
    { id: 'PRICES', title: 'Цены у услуг', why: '«Сколько стоит?»', done: false, count: '3 из 10' },
  ],
}

test('«ИИ-админ готов на N%»: процент с сервера, что заполнить — ссылками в нужный раздел', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/bot-ai/readiness', () => HttpResponse.json(READY)),
  )
  renderApp()
  openItem('ai')
  const card = await screen.findByRole('region', { name: 'Готовность ИИ-админа' })
  expect(await within(card).findByText('🤖 ИИ-админ готов на 63%')).toBeInTheDocument()
  expect(within(card).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '63')
  const todo = within(card).getByRole('list', { name: 'Что заполнить' })
  // Готовое в списке не показываем
  expect(within(todo).queryByText('Адрес клиники')).not.toBeInTheDocument()
  expect(todo).toHaveTextContent('(3 из 10)')
  await userEvent.click(within(todo).getByRole('button', { name: 'Часы работы клиники' }))
  await waitForSlow(() => expect(window.location.hash).toContain('hours'))
})
