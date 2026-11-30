import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

const owner = { ...me, owner: true, platform: true }
const row: Schemas['PublicReviewQueryPlatformRow'] = {
  appointmentId: 41, clinicName: 'Улыбка Тест', author: 'Айгуль Т.', rating: 1, text: 'Грубый текст', startAt: '2026-11-20T05:00:00Z',
}

afterEach(() => {
  window.location.hash = ''
})

test('«Обратная связь → Отзывы пациентов»: владелец скрывает отзыв с причиной', async () => {
  const sent: unknown[] = []
  let hidden = false
  server.use(
    http.get('*/web/config', () => HttpResponse.json({ botUsername: 'tish_test_bot' })),
    http.get('*/api/patient/me', () => HttpResponse.json(owner)),
    http.get('*/api/platform/reviews', ({ request }) => {
      const wantHidden = new URL(request.url).searchParams.get('hidden') === 'true'
      const items = wantHidden === hidden ? [{ ...row, ...(hidden ? { hiddenAt: '2026-11-30T05:00:00Z', hiddenReason: 'мат' } : {}) }] : []
      return HttpResponse.json({ items, more: false } satisfies Schemas['PublicReviewControllerPlatformList'])
    }),
    http.put('*/api/platform/reviews/41/hidden', async ({ request }) => {
      sent.push(await request.json())
      hidden = true
      return new HttpResponse(null, { status: 204 })
    }),
  )
  window.location.hash = '/platform/feedback/reviews'
  renderApp()
  const list = await screen.findByRole('list', { name: 'Отзывы пациентов' })
  const item = within(list).getByRole('listitem')
  expect(item).toHaveTextContent('Улыбка Тест')
  expect(item).toHaveTextContent('Айгуль Т.')
  await userEvent.click(within(item).getByRole('button', { name: 'Скрыть…' }))
  await userEvent.type(within(item).getByRole('textbox', { name: /Почему скрываем/ }), 'мат')
  await userEvent.click(within(item).getByRole('button', { name: 'Скрыть отзыв' }))
  await waitFor(() => expect(sent).toEqual([{ hidden: true, reason: 'мат' }]))
  expect(await screen.findByText('Опубликованных отзывов пока нет')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Скрытые' }))
  expect(await screen.findByText(/Скрыт .* — мат/)).toBeInTheDocument()
})
