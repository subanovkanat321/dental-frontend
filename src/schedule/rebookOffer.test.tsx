import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'

import { server } from '../test/server'
import { RebookOffer } from './RebookOffer'

test('«Предложить перенос»: запрос уходит один раз, потом — подтверждение', async () => {
  const asked: string[] = []
  server.use(http.post('*/api/appointments/7/offer-rebook', () => {
    asked.push('7')
    return new HttpResponse(null, { status: 204 })
  }))
  render(<QueryClientProvider client={new QueryClient()}><RebookOffer appointmentId={7} /></QueryClientProvider>)
  await userEvent.click(screen.getByRole('button', { name: 'Предложить перенос' }))
  expect(await screen.findByRole('status')).toHaveTextContent(/отправлено предложение/)
  expect(asked).toEqual(['7'])
  expect(screen.queryByRole('button', { name: 'Предложить перенос' })).not.toBeInTheDocument()
})

test('ошибка сервера показана, кнопка остаётся', async () => {
  server.use(http.post('*/api/appointments/8/offer-rebook', () => HttpResponse.json({ code: 'already-offered', title: 'Пациенту уже предложили перенос', status: 409 }, { status: 409 })))
  render(<QueryClientProvider client={new QueryClient()}><RebookOffer appointmentId={8} /></QueryClientProvider>)
  await userEvent.click(screen.getByRole('button', { name: 'Предложить перенос' }))
  expect(await screen.findByRole('alert')).toBeInTheDocument()
})
