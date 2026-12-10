import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { appointment, me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

/**
 * «Ещё» на телефоне (2026-12-10): кружки-истории («Что нового» из новостей Tish и «Как сделать»), «Моя клиника сегодня»,
 * под плитками — «Совет дня» с «Другой совет» и «Новости Tish». Данные вымышленные.
 */

type Me = Schemas['BookingViewsMe']
const assistant: Me = { ...me, admin: false, reception: false, doctorId: undefined, assistantOf: [1] }

const NEWS: Schemas['TishNewsControllerView'] = { news: [
  { id: 'g-2', sentAt: '2026-12-10T04:00:00Z', title: '📲 QR на оплату', text: 'В карточке приёма — «QR на оплату».' },
  { id: '2026-12-09-sklad', sentAt: '2026-12-09T04:00:00Z', title: '🛍 Склад: материалы и товары', text: 'Две вкладки.' },
  { id: '2026-12-08-x', sentAt: '2026-12-08T04:00:00Z', title: '🗓 Рабочее время', text: '' },
] }

function phone() {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('max-width: 760px'), addEventListener() {}, removeEventListener() {} }))
}

function as(who: Me, news = NEWS) {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/tish-news', () => HttpResponse.json(news)),
    http.get('*/api/appointments/requests/count', () => HttpResponse.json({ count: 2 })),
    http.get('*/api/appointments', ({ request }) => {
      const doctor = Number(new URL(request.url).searchParams.get('doctorId'))
      return HttpResponse.json(doctor === 1
        ? [appointment(11, 1, '09:00', 'Тестова Айпери', { status: 'DONE' }), appointment(12, 1, '11:00', 'Примеров Бакыт'),
          appointment(13, 1, '12:00', 'Образцова Жылдыз', { status: 'CANCELLED' })]
        : [])
    }),
    http.get('*/api/appointments/revenue', () => HttpResponse.json({ from: '2026-12-10', to: '2026-12-10', totalSom: 12500, paidCount: 1, unpaidCount: 0, freeCount: 0,
      prepaidCount: 0, byMethod: {}, days: [] })),
  )
}

beforeEach(phone)

afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})

async function openMore() {
  window.location.hash = '/more'
  renderApp()
  return screen.findByRole('region', { name: 'Ещё разделы' })
}

test('руководитель: истории, «Моя клиника сегодня» с выручкой, совет дня и две новости; «Все новости» — остальные', async () => {
  as(me)
  const page = await openMore()
  const stories = within(page).getByRole('list', { name: /^Истории/ })
  expect(await within(stories).findByRole('button', { name: 'Что нового · новое' })).toBeInTheDocument()
  expect(within(stories).getByRole('button', { name: 'Касса · новое' })).toBeInTheDocument()

  const today = within(page).getByRole('region', { name: 'Моя клиника сегодня' })
  // Отменённые не в счёт: 2 приёма, 1 пришёл; заявки — с сервера; выручка — тем, кто видит деньги
  expect(await within(today).findByRole('button', { name: '2 приёма' })).toBeInTheDocument()
  expect(within(today).getByRole('button', { name: '1 пришли' })).toBeInTheDocument()
  expect(await within(today).findByRole('button', { name: '2 заявки' })).toBeInTheDocument()
  await userEvent.click(await within(today).findByRole('button', { name: /^12\s500 выручка/ }))
  expect(window.location.hash).toBe('#/cash')
})

test('«Совет дня»: «Другой совет» показывает следующий; «Новости Tish»: две, раскрыть текст, «Все новости»', async () => {
  as(me)
  const page = await openMore()
  const tipBlock = within(page).getByText('Совет дня').closest('section')!
  const first = within(tipBlock).getByRole('heading').textContent
  await userEvent.click(within(tipBlock).getByRole('button', { name: 'Другой совет' }))
  expect(within(tipBlock).getByRole('heading').textContent).not.toBe(first)

  const news = await within(page).findByRole('region', { name: 'Новости Tish' })
  expect(within(news).getAllByRole('listitem')).toHaveLength(2)
  const item = within(news).getByRole('button', { name: /QR на оплату/ })
  expect(item).toHaveAttribute('aria-expanded', 'false')
  await userEvent.click(item)
  expect(item).toHaveAttribute('aria-expanded', 'true')
  await userEvent.click(within(news).getByRole('button', { name: 'Все новости · 3' }))
  expect(within(news).getAllByRole('listitem')).toHaveLength(3)
})

test('ассистент: без выручки и «Касса» в историях; нет новостей — нет «Что нового» и блока новостей', async () => {
  as(assistant, { news: [] })
  const page = await openMore()
  const today = within(page).getByRole('region', { name: 'Моя клиника сегодня' })
  expect(await within(today).findByRole('button', { name: '2 приёма' })).toBeInTheDocument()
  expect(within(today).queryByRole('button', { name: /выручка/ })).not.toBeInTheDocument()
  const stories = within(page).getByRole('list', { name: /^Истории/ })
  expect(within(stories).queryByRole('button', { name: /^Касса/ })).not.toBeInTheDocument()
  expect(within(stories).queryByRole('button', { name: /^Что нового/ })).not.toBeInTheDocument()
  expect(within(page).queryByRole('region', { name: 'Новости Tish' })).not.toBeInTheDocument()
})

test('«Сайт клиники»: адрес на виду, «Открыть» и «Поделиться»; «Настроить» — только руководителю', async () => {
  as({ ...me, clinic: { ...me.clinic!, code: 'smile' } })
  const open = vi.fn()
  vi.stubGlobal('open', open)
  const page = await openMore()
  const site = within(page).getByRole('region', { name: 'Сайт клиники' })
  expect(within(site).getByRole('link', { name: `${window.location.host}/smile` })).toHaveAttribute('href', `${window.location.origin}/c/smile`)
  await userEvent.click(within(site).getByRole('button', { name: 'Открыть' }))
  expect(open).toHaveBeenCalledWith(`${window.location.origin}/c/smile`, '_blank', 'noopener')
  expect(within(site).getByRole('button', { name: 'Настроить ›' })).toBeInTheDocument()
})

test('«Сайт клиники»: у ассистента без «Настроить»; без кода клиники — блока нет', async () => {
  as({ ...assistant, clinic: { ...me.clinic!, code: 'smile' } })
  const page = await openMore()
  const site = within(page).getByRole('region', { name: 'Сайт клиники' })
  expect(within(site).queryByRole('button', { name: 'Настроить ›' })).not.toBeInTheDocument()
})

test('«Сайт клиники»: у клиники нет кода — блока нет', async () => {
  as(me)
  const page = await openMore()
  await within(page).findByRole('region', { name: 'Моя клиника сегодня' })
  expect(within(page).queryByRole('region', { name: 'Сайт клиники' })).not.toBeInTheDocument()
})
