import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { appointment, me, renderApp } from '../test/fixtures'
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

test('«Все оценки»: владелец скрывает тестовую оценку без текста — причина одной кнопкой', async () => {
  const sent: unknown[] = []
  server.use(
    http.get('*/web/config', () => HttpResponse.json({ botUsername: 'tish_test_bot' })),
    http.get('*/api/patient/me', () => HttpResponse.json(owner)),
    http.get('*/api/platform/reviews', ({ request }) => {
      const all = new URL(request.url).searchParams.get('all') === 'true'
      const items = all ? [{ ...row, appointmentId: 42, text: undefined, doctorName: 'Дастан Примеров' }] : []
      return HttpResponse.json({ items, more: false } satisfies Schemas['PublicReviewControllerPlatformList'])
    }),
    http.put('*/api/platform/reviews/42/hidden', async ({ request }) => {
      sent.push(await request.json())
      return new HttpResponse(null, { status: 204 })
    }),
  )
  window.location.hash = '/platform/feedback/reviews'
  renderApp()
  expect(await screen.findByText('Опубликованных отзывов пока нет')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Все оценки' }))
  const item = within(await screen.findByRole('list', { name: 'Отзывы пациентов' })).getByRole('listitem')
  expect(item).toHaveTextContent('врач Дастан Примеров')
  expect(item).toHaveTextContent('Оценка без текста на сайте')
  await userEvent.click(within(item).getByRole('button', { name: 'Скрыть оценку…' }))
  await userEvent.click(within(item).getByRole('button', { name: 'Тестовая оценка' }))
  await userEvent.click(within(item).getByRole('button', { name: 'Скрыть оценку' }))
  await waitFor(() => expect(sent).toEqual([{ hidden: true, reason: 'Тестовая оценка' }]))
})

test('«Все оценки»: владелец меняет звёзды с причиной одной кнопкой, у изменённой — пометка', async () => {
  const sent: unknown[] = []
  let changed = false
  server.use(
    http.get('*/web/config', () => HttpResponse.json({ botUsername: 'tish_test_bot' })),
    http.get('*/api/patient/me', () => HttpResponse.json(owner)),
    http.get('*/api/platform/reviews', () => HttpResponse.json({
      items: [{ ...row, appointmentId: 43, text: undefined, ...(changed ? { rating: 5, ratingChangedAt: '2026-12-03T05:00:00Z' } : {}) }],
      more: false,
    } satisfies Schemas['PublicReviewControllerPlatformList'])),
    http.put('*/api/platform/reviews/43/rating', async ({ request }) => {
      sent.push(await request.json())
      changed = true
      return new HttpResponse(null, { status: 204 })
    }),
  )
  window.location.hash = '/platform/feedback/reviews'
  renderApp()
  // «Отзывы словами» — без «Изменить»: эти кнопки в «Все оценки»
  const first = within(await screen.findByRole('list', { name: 'Отзывы пациентов' })).getByRole('listitem')
  expect(within(first).queryByRole('button', { name: 'Изменить оценку…' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Все оценки' }))
  const item = within(await screen.findByRole('list', { name: 'Отзывы пациентов' })).getByRole('listitem')
  expect(item).not.toHaveTextContent('изменено владельцем платформы')
  await userEvent.click(await within(item).findByRole('button', { name: 'Изменить оценку…' }))
  const dialog = await screen.findByRole('dialog', { name: 'Изменить оценку' })
  const save = within(dialog).getByRole('button', { name: 'Сохранить оценку' })
  await userEvent.click(within(dialog).getByRole('button', { name: '5 из 5' }))
  expect(save).toBeDisabled() // без причины не сохранить
  await userEvent.click(within(dialog).getByRole('button', { name: 'Тестовая оценка' }))
  await userEvent.click(save)
  await waitFor(() => expect(sent).toEqual([{ rating: 5, reason: 'Тестовая оценка' }]))
  expect(await screen.findByText(/изменено владельцем платформы/)).toBeInTheDocument()
  expect(screen.queryByRole('dialog', { name: 'Изменить оценку' })).not.toBeInTheDocument()
})

test('«Все оценки»: «Сбросить оценку…» — подтверждение с причиной', async () => {
  const sent: unknown[] = []
  server.use(
    http.get('*/web/config', () => HttpResponse.json({ botUsername: 'tish_test_bot' })),
    http.get('*/api/patient/me', () => HttpResponse.json(owner)),
    http.get('*/api/platform/reviews', () => HttpResponse.json({
      items: sent.length ? [] : [{ ...row, appointmentId: 44 }], more: false,
    } satisfies Schemas['PublicReviewControllerPlatformList'])),
    http.post('*/api/platform/reviews/44/rating/reset', async ({ request }) => {
      sent.push(await request.json())
      return new HttpResponse(null, { status: 204 })
    }),
  )
  window.location.hash = '/platform/feedback/reviews'
  renderApp()
  await screen.findByRole('list', { name: 'Отзывы пациентов' })
  await userEvent.click(screen.getByRole('button', { name: 'Все оценки' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Сбросить оценку…' }))
  const dialog = await screen.findByRole('dialog', { name: 'Сбросить оценку' })
  expect(dialog).toHaveTextContent('как будто пациент не оценивал')
  await userEvent.type(within(dialog).getByRole('textbox', { name: /Причина/ }), 'По просьбе пациента')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Сбросить оценку' }))
  await waitFor(() => expect(sent).toEqual([{ reason: 'По просьбе пациента' }]))
  expect(await screen.findByText('Оценок пока нет')).toBeInTheDocument()
})

describe('карточка приёма: «Изменить / Сбросить оценку» — только владельцу платформы', () => {
  // Тестовая оценка 1 ⭐ по ссылке /r/ с текстом (вымышленный пациент)
  const rated = appointment(10, 1, '00:05', 'Бакыт М.', {
    status: 'DONE', version: 1, rating: 1, ratingVia: 'PAGE', reviewComment: 'Проверка, тестовый отзыв',
  })

  function backend(user: Schemas['BookingViewsMe']) {
    const sent: unknown[] = []
    server.use(
      http.get('*/api/patient/me', () => HttpResponse.json(user)),
      http.get('*/api/appointments', ({ request }) => HttpResponse.json(Number(new URL(request.url).searchParams.get('doctorId')) === 1
        ? [sent.length ? { ...rated, rating: undefined, ratingVia: undefined, reviewComment: undefined } : rated] : [])),
      http.post('*/api/platform/reviews/10/rating/reset', async ({ request }) => {
        sent.push(await request.json())
        return new HttpResponse(null, { status: 204 })
      }),
    )
    return sent
  }

  test('сотрудник клиники (и руководитель) кнопок не видит', async () => {
    backend({ ...me, owner: true })
    renderApp()
    await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
    const panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
    expect(within(panel).getByLabelText('Оценка пациента: 1 из 5')).toBeInTheDocument()
    expect(within(panel).queryByRole('button', { name: 'Изменить оценку…' })).not.toBeInTheDocument()
    expect(within(panel).queryByRole('button', { name: 'Сбросить оценку…' })).not.toBeInTheDocument()
  })

  test('владелец платформы сбрасывает тестовую оценку по ссылке — пропадает и текст пациента', async () => {
    const sent = backend(owner)
    renderApp()
    await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
    const panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
    expect(panel).toHaveTextContent('Проверка, тестовый отзыв')
    expect(within(panel).getByRole('button', { name: 'Изменить оценку…' })).toBeInTheDocument()
    await userEvent.click(within(panel).getByRole('button', { name: 'Сбросить оценку…' }))
    const dialog = await screen.findByRole('dialog', { name: 'Сбросить оценку' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Тестовая оценка' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Сбросить оценку' }))
    await waitFor(() => expect(sent).toEqual([{ reason: 'Тестовая оценка' }]))
    await waitFor(() => expect(panel).not.toHaveTextContent('Проверка, тестовый отзыв'))
    expect(within(panel).queryByLabelText(/Оценка пациента/)).not.toBeInTheDocument()
  })
})
