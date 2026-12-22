import { render, screen } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { server } from '../test/server'
import { TelegramWaiting } from './TelegramWaiting'

/** В карточке видны все Telegram-аккаунты: привязанный и тот, что тоже делился номером (одна карточка — один привязанный). */
test('карточка показывает привязанный Telegram и ещё не привязанные', async () => {
  server.use(http.get('*/api/patients/5/telegram-accounts', () => HttpResponse.json(
    { linked: true, linkedName: 'Канат', others: [{ firstName: 'Dana', sharedAt: '2026-12-21T06:00:00Z' }] } satisfies Schemas['PatientServiceAccounts'])))
  render(<QueryClientProvider client={createQueryClient({ queries: { retry: false } })}><TelegramWaiting patientId={5} canLink /></QueryClientProvider>)
  const list = await screen.findByRole('list', { name: 'Telegram-аккаунты' })
  expect(list).toHaveTextContent('Привязан: «Канат»')
  expect(list).toHaveTextContent('не привязан: «Dana»')
})
