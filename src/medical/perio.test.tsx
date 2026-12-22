import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test, vi } from 'vitest'

import { createQueryClient } from '../api/queryClient'
import { server } from '../test/server'
import { PerioSheet } from './Perio'

test('пародонт: осмотр уходит шестью числами, кровоточивостью и подвижностью; закрывается после сохранения', async () => {
  let body: unknown
  server.use(http.put('*/api/patients/7/perio/16', async ({ request }) => {
    body = await request.json()
    return HttpResponse.json({ teeth: [] })
  }))
  const onClose = vi.fn()
  render(<QueryClientProvider client={createQueryClient()}><PerioSheet patientId={7} number={16} onClose={onClose} /></QueryClientProvider>)
  const user = userEvent.setup()
  const field = (name: string) => screen.getByRole('spinbutton', { name })
  await user.clear(field('Щёчная сторона, по центру, мм'))
  await user.type(field('Щёчная сторона, по центру, мм'), '6')
  await user.click(screen.getByRole('checkbox', { name: /Кровоточит/ }))
  await user.selectOptions(screen.getByRole('combobox', { name: 'Подвижность зуба' }), '2')
  await user.click(screen.getByRole('button', { name: 'Сохранить осмотр' }))
  await vi.waitUntil(() => body != null)
  expect(body).toEqual({ depths: [2, 6, 2, 2, 2, 2], bleeding: true, mobility: 2 })
  expect(onClose).toHaveBeenCalled()
})

test('пародонт: пустое или больше 15 мм — «Сохранить» недоступно', async () => {
  render(<QueryClientProvider client={createQueryClient()}><PerioSheet patientId={7} number={16} onClose={() => {}} /></QueryClientProvider>)
  const user = userEvent.setup()
  const first = screen.getByRole('spinbutton', { name: 'Щёчная сторона, дистально, мм' })
  await user.clear(first)
  expect(screen.getByRole('button', { name: 'Сохранить осмотр' })).toBeDisabled()
  await user.type(first, '16')
  expect(screen.getByRole('button', { name: 'Сохранить осмотр' })).toBeDisabled()
})
