import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'
import { expect, test, vi } from 'vitest'

import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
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

test('«План завершён» без бота: показывает поздравление с личной ссылкой на бота и открывает WhatsApp', async () => {
  const open = vi.spyOn(window, 'open').mockImplementation(() => null)
  const link = 'https://t.me/tish_test_bot?start=inv_abc'
  const sent = vi.fn()
  server.use(
    http.post('*/api/patients/7/bot-invite', () => HttpResponse.json({ url: link, expiresAt: '2026-12-11T06:00:00Z', textRu: '', textKy: '', guardian: false })),
    http.post('*/api/patients/7/bot-invite/sent', async ({ request }) => { sent(await request.json()); return HttpResponse.json({ sentAt: '2026-11-11T06:00:00Z' }) }),
  )
  render(<QueryClientProvider client={new QueryClient()}><PlanCongratsWhatsApp patientId={7} phone="996700123456" /></QueryClientProvider>)
  await userEvent.click(screen.getByRole('button', { name: /поздравить в WhatsApp/ }))
  expect(await screen.findByLabelText('Текст поздравления')).toHaveTextContent('Загляните в наш бот')
  await userEvent.click(screen.getByRole('button', { name: '💬 WhatsApp' }))
  const url = decodeURIComponent(String(open.mock.calls[0]?.[0] ?? ''))
  expect(url).toContain('996700123456')
  expect(url).toContain('лечение по плану завершено')
  expect(url).toContain(link)
  await waitForSlow(() => expect(sent).toHaveBeenCalledWith({ channel: 'WHATSAPP', lang: 'RU' }))
  open.mockRestore()
})

test('бот не настроен — поздравление всё равно готово, без ссылки', async () => {
  server.use(http.post('*/api/patients/7/bot-invite', () => HttpResponse.json({ title: 'x', status: 409 }, { status: 409 })))
  render(<QueryClientProvider client={new QueryClient()}><PlanCongratsWhatsApp patientId={7} phone="996700123456" /></QueryClientProvider>)
  await userEvent.click(screen.getByRole('button', { name: /поздравить в WhatsApp/ }))
  expect(await screen.findByLabelText('Текст поздравления')).not.toHaveTextContent('t.me')
})
