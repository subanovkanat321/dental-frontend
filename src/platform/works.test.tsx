import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

const row: Schemas['BeforeAfterModerationRow'] = {
  publicId: '0b6f8a52-1c1e-4b7a-9d55-3f2f3c1a7e10', clinicId: 7, clinicName: 'Улыбка Тест', doctorName: 'Айгерим Садыкова',
  publishedAt: '2026-12-10T08:00:00Z', thumbUrl: '/api/platform/before-after/works/0b6f8a52-1c1e-4b7a-9d55-3f2f3c1a7e10/thumb',
}

afterEach(() => {
  window.location.hash = ''
})

function serve(owner: boolean) {
  const sent: unknown[] = []
  let hidden = false
  server.use(
    http.get('*/web/config', () => HttpResponse.json({ botUsername: 'tish_test_bot' })),
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, platform: true, owner })),
    http.get('*/api/platform/before-after/works', ({ request }) => {
      const wantHidden = new URL(request.url).searchParams.get('hidden') === 'true'
      const items = wantHidden === hidden
        ? [{ ...row, ...(hidden ? { hiddenAt: '2026-12-17T05:00:00Z', hiddenReason: 'Видно лицо или приметы пациента' } : {}) }] : []
      return HttpResponse.json({ items, more: false } satisfies Schemas['BeforeAfterModerationPage'])
    }),
    http.put(`*/api/platform/before-after/works/${row.publicId}/hidden`, async ({ request }) => {
      const body = await request.json() as { hidden: boolean }
      sent.push(body)
      hidden = body.hidden
      return new HttpResponse(null, { status: 204 })
    }),
  )
  return sent
}

test('«Обратная связь → До и после»: менеджер скрывает работу с причиной и возвращает', async () => {
  const sent = serve(false)
  window.location.hash = '/platform/feedback/works'
  renderApp()
  const list = await screen.findByRole('list', { name: 'Работы до и после' })
  const item = within(list).getByRole('listitem')
  expect(item).toHaveTextContent('Улыбка Тест')
  expect(item).toHaveTextContent('врач Айгерим Садыкова')
  expect(within(item).getByRole('img')).toHaveAttribute('src', row.thumbUrl)
  await userEvent.click(within(item).getByRole('button', { name: 'Скрыть с сайта…' }))
  const form = within(item).getByRole('form', { name: 'Скрыть с сайта' })
  // Без причины не скрыть
  expect(within(form).getByRole('button', { name: 'Скрыть с сайта' })).toBeDisabled()
  await userEvent.click(within(form).getByRole('button', { name: 'Видно лицо или приметы пациента' }))
  await userEvent.click(within(form).getByRole('button', { name: 'Скрыть с сайта' }))
  await waitFor(() => expect(sent).toEqual([{ hidden: true, reason: 'Видно лицо или приметы пациента' }]))
  expect(await screen.findByText('Работ на сайтах клиник пока нет')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Скрытые' }))
  expect(await screen.findByText(/Скрыта .* — Видно лицо или приметы пациента/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Вернуть на сайт' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Вернуть' }))
  await waitFor(() => expect(sent).toHaveLength(2))
  expect(sent[1]).toEqual({ hidden: false })
})
