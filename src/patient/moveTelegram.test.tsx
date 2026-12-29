import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { server } from '../test/server'
import { MoveTelegram } from './MoveTelegram'

const LINK = 'https://t.me/dental_test_bot?start=ptmove_abc'
const show = (lang: 'ru' | 'ky' = 'ru') => render(<QueryClientProvider client={new QueryClient()}><MoveTelegram lang={lang} /></QueryClientProvider>)
const answers = (...states: { state: string; reason?: string }[]) => {
  const asked: unknown[] = []
  server.use(
    http.post('*/api/patient/telegram-move', () => HttpResponse.json({ link: LINK, nonce: 'abc', secondsLeft: 900 })),
    http.post('*/web/patient-telegram-move/status', async ({ request }) => { asked.push(await request.json()); return HttpResponse.json(states.length > 1 ? states.shift() : states[0]) }),
  )
  return asked
}

test('код и ссылка; в новом Telegram подтвердили — «Готово»', async () => {
  const asked = answers({ state: 'MOVED' })
  const user = userEvent.setup()
  show()
  await user.click(screen.getByRole('button', { name: 'Сменить Telegram' }))
  expect(await screen.findByRole('link', { name: LINK })).toHaveAttribute('href', LINK)
  expect(await screen.findByRole('img', { name: /QR-код/ })).toHaveAttribute('data-link', LINK)
  expect(await screen.findByText(/Кабинет теперь в новом Telegram/)).toBeInTheDocument()
  expect(asked).toEqual([{ nonce: 'abc' }])
})

test('у нового Telegram своя карточка — говорим, что делать, и можно начать снова', async () => {
  answers({ state: 'FAILED', reason: 'taken' })
  const user = userEvent.setup()
  show()
  await user.click(screen.getByRole('button', { name: 'Сменить Telegram' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Попросите клинику объединить карточки')
  expect(screen.getByRole('button', { name: 'Сменить Telegram' })).toBeEnabled()
})

test('карточки ещё нет — по-кыргызски объясняем', async () => {
  server.use(http.post('*/api/patient/telegram-move', () => HttpResponse.json({ code: 'telegram-move-empty', detail: 'нет' }, { status: 409 })))
  const user = userEvent.setup()
  show('ky')
  await user.click(screen.getByRole('button', { name: 'Telegramды алмаштыруу' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('карточкасы азырынча жок')
})
