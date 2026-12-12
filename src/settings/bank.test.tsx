import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

/**
 * «Интеграции → Банк: оплата по QR» (V443): MKassa первой — переключатель и памятка; банки — «скоро» до договора; доступный
 * провайдер (на ноутбуке — тестовый банк) подключается формой, а секреты обратно не приходят. Данные вымышленные.
 */

type Bank = Schemas['AcquiringServiceBankView']

const base: Bank = {
  connected: false, working: false, keyPresent: true, mkassa: false,
  providers: [
    { code: 'mbank', name: 'MBank', kind: 'BANK', available: false },
    { code: 'optima', name: 'Optima Bank', kind: 'BANK', available: false },
    { code: 'gopay', name: 'GoPay', kind: 'AGGREGATOR', available: false },
    { code: 'sandbox', name: 'Тестовый банк', kind: 'TEST', available: true },
  ],
}

afterEach(() => { window.location.hash = '' })

test('MKassa: включить переключателем, памятка про QR и «Мой профиль»; банки — «скоро»', async () => {
  let bank = base
  const sent: unknown[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/clinic/bank', () => HttpResponse.json(bank)),
    http.put('*/api/clinic/bank/mkassa', async ({ request }) => {
      const body = await request.json() as { on: boolean }
      sent.push(body)
      bank = { ...bank, mkassa: body.on }
      return HttpResponse.json(bank)
    }),
  )
  window.location.hash = '/settings/integrations/bank'
  renderApp()
  const mkassa = await screen.findByRole('region', { name: 'MKassa' })
  expect(mkassa).toHaveTextContent('О клинике → Предоплата за запись → QR банка с суммой')
  expect(mkassa).toHaveTextContent('Мой профиль')
  await userEvent.click(within(mkassa).getByRole('switch', { name: /У нас MKassa/ }))
  expect(sent).toEqual([{ on: true }])
  expect(await within(mkassa).findByRole('switch', { name: /У нас MKassa/ })).toBeChecked()

  const banks = screen.getByRole('region', { name: 'Банки' })
  expect(banks).toHaveTextContent('нужен договор на QR-эквайринг с API и уведомлениями; напишите нам')
  expect(within(banks).getAllByText('скоро')).toHaveLength(3)
  expect(screen.getByRole('region', { name: 'Что спросить у банка' })).toHaveTextContent('webhook')
})

test('тестовый банк: форма подключения, в ответе — только «подключено» и адрес уведомлений', async () => {
  let bank = base
  const sent: Record<string, unknown>[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/clinic/bank', () => HttpResponse.json(bank)),
    http.put('*/api/clinic/bank', async ({ request }) => {
      sent.push(await request.json() as Record<string, unknown>)
      bank = { ...bank, connected: true, working: true, provider: 'sandbox', providerName: 'Тестовый банк',
        connectedAt: '2026-12-10T04:00:00Z', webhookUrl: 'https://tish.test/api/bank/webhook/sandbox/1' }
      return HttpResponse.json(bank)
    }),
  )
  window.location.hash = '/settings/integrations/bank'
  const user = userEvent.setup()
  renderApp()
  const banks = await screen.findByRole('region', { name: 'Банки' })
  await user.click(within(banks).getByRole('button', { name: 'Подключить' }))
  const form = within(banks).getByRole('form', { name: 'Подключить Тестовый банк' })
  await user.type(within(form).getByLabelText('Идентификатор мерчанта'), 'demo-merchant')
  await user.type(within(form).getByLabelText('Секрет подписи уведомлений'), 'demo-secret-1234567890')
  await user.click(within(form).getByRole('button', { name: 'Подключить' }))
  const connected = await screen.findByRole('region', { name: 'Подключённый банк' })
  expect(connected).toHaveTextContent('Подключён с')
  expect(connected).toHaveTextContent('/api/bank/webhook/sandbox/1')
  expect(sent[0]).toMatchObject({ provider: 'sandbox', merchantId: 'demo-merchant', webhookSecret: 'demo-secret-1234567890' })
  expect(connected).not.toHaveTextContent('demo-secret')
})
