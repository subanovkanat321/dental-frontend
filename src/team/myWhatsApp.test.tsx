import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { MyWhatsApp } from './MyWhatsApp'

type Line = Schemas['WhatsAppAdminMyLineView']

/** «Мой профиль → Мой WhatsApp» (V440 бэкенда): номера вымышленные. */
const NONE: Line = {
  mode: 'DOCTORS', available: true, signup: { appId: '1', configId: '2', graphVersion: 'v23.0' }, connected: false, working: false,
  coexistence: false, tokenInvalid: false, approved: 0, pending: 0, rejected: 0, total: 24, clinicNumber: true,
}
const MINE: Line = {
  ...NONE, connected: true, working: true, displayPhone: '+996 555 220 033', approved: 20, pending: 4,
  bookingLink: 'https://wa.me/996555220033?text=test',
}

function renderMine(line: Line) {
  server.use(http.get('*/api/clinic/whatsapp/mine', () => HttpResponse.json(line)))
  return render(<QueryClientProvider client={createQueryClient({ queries: { retry: false } })}><MyWhatsApp /></QueryClientProvider>)
}

afterEach(() => { delete window.FB })

test('клиника на одном номере, у врача номера нет — раздела нет', async () => {
  let asked = false
  server.use(http.get('*/api/clinic/whatsapp/mine', () => {
    asked = true
    return HttpResponse.json({ ...NONE, mode: 'CLINIC' } satisfies Line)
  }))
  render(<QueryClientProvider client={createQueryClient({ queries: { retry: false } })}><MyWhatsApp /></QueryClientProvider>)
  await waitForSlow(() => expect(asked).toBe(true))
  expect(screen.queryByRole('region', { name: 'Мой WhatsApp' })).not.toBeInTheDocument()
})

test('не подключён: «Подключить WhatsApp» → окно Meta → код на сервер → номер и статусы шаблонов', async () => {
  const bodies: unknown[] = []
  server.use(http.post('*/api/clinic/whatsapp/mine/signup', async ({ request }) => {
    bodies.push(await request.json())
    return HttpResponse.json(MINE)
  }))
  window.FB = {
    init: vi.fn(),
    login: (callback: (r: { authResponse?: { code?: string } | null }) => void) => {
      window.dispatchEvent(new MessageEvent('message', { origin: 'https://www.facebook.com', data: JSON.stringify({
        type: 'WA_EMBEDDED_SIGNUP', event: 'FINISH', data: { phone_number_id: '991100220033', waba_id: '881100220033' } }) }))
      callback({ authResponse: { code: 'test-code' } })
    },
  }
  const user = userEvent.setup()
  renderMine(NONE)
  const box = await screen.findByRole('region', { name: 'Мой WhatsApp' })
  expect(box).toHaveTextContent('Без номера сообщения уходят с номера клиники')
  await user.click(screen.getByRole('button', { name: 'Подключить WhatsApp' }))
  expect(await screen.findByText('+996 555 220 033')).toBeInTheDocument()
  expect(bodies).toEqual([{ code: 'test-code', wabaId: '881100220033', phoneNumberId: '991100220033', coexistence: false }])
  expect(box).toHaveTextContent('утверждено 20 из 24 · на проверке у Meta 4')
  expect(screen.getByRole('button', { name: 'Обновить статусы' })).toBeInTheDocument()
})

test('подключён: ссылка «Записаться в WhatsApp» копируется, «Отключить» — с вопросом', async () => {
  let off = 0
  server.use(http.post('*/api/clinic/whatsapp/mine/disconnect', () => {
    off++
    return HttpResponse.json({ view: NONE } satisfies Schemas['WhatsAppAdminMyDisconnected'])
  }))
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  const user = userEvent.setup()
  renderMine(MINE)
  await user.click(await screen.findByRole('button', { name: 'Скопировать ссылку «Записаться в WhatsApp»' }))
  expect(await navigator.clipboard.readText()).toBe(MINE.bookingLink)
  await user.click(screen.getByRole('button', { name: 'Отключить' }))
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining('пойдут с номера клиники'))
  await waitForSlow(() => expect(off).toBe(1))
  expect(await screen.findByRole('button', { name: 'Подключить WhatsApp' })).toBeInTheDocument()
  confirm.mockRestore()
})

test('Meta сбросила доступ — предупреждение и «Подключить заново»', async () => {
  renderMine({ ...MINE, tokenInvalid: true, working: false })
  expect(await screen.findByRole('alert')).toHaveTextContent('Подключите номер заново')
  expect(screen.getByRole('button', { name: 'Подключить заново' })).toBeInTheDocument()
})
