import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { me } from '../test/fixtures'
import { server } from '../test/server'
import { DoctorBookingLink } from './DoctorBookingLink'
import type { Doctor } from './PhoneParts'

/** «Моя ссылка для записи»: врач и клиника вымышленные. */
const ME: Schemas['BookingViewsMe'] = { ...me, clinic: { ...me.clinic!, code: 'abc123' } }
const DOCTOR: Doctor = { id: 7, fullName: 'Бермет Касымова', active: true, telegramLinked: true }

function page(extra: Partial<Schemas['DoctorPagesPage']> = {}): Schemas['DoctorPagesPage'] {
  return {
    id: 7, fullName: 'Бермет Касымова', languages: [], services: [], rating: { count: 0 }, reviews: [], clinicName: 'Тест',
    clinicUrl: '/c/abc123', clinicListed: true, pageUrl: '/c/abc123/d/7', bookingUrl: '/c/abc123/d/7#book', works: [], awards: [], ...extra,
  }
}

function renderLink(o: { me?: Schemas['BookingViewsMe']; doctor?: Doctor; page?: Schemas['DoctorPagesPage']; specialty?: string } = {}) {
  server.use(
    http.get('*/web/doctor', () => HttpResponse.json(o.page ?? page())),
    http.get('*/api/doctors/7/site-profile', () => HttpResponse.json({ languages: [], specialty: o.specialty } satisfies Schemas['DoctorProfile'])),
  )
  return render(<QueryClientProvider client={createQueryClient({ queries: { retry: false } })}>
    <DoctorBookingLink doctor={o.doctor ?? DOCTOR} me={o.me ?? ME} self />
  </QueryClientProvider>)
}

const LINK = `${window.location.origin}/c/abc123/d/7?from=doctor`

test('ссылка врача, «Скопировать» кладёт её в буфер, «Открыть», QR и подсказки куда поставить', async () => {
  const user = userEvent.setup()
  renderLink({ doctor: { ...DOCTOR, photoUrl: '/p/7.jpg' }, specialty: 'Ортодонт' })
  expect(screen.getByRole('link', { name: LINK.replace(/^https?:\/\//, '') })).toHaveAttribute('href', LINK)
  expect(screen.getByRole('link', { name: 'Открыть' })).toHaveAttribute('href', LINK)
  expect(screen.getByText(/Instagram/)).toBeInTheDocument()
  expect(screen.getByText(/WhatsApp/)).toBeInTheDocument()
  expect(screen.getByText(/QR на визитке/)).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Скопировать' }))
  expect(await navigator.clipboard.readText()).toBe(LINK)
  expect(screen.getByRole('status')).toHaveTextContent('Ссылка скопирована')

  // QR — той же ссылкой (метка канала внутри: запись попадёт в «По ссылке врача»)
  expect(await screen.findByRole('img', { name: 'QR-код записи к врачу' })).toHaveAttribute('data-link', LINK)
  expect(screen.getByRole('button', { name: 'Скачать QR' })).toBeInTheDocument()
  // Всё заполнено — только галочки
  const status = await screen.findByRole('list', { name: 'Страница врача' })
  expect(status).toHaveTextContent('Страница открыта, онлайн-запись работает')
  expect(status).toHaveTextContent('Фото есть')
  expect(status).toHaveTextContent('Специализация указана')
})

test('«Поделиться» — только где есть navigator.share (телефон): ссылка уходит в меню «Поделиться»', async () => {
  const shared: ShareData[] = []
  Object.defineProperty(navigator, 'share', { configurable: true, value: (d: ShareData) => { shared.push(d); return Promise.resolve() } })
  try {
    const user = userEvent.setup()
    renderLink()
    await user.click(screen.getByRole('button', { name: 'Поделиться' }))
    expect(shared).toEqual([expect.objectContaining({ url: LINK })])
  } finally {
    Reflect.deleteProperty(navigator, 'share')
  }
})

test('чего не хватает: нет фото и специализации, клиника ещё не видна пациентам — подсказки, руководителю — куда нажать', async () => {
  renderLink({ me: { ...ME, clinic: { ...ME.clinic!, settingUp: true } }, page: page({ bookingUrl: undefined }) })
  const status = await screen.findByRole('list', { name: 'Страница врача' })
  expect(await screen.findByText(/Нет специализации/)).toBeInTheDocument()
  expect(status).toHaveTextContent('Клиника пока не видна пациентам')
  expect(status).toHaveTextContent('Нет фото')
  expect(screen.getByRole('button', { name: '«О клинике» → «Показать пациентам»' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Загрузить фото' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Заполнить' })).toBeInTheDocument()
})

test('врач скрыт — ссылки нет, объяснение; без кода клиники — ничего', () => {
  const { unmount } = renderLink({ doctor: { ...DOCTOR, active: false } })
  expect(screen.getByText(/Врач скрыт/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Скопировать' })).not.toBeInTheDocument()
  unmount()
  const { container } = renderLink({ me })
  expect(container).toBeEmptyDOMElement()
})
