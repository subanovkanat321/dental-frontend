import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'
import { expect, test, vi } from 'vitest'

import { server } from '../test/server'
import { PlanCongrats, PlanCongratsWhatsApp } from './PlanCongrats'

test('«План завершён»: отправляет поздравление один раз и показывает подтверждение', async () => {
  let calls = 0
  server.use(http.post('*/api/patients/7/plan/congratulate', () => { calls++; return new HttpResponse(null, { status: 204 }) }))
  render(<QueryClientProvider client={new QueryClient()}><PlanCongrats patientId={7} /></QueryClientProvider>)
  await userEvent.click(screen.getByRole('button', { name: /План завершён/ }))
  expect(await screen.findByRole('status')).toHaveTextContent('Поздравление отправлено')
  expect(calls).toBe(1)
  expect(screen.queryByRole('button')).toBeNull()
})

test('«План завершён»: ошибка сервера показывается под кнопкой', async () => {
  server.use(http.post('*/api/patients/7/plan/congratulate', () => HttpResponse.json(
    { type: 'about:blank', title: 'Conflict', status: 409, code: 'already-sent', detail: 'Поздравление этому пациенту уже отправлено' }, { status: 409 })))
  render(<QueryClientProvider client={new QueryClient()}><PlanCongrats patientId={7} /></QueryClientProvider>)
  await userEvent.click(screen.getByRole('button', { name: /План завершён/ }))
  expect(await screen.findByRole('alert')).toHaveTextContent(/уже отправлено/)
})

test('«План завершён» без бота: кнопка открывает WhatsApp с готовым поздравлением', async () => {
  const open = vi.spyOn(window, 'open').mockImplementation(() => null)
  render(<PlanCongratsWhatsApp phone="996700123456" />)
  await userEvent.click(screen.getByRole('button', { name: /поздравить в WhatsApp/ }))
  const url = String(open.mock.calls[0]?.[0] ?? '')
  expect(url).toContain('996700123456')
  expect(decodeURIComponent(url)).toContain('лечение по плану завершено')
  open.mockRestore()
})
