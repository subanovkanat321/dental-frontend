import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { appointment, me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'

/**
 * «Ещё» на телефоне (2026-12-10): карусель «Новости и советы» (2026-12-12; новости Tish, советы, «Как сделать»),
 * «Моя клиника сегодня», «Сайт клиники». Сама карусель — more/carousel.test.tsx. Данные вымышленные.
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

/** Все слайды карусели по порядку: «подпись|заголовок» (листаем стрелкой «›»). */
async function slidesOf(page: HTMLElement): Promise<string[]> {
  const carousel = await within(page).findByRole('region', { name: 'Новости и советы' })
  const n = Number(/из (\d+)/.exec(within(carousel).getByRole('group').getAttribute('aria-label')!)![1])
  const out: string[] = []
  for (let k = 0; k < n; k++) {
    out.push(`${carousel.querySelector('.promo-label')!.textContent}|${carousel.querySelector('.promo-title')!.textContent}`)
    if (n > 1) await userEvent.click(within(carousel).getByRole('button', { name: 'Следующий слайд' }))
  }
  return out
}

test('руководитель: сверху карусель «Новости и советы» (новые новости — первыми), «Моя клиника сегодня» с выручкой', async () => {
  as(me)
  const page = await openMore()
  // Кружков-историй, «Совета дня» и «Новостей Tish» отдельными блоками больше нет — всё в карусели
  expect(within(page).queryByRole('list', { name: /^Истории/ })).not.toBeInTheDocument()
  expect(within(page).queryByRole('region', { name: 'Новости Tish' })).not.toBeInTheDocument()
  const carousel = await within(page).findByRole('region', { name: 'Новости и советы' })
  await waitForSlow(() => expect(carousel.querySelector('.promo-title')?.textContent).toBe('QR на оплату'))
  const slides = await slidesOf(page)
  expect(slides.slice(0, 3)).toEqual(['Новость · новое|QR на оплату', 'Новость · новое|Склад: материалы и товары', 'Новость · новое|Рабочее время'])
  expect(slides).toContain('Как сделать|Касса')
  expect(slides.some((x) => x.startsWith('Совет|'))).toBe(true)

  const today = within(page).getByRole('region', { name: 'Моя клиника сегодня' })
  // Отменённые не в счёт: 2 приёма, 1 пришёл; заявки — с сервера; выручка — тем, кто видит деньги
  expect(await within(today).findByRole('button', { name: '2 приёма' })).toBeInTheDocument()
  expect(within(today).getByRole('button', { name: '1 пришли' })).toBeInTheDocument()
  expect(await within(today).findByRole('button', { name: '2 заявки' })).toBeInTheDocument()
  await userEvent.click(await within(today).findByRole('button', { name: /^12\s500 выручка/ }))
  expect(window.location.hash).toBe('#/cash')
})

test('ассистент: без выручки и без «Касса» в карусели; нет новостей — карусель из советов и «Как сделать»', async () => {
  as(assistant, { news: [] })
  const page = await openMore()
  const today = within(page).getByRole('region', { name: 'Моя клиника сегодня' })
  expect(await within(today).findByRole('button', { name: '2 приёма' })).toBeInTheDocument()
  expect(within(today).queryByRole('button', { name: /выручка/ })).not.toBeInTheDocument()
  const slides = await slidesOf(page)
  // Советы и «Как сделать» перемешаны (с 2026-12-17 порядок каждый заход свой) — первым может быть любой из них
  expect(slides[0]).toMatch(/^(Совет|Как сделать)\|/)
  expect(slides.some((x) => x.startsWith('Совет|'))).toBe(true)
  expect(slides).not.toContain('Как сделать|Касса')
  expect(slides.some((x) => x.startsWith('Новость'))).toBe(false)
})

test('под плитками — строки «Сайт клиники» и «Мой профиль врача»: адрес, «Поделиться», «›» настроить', async () => {
  as({ ...me, clinic: { ...me.clinic!, code: 'smile' } })
  const page = await openMore()
  const links = within(page).getByRole('list', { name: 'Мои ссылки' })
  // Плитки — выше ссылок: их видно на первом экране
  const grid = page.querySelector('.more-grid')!
  expect(grid.compareDocumentPosition(links) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(within(links).getByRole('link', { name: `${window.location.host}/smile` })).toHaveAttribute('href', `${window.location.origin}/c/smile`)
  expect(within(links).getByRole('link', { name: `${window.location.host}/c/smile/d/1` }))
    .toHaveAttribute('href', `${window.location.origin}/c/smile/d/1?from=doctor`)
  expect(within(links).getByRole('button', { name: 'Сайт клиники: поделиться' })).toBeInTheDocument()
  expect(within(links).getByRole('button', { name: 'Настроить сайт клиники' })).toBeInTheDocument()
  await userEvent.click(within(links).getByRole('button', { name: 'Настроить мой профиль врача' }))
  expect(window.location.hash).toBe('#/me/profile')
})

test('«Поделиться» без системного меню — копирует ссылку на профиль врача', async () => {
  as({ ...me, clinic: { ...me.clinic!, code: 'smile' } })
  const writeText = vi.fn(() => Promise.resolve())
  vi.stubGlobal('navigator', { ...navigator, share: undefined, clipboard: { writeText } })
  const page = await openMore()
  const links = within(page).getByRole('list', { name: 'Мои ссылки' })
  await userEvent.click(within(links).getByRole('button', { name: 'Мой профиль врача: поделиться' }))
  expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/c/smile/d/1?from=doctor`)
  expect(await within(links).findByRole('status')).toHaveTextContent('скопирована')
})

test('ассистент: только «Сайт клиники» без «Настроить»; без кода клиники — строк нет', async () => {
  as({ ...assistant, clinic: { ...me.clinic!, code: 'smile' } })
  const page = await openMore()
  const links = within(page).getByRole('list', { name: 'Мои ссылки' })
  expect(within(links).getAllByRole('listitem')).toHaveLength(1)
  expect(within(links).queryByRole('button', { name: 'Настроить сайт клиники' })).not.toBeInTheDocument()
})

test('у клиники нет кода — ссылок нет', async () => {
  as(me)
  const page = await openMore()
  await within(page).findByRole('region', { name: 'Моя клиника сегодня' })
  expect(within(page).queryByRole('list', { name: 'Мои ссылки' })).not.toBeInTheDocument()
})

test('поиск — сразу под аватаром, выше карусели и плиток', async () => {
  as(me)
  const page = await openMore()
  const search = within(page).getByRole('button', { name: 'Поиск по Tish' })
  const grid = page.querySelector('.more-grid')!
  expect(search.compareDocumentPosition(grid) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  const promo = page.querySelector('.promo')
  if (promo) expect(search.compareDocumentPosition(promo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
})

test('руководитель-не-врач: строка «Профили врачей» — лист врачей со ссылками, «Поделиться» и «›»', async () => {
  as({ ...me, doctorId: undefined, clinic: { ...me.clinic!, code: 'smile' },
    doctors: [...me.doctors!, { id: 3, fullName: 'Уволен Тестов', active: false, telegramLinked: false }] })
  const writeText = vi.fn(() => Promise.resolve())
  vi.stubGlobal('navigator', { ...navigator, share: undefined, clipboard: { writeText } })
  const page = await openMore()
  const links = within(page).getByRole('list', { name: 'Мои ссылки' })
  expect(within(links).queryByText('Мой профиль врача')).not.toBeInTheDocument()
  const row = within(links).getByText('Профили врачей').closest('li')!
  expect(row).toHaveTextContent('2 врача')
  await userEvent.click(within(row).getByRole('button', { name: 'Открыть' }))
  const sheet = await screen.findByRole('dialog', { name: 'Профили врачей' })
  const list = within(sheet).getByRole('list', { name: 'Страницы врачей' })
  expect(within(list).getAllByRole('listitem')).toHaveLength(2)
  expect(within(list).getByRole('link', { name: 'Дастан Т.: открыть страницу' }))
    .toHaveAttribute('href', `${window.location.origin}/c/smile/d/2?from=doctor`)
  await userEvent.click(within(list).getByRole('button', { name: 'Дастан Т.: поделиться' }))
  expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/c/smile/d/2?from=doctor`)
  await userEvent.click(within(list).getByRole('button', { name: 'Айгерим Садыкова: настроить профиль' }))
  expect(window.location.hash).toMatch(/^#\/clinic\/staff/)
})

test('руководитель-врач: и «Мой профиль врача», и «Профили врачей»', async () => {
  as({ ...me, clinic: { ...me.clinic!, code: 'smile' } })
  const page = await openMore()
  const links = within(page).getByRole('list', { name: 'Мои ссылки' })
  expect(within(links).getByText('Мой профиль врача')).toBeInTheDocument()
  expect(within(links).getByText('Профили врачей')).toBeInTheDocument()
})

test('врач без руководства — только свой профиль', async () => {
  as({ ...me, admin: false, clinic: { ...me.clinic!, code: 'smile' } })
  const page = await openMore()
  const links = within(page).getByRole('list', { name: 'Мои ссылки' })
  expect(within(links).getByText('Мой профиль врача')).toBeInTheDocument()
  expect(within(links).queryByText('Профили врачей')).not.toBeInTheDocument()
})
