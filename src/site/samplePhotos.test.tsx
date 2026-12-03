import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { SAMPLES } from '../lib/samplePhotos'
import { server } from '../test/server'
import { ClinicSite } from './ClinicSite'
import type { ClinicPage } from './web'

/**
 * Фото-примеры и рисунки врачей на сайте клиники (lib/samplePhotos, lib/DoctorArt): своих фото нет — примеры с плашкой
 * «Фото-пример»; хоть одно своё — только свои. Клиника и врачи вымышленные.
 */
afterEach(() => {
  window.history.replaceState(null, '', '/')
  localStorage.clear()
})

const page: ClinicPage = {
  name: 'Улыбка Тест', city: 'Бишкек', address: 'ул. Тестовая 1', phones: ['996555000111'], settingUp: false,
  doctors: [{ fullName: 'Айгерим Тестова', id: 5 }, { fullName: 'Бакыт Тестов', id: 6, photoUrl: '/web/doc/6' }],
  services: [{ name: 'Осмотр', durationMinutes: 30, priceSom: 500, group: 'EXAM' }],
}

function serve(data: ClinicPage) {
  window.history.replaceState(null, '', '/c/test1')
  server.use(
    http.get('*/web/clinic', () => HttpResponse.json(data)),
    http.get('*/web/prices/clinic/*', () => HttpResponse.json([])),
    http.get('*/web/free-today', () => HttpResponse.json([])),
  )
}

const gallery = async () => (await screen.findByRole('heading', { level: 2, name: /стоматология|наша клиника/ })).closest('section')!

test('своих фото нет: первый экран, «О клинике» и галерея — фото-примеры, на каждом «Фото-пример», alt «Пример фото стоматологии»', async () => {
  serve(page)
  const user = userEvent.setup()
  render(<ClinicSite />)
  const g = await gallery()
  // Заголовок не говорит «наша клиника» — и строкой сказано, что это примеры
  expect(within(g).getByRole('heading', { level: 2 })).toHaveTextContent('Какой бывает хорошая стоматология')
  expect(g).toHaveTextContent('Это фото-примеры — клиника скоро добавит фото своих кабинетов.')
  const imgs = within(g).getAllByRole('img')
  expect(imgs).toHaveLength(SAMPLES.length)
  for (const img of imgs) {
    expect(img.getAttribute('alt')).toMatch(/^Пример фото стоматологии: /)
    expect(img).toHaveAttribute('loading', 'lazy')
    expect(img.getAttribute('srcset')).toMatch(/-600\.webp 600w, .*-1200\.webp 1200w$/)
  }
  expect(within(g).getAllByText('Фото-пример')).toHaveLength(SAMPLES.length)
  // Плашка — и в первом экране, и в «О клинике» (2 фото)
  const hero = screen.getByRole('heading', { level: 1, name: 'Улыбка Тест' }).closest('section')!
  expect(within(hero).getByText('Фото-пример')).toBeInTheDocument()
  expect(within(hero).getByRole('img', { name: 'Пример фото стоматологии: Кабинет лечения' })).toBeInTheDocument()
  const about = document.querySelector('.cs-about-photos')!
  expect(within(about as HTMLElement).getAllByText('Фото-пример')).toHaveLength(2)
  // Полноэкранный просмотр тоже говорит «Фото-пример»
  await user.click(within(g).getByRole('button', { name: 'Пример фото стоматологии: Инструменты — открыть' }))
  expect(screen.getByRole('dialog')).toHaveTextContent(`Фото-пример · Инструменты · 3 / ${SAMPLES.length}`)
})

test('одно своё фото — на сайте только оно: без примеров и плашек, заголовок «наша клиника»', async () => {
  serve({ ...page, photos: [{ id: 1, url: '/web/clinic-photos/1', caption: 'Холл' }] })
  render(<ClinicSite />)
  const g = await gallery()
  expect(within(g).getByRole('heading', { level: 2 })).toHaveTextContent('Какая она — наша клиника')
  expect(within(g).getAllByRole('img')).toHaveLength(1)
  expect(document.querySelector('.cs-sample-badge')).toBeNull()
  expect(document.querySelector('img[src*="/samples/"]')).toBeNull()
})

test('врач без фото — рисунок (не фото), врач с фото — его фото; рисунок у врача всегда один и тот же', async () => {
  serve(page)
  const { unmount } = render(<ClinicSite />)
  const card = (await screen.findByRole('heading', { level: 3, name: 'Айгерим Тестова' })).closest('article')!
  const art = card.querySelector('svg.doctor-art')!
  expect(art).toHaveAttribute('aria-hidden', 'true')
  const variant = art.getAttribute('data-hair')
  expect(['long', 'bun', 'bob', 'scarf']).toContain(variant)
  const withPhoto = screen.getByRole('heading', { level: 3, name: 'Бакыт Тестов' }).closest('article')!
  expect(withPhoto.querySelector('img')).toHaveAttribute('src', '/web/doc/6')
  expect(withPhoto.querySelector('svg.doctor-art')).toBeNull()
  unmount()
  render(<ClinicSite />)
  const again = (await screen.findByRole('heading', { level: 3, name: 'Айгерим Тестова' })).closest('article')!
  expect(again.querySelector('svg.doctor-art')).toHaveAttribute('data-hair', variant!)
})

test('врач выбрал «Мужчина» (artGender) — рисунок мужской, хоть фамилия на «-ова»', async () => {
  serve({ ...page, doctors: [{ fullName: 'Нурбек Тестова', id: 5, artGender: 'm' }, { fullName: 'Бакыт Тестов', id: 6, photoUrl: '/web/doc/6' }] })
  render(<ClinicSite />)
  const card = (await screen.findByRole('heading', { level: 3, name: 'Нурбек Тестова' })).closest('article')!
  const art = card.querySelector('svg.doctor-art')!
  expect(art).toHaveAttribute('data-gender', 'm')
  expect(['short', 'quiff', 'beard', 'glasses']).toContain(art.getAttribute('data-hair'))
})
