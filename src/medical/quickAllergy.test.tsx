import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import type { ReactNode } from 'react'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { QuickAllergy } from './QuickAllergy'

// «＋ Аллергия» в карточке пациента — в ту же анкету. Пациент вымышленный (5)
type An = Schemas['AnamnesisView']

const allergyItem = (o: Partial<Schemas['AnamnesisItem']> = {}): Schemas['AnamnesisItem'] => ({
  questionId: 11, code: 'ALLERGY', section: 'QUESTION', kind: 'CHECK_TEXT', title: '⚠️ Есть аллергия?', label: '⚠️ Аллергия',
  alert: true, yes: false, who: 'ALL', ...o,
})

function wrap(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

test('«＋ Аллергия»: кнопки складываются в текст; сохраняется в анкету', async () => {
  let body: unknown
  server.use(http.put('*/api/patients/:id/anamnesis/allergy', async ({ request }) => {
    body = await request.json()
    return HttpResponse.json({ items: [allergyItem({ yes: true, text: 'лидокаин, латекс' })] } satisfies An)
  }))
  wrap(<QuickAllergy patientId={5} an={{ items: [allergyItem()] }} />)
  await userEvent.click(screen.getByRole('button', { name: '＋ Аллергия' }))
  const dialog = screen.getByRole('dialog', { name: 'Аллергия' })
  // Пусто — главная кнопка «Аллергий нет»
  expect(within(dialog).getByRole('button', { name: 'Аллергий нет' })).toBeInTheDocument()
  await userEvent.click(within(dialog).getByRole('button', { name: /Лидокаин/ }))
  await userEvent.click(within(dialog).getByRole('button', { name: /Латекс/ }))
  expect(within(dialog).getByLabelText('На что аллергия')).toHaveValue('лидокаин, латекс')
  // Повторное нажатие убирает
  await userEvent.click(within(dialog).getByRole('button', { name: /Латекс/ }))
  await userEvent.click(within(dialog).getByRole('button', { name: /Латекс/ }))
  await userEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(body).toEqual({ text: 'лидокаин, латекс' }))
})

test('«Аллергий нет» — отметка; потом спокойная строка «проверено», аллергия есть — кнопки нет', async () => {
  let body: unknown
  server.use(http.put('*/api/patients/:id/anamnesis/allergy', async ({ request }) => {
    body = await request.json()
    return HttpResponse.json({ items: [allergyItem()], noAllergyAt: '2026-12-14T05:00:00Z' } satisfies An)
  }))
  const view = wrap(<QuickAllergy patientId={5} an={{ items: [allergyItem()] }} />)
  await userEvent.click(screen.getByRole('button', { name: '＋ Аллергия' }))
  await userEvent.click(screen.getByRole('button', { name: 'Аллергий нет' }))
  await waitForSlow(() => expect(body).toEqual({ none: true }))
  view.unmount()

  const checked = wrap(<QuickAllergy patientId={5} an={{ items: [allergyItem()], noAllergyAt: '2026-12-14T05:00:00Z' }} />)
  expect(screen.getByRole('button', { name: /Аллергий нет · проверено 14 дек 2026/ })).toBeInTheDocument()
  checked.unmount()

  wrap(<QuickAllergy patientId={5} an={{ items: [allergyItem({ yes: true, text: 'йод' })] }} />)
  expect(screen.queryByRole('button', { name: /Аллергия/ })).not.toBeInTheDocument()
})
