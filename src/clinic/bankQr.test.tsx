import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { createQueryClient } from '../api/queryClient'
import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { BankQrField } from './BankQrField'

function show() {
  const client = createQueryClient({ queries: { retry: false } })
  return render(<QueryClientProvider client={client}><BankQrField /></QueryClientProvider>)
}

test('«QR банка с суммой»: вставили ссылку — сервер проверил и показал получателя; ошибка — под полем', async () => {
  const sent: unknown[] = []
  server.use(http.put('*/api/clinic/bank-qr', async ({ request }) => {
    const body = (await request.json()) as { bankQr: string }
    sent.push(body)
    if (!body.bankQr.includes('#000201')) {
      return HttpResponse.json({ status: 422, detail: 'Ошибка', errors: [{ field: 'bankQr', message: 'Это не QR оплаты по стандарту Нацбанка — скопируйте ссылку из QR вашего банка' }] },
        { status: 422 })
    }
    return HttpResponse.json({ link: body.bankQr, bankName: 'MBank', recipient: 'Стоматология Тест', doctorIds: [] } satisfies Schemas['PayRequisitesControllerClinicBankQr'])
  }))
  show()
  const field = await screen.findByLabelText('Ссылка из QR банка')
  await userEvent.type(field, 'https://tish.kg/c/test')
  await userEvent.click(screen.getByRole('button', { name: 'Сохранить QR' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('не QR оплаты по стандарту Нацбанка')

  await userEvent.clear(field)
  await userEvent.type(field, 'https://app.mbank.kg/qr/#000201')
  await userEvent.click(screen.getByRole('button', { name: 'Сохранить QR' }))
  expect(await screen.findByText(/✅ Добавлен: Стоматология Тест · MBank/)).toBeInTheDocument()
  expect(sent).toHaveLength(2)
})
