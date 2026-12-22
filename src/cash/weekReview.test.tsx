import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { WeekReviewTile } from './WeekReviewTile'

test('«Разобрать неделю»: итог и дела от ИИ; без ИИ — понятная ошибка', async () => {
  const body: Schemas['WeekReviewView'] = { summary: 'Идёт ровно', actions: [{ title: 'Позвонить неподтвердившим', why: 'Из 7 записей 3 без ответа' }] }
  server.use(http.post('*/api/finance/week-review', () => HttpResponse.json(body)))
  render(<QueryClientProvider client={new QueryClient()}><WeekReviewTile /></QueryClientProvider>)
  await userEvent.click(screen.getByRole('button', { name: '✨ Разобрать неделю' }))
  expect(await screen.findByText('Идёт ровно')).toBeInTheDocument()
  expect(screen.getByText('Позвонить неподтвердившим')).toBeInTheDocument()

  server.use(http.post('*/api/finance/week-review', () => HttpResponse.json({ code: 'ai-unavailable', detail: 'ИИ сейчас недоступен — разбор недели не получится, попробуйте позже' }, { status: 409 })))
  await userEvent.click(screen.getByRole('button', { name: '✨ Обновить разбор' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('ИИ сейчас недоступен')
})
