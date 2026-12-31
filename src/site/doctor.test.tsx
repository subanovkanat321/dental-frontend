import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { server } from '../test/server'
import { doctorFromUrl } from './bookingPreset'
import { ClinicSite } from './ClinicSite'
import { Directory } from './Directory'
import { doctorPath } from './doctorPath'
import { DoctorSite, type DoctorPage } from './DoctorSite'
import { servicePrice } from './doctorPrice'
import type { FreeWindow } from './FreeToday'
import type { ClinicPage, DirectoryClinic } from './web'

afterEach(() => {
  window.history.replaceState(null, '', '/')
  localStorage.clear()
})

const DOCTOR: DoctorPage = {
  id: 7, fullName: 'Бермет Касымова', about: 'Лечу бережно', specialty: 'Ортодонт', experienceYears: 14, languages: ['ru', 'ky'],
  education: 'КГМА, 2011\nКурс по брекетам, 2019', services: [{ name: 'Консультация ортодонта', durationMinutes: 30, priceSom: 800 }],
  rating: { average: 4.9, count: 12 }, reviews: [{ author: 'Айгуль Т.', rating: 5, text: 'Спасибо!', visitedOn: '2026-11-20', doctorName: 'Бермет Касымова' }],
  clinicName: 'Улыбка', clinicUrl: '/c/abc123', address: 'Киевская 95', city: 'Бишкек', bookingUrl: '/c/abc123/d/7#book',
  clinicListed: true, pageUrl: '/c/abc123/d/7', works: [], awards: [],
}

test('адрес врача и врач из ссылки записи', () => {
  expect(doctorPath('/c/abc123/d/7')).toEqual({ code: 'abc123', id: 7 })
  expect(doctorPath('/c/abc123')).toEqual({ code: null, id: null })
  expect(doctorFromUrl('?doctor=7')).toBe(7)
  expect(doctorFromUrl('?doctor=x')).toBeNull()
})

test('страница врача: специализация, опыт, языки, образование, услуги, рейтинг, отзывы и «Записаться к врачу»', async () => {
  window.history.replaceState(null, '', '/c/abc123/d/7')
  let asked = ''
  server.use(http.get('*/web/doctor', ({ request }) => {
    asked = new URL(request.url).search
    return HttpResponse.json(DOCTOR)
  }), http.get('*/web/clinic', () => new HttpResponse(null, { status: 500 })))
  const user = userEvent.setup()
  render(<DoctorSite />)
  expect(await screen.findByRole('heading', { level: 1, name: 'Бермет Касымова' })).toBeInTheDocument()
  expect(asked).toBe('?code=abc123&id=7')
  expect(screen.getByText('Ортодонт')).toBeInTheDocument()
  expect(screen.getByText('Опыт 14 лет')).toBeInTheDocument()
  expect(screen.getByText('кыргызский')).toBeInTheDocument()
  expect(screen.getByText('Курс по брекетам')).toBeInTheDocument()
  expect(screen.getByText('2019')).toBeInTheDocument()
  expect(screen.getByText(/от 800 сом/)).toBeInTheDocument()
  expect(screen.getAllByText('4,9')[0]).toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: 'Отзывы пациентов' })).getByText('Спасибо!')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Записаться к врачу/ })).toHaveAttribute('href', '/c/abc123/d/7#book')
  await waitFor(() => expect(document.title).toBe('Бермет Касымова — Ортодонт в «Улыбка» | Tish'))
  await user.click(screen.getByRole('button', { name: 'Кыргызча' }))
  expect(screen.getByRole('link', { name: /Дарыгерге жазылуу/ })).toBeInTheDocument()
})

test('название клиники уже в кавычках — не оборачиваем ещё раз: «в Стоматология «Демо»», а не «в «Стоматология «Демо»»»', async () => {
  window.history.replaceState(null, '', '/c/abc123/d/7')
  server.use(http.get('*/web/doctor', () => HttpResponse.json({ ...DOCTOR, clinicName: 'Стоматология «Демо»' })),
    http.get('*/web/clinic', () => new HttpResponse(null, { status: 500 })))
  render(<DoctorSite />)
  await waitFor(() => expect(document.title).toBe('Бермет Касымова — Ортодонт в Стоматология «Демо» | Tish'))
  expect(document.querySelector('meta[name="description"]')?.getAttribute('content') ?? 'нет meta').not.toContain('««')
  const { quoted } = await import('../lib/clinicSite')
  expect(quoted('Улыбка')).toBe('«Улыбка»')
  expect(quoted('Стоматология «Демо»')).toBe('Стоматология «Демо»')
  expect(quoted('"Dent"')).toBe('"Dent"')
})

const CLINIC: ClinicPage = {
  name: 'Улыбка', settingUp: false, whatsapp: '996555000111', phones: ['996555000111'], doctors: [],
  services: [{ name: 'Лечение кариеса', durationMinutes: 60, priceSom: 2500, group: 'THERAPY' }],
}

test('страница врача: годы образования отдельно, услуга без цены — «по консультации», 0 — «бесплатно», услуга ведёт в запись', async () => {
  window.history.replaceState(null, '', '/c/abc123/d/7')
  server.use(
    http.get('*/web/doctor', () => HttpResponse.json({
      ...DOCTOR, about: undefined, specialty: 'Врач-стоматолог',
      education: 'КГМА , стоматологический факультет 2016-2021 . ОШГУ 2021-2023 ординатура',
      services: [
        { name: 'Лечение кариеса', durationMinutes: 60, priceSom: 2500 },
        { name: 'Консультация', durationMinutes: 30, priceSom: 0 },
        { name: 'Изготовление протеза', durationMinutes: 60 },
      ],
    } satisfies DoctorPage)),
    http.get('*/web/clinic', () => HttpResponse.json(CLINIC)),
  )
  render(<DoctorSite />)
  await screen.findByRole('heading', { level: 1, name: 'Бермет Касымова' })
  const edu = screen.getByRole('region', { name: 'Образование и сертификаты' })
  expect(within(edu).getByText('2016–2021')).toBeInTheDocument()
  expect(within(edu).getByText('КГМА, стоматологический факультет')).toBeInTheDocument()
  expect(within(edu).getByText('ОШГУ, ординатура')).toBeInTheDocument()
  // Только специализация — отдельного «О враче» нет: она в первом экране
  expect(screen.queryByRole('heading', { name: 'О враче' })).not.toBeInTheDocument()
  // «Кратко о себе» пусто — стандартный текст из профиля (2026-12-08)
  expect(screen.getByText(/^Внимательно осмотрит и объяснит, что происходит с зубами\./)).toBeInTheDocument()
  const services = screen.getByRole('region', { name: 'Услуги и цены' })
  const prosthesis = within(services).getByRole('link', { name: /Изготовление протеза/ })
  expect(prosthesis).toHaveTextContent('60 мин')
  expect(prosthesis).toHaveTextContent('по консультации')
  expect(within(services).getByRole('link', { name: /Консультация/ })).toHaveTextContent('бесплатно')
  // Раздел прайса из данных клиники — запись сразу к врачу и в нужный раздел
  expect(await within(services).findByRole('link', { name: /Лечение кариеса/ })).toHaveAttribute('href', '/c/abc123/d/7?group=THERAPY#book')
  expect(prosthesis).toHaveAttribute('href', '/c/abc123/d/7#book')
  // WhatsApp клиники в карточке записи
  expect(await screen.findByRole('link', { name: 'Написать в WhatsApp' })).toHaveAttribute('href', expect.stringContaining('wa.me/996555000111'))
})

test('сайт клиники: имя клиники в первом экране и маленькая ссылка «Сайт клиники» в карточке клиники ведут на /c/<код>', async () => {
  window.history.replaceState(null, '', '/c/abc123/d/7')
  server.use(http.get('*/web/doctor', () => HttpResponse.json(DOCTOR)), http.get('*/web/clinic', () => HttpResponse.json(CLINIC)))
  render(<DoctorSite />)
  await screen.findByRole('heading', { level: 1, name: 'Бермет Касымова' })
  // Страница врача — про него: сайт клиники одной маленькой ссылкой, не кнопкой рядом с «Записаться»
  const toSite = screen.getAllByRole('link', { name: /Сайт клиники/ })
  expect(toSite).toHaveLength(1)
  expect(toSite[0]).toHaveAttribute('href', '/c/abc123')
  expect(toSite[0]).not.toHaveClass('btn')
  expect(screen.getAllByRole('link', { name: /Улыбка/ })[0]).toHaveAttribute('href', '/c/abc123')
  expect(within(screen.getByRole('region', { name: 'Клиника' })).getByText('Улыбка')).toBeInTheDocument()
})

test('цвет сайта клиники: синяя клиника — синяя страница врача, без цвета — бирюза Tish', async () => {
  window.history.replaceState(null, '', '/c/abc123/d/7')
  server.use(http.get('*/web/doctor', () => HttpResponse.json(DOCTOR)),
    http.get('*/web/clinic', () => HttpResponse.json({ ...CLINIC, profile: { siteColor: 'BLUE' } } as ClinicPage)))
  const { container, unmount } = render(<DoctorSite />)
  await screen.findByRole('heading', { level: 1, name: 'Бермет Касымова' })
  expect(container.querySelector('main')).toHaveClass('clinic-site', 'site-color-blue')
  unmount()
  server.use(http.get('*/web/clinic', () => HttpResponse.json(CLINIC)))
  const again = render(<DoctorSite />)
  await screen.findByRole('heading', { level: 1, name: 'Бермет Касымова' })
  expect(again.container.querySelector('main')).not.toHaveClass('site-color-blue')
})

test('ближайшее время — только окна этого врача, ссылка сразу на время; пустые разделы скрыты', async () => {
  window.history.replaceState(null, '', '/c/abc123/d/7')
  const at = new Date(Date.now() + 2 * 3600e3).toISOString().replace(/\.\d+Z$/, 'Z')
  const win = (doctorId: number): FreeWindow => ({
    startAt: at, clinicName: 'Улыбка', doctorName: 'Врач', serviceName: 'Осмотр', durationMinutes: 30, pageUrl: '/c/abc123',
    bookingUrl: `/c/abc123?service=3&doctor=${doctorId}&at=${at}#book`, clinicCode: 'abc123', doctorId, serviceTypeId: 3,
  })
  server.use(
    http.get('*/web/doctor', () => HttpResponse.json({ ...DOCTOR, education: undefined, services: [], reviews: [], about: undefined } satisfies DoctorPage)),
    http.get('*/web/clinic', () => HttpResponse.json(CLINIC)),
    http.get('*/web/free-today', () => HttpResponse.json([win(8), win(7)])),
  )
  render(<DoctorSite />)
  await screen.findByRole('heading', { level: 1, name: 'Бермет Касымова' })
  const slots = await screen.findAllByRole('link', { name: /Сегодня|Завтра/ })
  expect(slots).toHaveLength(1)
  expect(slots[0]).toHaveAttribute('href', expect.stringContaining('doctor=7&at='))
  expect(screen.queryByRole('region', { name: 'Образование и сертификаты' })).not.toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Услуги и цены' })).not.toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Отзывы пациентов' })).not.toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Работы врача: до и после' })).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Записаться к врачу/ })).toHaveAttribute('href', '/c/abc123/d/7#book')
})

test('цена услуги: нет — «по консультации», 0 — «бесплатно»', () => {
  const t = { from: (n: string) => `от ${n} сом`, free: 'бесплатно', noPrice: 'по консультации' }
  expect(servicePrice(undefined, t)).toEqual({ text: 'по консультации', none: true })
  expect(servicePrice(0, t)).toEqual({ text: 'бесплатно', none: false })
  expect(servicePrice(12000, t).text).toBe('от 12\u00a0000 сом')
})

test('врача нет (скрыт или чужая клиника) — «не найден» и ссылки на клинику и каталог', async () => {
  window.history.replaceState(null, '', '/c/abc123/d/99')
  server.use(http.get('*/web/doctor', () => new HttpResponse(null, { status: 404 })))
  render(<DoctorSite />)
  expect(await screen.findByText(/Врач не найден/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Все врачи клиники' })).toHaveAttribute('href', '/c/abc123')
})

test('страница клиники: врач — ссылкой на профиль, со специализацией и опытом', async () => {
  window.history.replaceState(null, '', '/c/abc123')
  server.use(http.get('*/web/clinic', () => HttpResponse.json({
    name: 'Улыбка', settingUp: false, services: [],
    doctors: [{ fullName: 'Бермет Касымова', id: 7, pageUrl: '/c/abc123/d/7', specialty: 'Ортодонт', experienceYears: 14, languages: ['ky'] }],
  } satisfies ClinicPage)))
  render(<ClinicSite />)
  const link = await screen.findByRole('link', { name: 'Бермет Касымова' })
  expect(link).toHaveAttribute('href', '/c/abc123/d/7')
  expect(link.closest('article')).toHaveTextContent('Ортодонт')
  expect(link.closest('article')).toHaveTextContent('14 лет опыта')
  expect(screen.getByRole('link', { name: /Профиль врача/ })).toHaveAttribute('href', '/c/abc123/d/7')
})

test('каталог: чип «Кыргызча» — когда хоть один врач принимает на кыргызском; фильтрует клиники', async () => {
  const clinic = (name: string, ky: boolean): DirectoryClinic => ({
    name, pageUrl: `/c/${name}`, doctors: [{ fullName: `Врач ${name}`, pageUrl: `/c/${name}/d/1`, languages: ky ? ['ru', 'ky'] : ['ru'] }],
  })
  server.use(
    http.get('*/web/clinics', () => HttpResponse.json([clinic('Улыбка', true), clinic('Дент', false)])),
    http.get('*/web/prices', () => HttpResponse.json([])),
    http.get('*/web/free-today', () => HttpResponse.json({ slots: [] })),
  )
  window.history.replaceState(null, '', '/clinics')
  const user = userEvent.setup()
  render(<Directory />)
  await screen.findByRole('heading', { name: 'Дент' })
  expect(screen.getByRole('link', { name: /^Врач Улыбка/ })).toHaveAttribute('href', '/c/Улыбка/d/1?from=tish')
  await user.click(screen.getByRole('button', { name: '🗣 Кыргызча' }))
  expect(screen.queryByRole('heading', { name: 'Дент' })).toBeNull()
  expect(screen.getByRole('heading', { name: 'Улыбка' })).toBeInTheDocument()
  expect(window.location.search).toContain('ky=1')
})

test('каталог: языки приёма — чип «🗣 English», у врача — «🗣 русский, английский»', async () => {
  server.use(
    http.get('*/web/clinics', () => HttpResponse.json([
      { name: 'Улыбка', pageUrl: '/c/a', doctors: [{ fullName: 'Врач А', pageUrl: '/c/a/d/1', languages: ['ru', 'en'] }] },
      { name: 'Дент', pageUrl: '/c/b', doctors: [{ fullName: 'Врач Б', pageUrl: '/c/b/d/1', languages: ['ru'] }] },
    ] satisfies DirectoryClinic[])),
    http.get('*/web/prices', () => HttpResponse.json([])),
    http.get('*/web/free-today', () => HttpResponse.json({ slots: [] })),
  )
  window.history.replaceState(null, '', '/clinics')
  const user = userEvent.setup()
  render(<Directory />)
  await screen.findByRole('heading', { name: 'Дент' })
  expect(screen.getByText('🗣 русский, английский')).toBeInTheDocument()
  // Кыргызского нет ни у кого — и чипа нет
  expect(screen.queryByRole('button', { name: '🗣 Кыргызча' })).toBeNull()
  await user.click(screen.getByRole('button', { name: '🗣 English' }))
  expect(screen.queryByRole('heading', { name: 'Дент' })).toBeNull()
  expect(window.location.search).toContain('en=1')
})

test('работы «до / после»: миниатюры без имён и подпись про письменное согласие; нет работ — раздела нет', async () => {
  window.history.replaceState(null, '', '/c/abc123/d/7')
  server.use(http.get('*/web/doctor', () => HttpResponse.json({ ...DOCTOR, works: [
    { publicId: '0b6f8a52-1c1e-4b7a-9d55-3f2f3c1a7e10', imageUrl: '/web/works/0b6f8a52-1c1e-4b7a-9d55-3f2f3c1a7e10',
      thumbUrl: '/web/works/0b6f8a52-1c1e-4b7a-9d55-3f2f3c1a7e10?thumb=true' },
  ] } satisfies DoctorPage)), http.get('*/web/clinic', () => new HttpResponse(null, { status: 500 })))
  render(<DoctorSite />)
  const works = await screen.findByRole('region', { name: 'Работы врача: до и после' })
  expect(within(works).getByRole('img', { name: 'Работа 1: до и после лечения' })).toHaveAttribute('src', '/web/works/0b6f8a52-1c1e-4b7a-9d55-3f2f3c1a7e10?thumb=true')
  expect(within(works).getByRole('link')).toHaveAttribute('href', '/web/works/0b6f8a52-1c1e-4b7a-9d55-3f2f3c1a7e10')
  expect(within(works).getByText(/письменного согласия пациентов, без имён/)).toBeInTheDocument()
})

test('работа с разметкой кадров (V455) — ползунок «до / после», старая без разметки — миниатюрой', async () => {
  window.history.replaceState(null, '', '/c/abc123/d/7')
  server.use(http.get('*/web/doctor', () => HttpResponse.json({ ...DOCTOR, works: [
    { publicId: '1b6f8a52-1c1e-4b7a-9d55-3f2f3c1a7e11', imageUrl: '/web/works/a', thumbUrl: '/web/works/a?thumb=true',
      frames: { width: 1080, height: 1350, before: { x: 48, y: 120, w: 484, h: 1100 }, after: { x: 548, y: 120, w: 484, h: 1100 } } },
    { publicId: '0b6f8a52-1c1e-4b7a-9d55-3f2f3c1a7e10', imageUrl: '/web/works/b', thumbUrl: '/web/works/b?thumb=true' },
  ] } satisfies DoctorPage)), http.get('*/web/clinic', () => new HttpResponse(null, { status: 500 })))
  render(<DoctorSite />)
  const works = await screen.findByRole('region', { name: 'Работы врача: до и после' })
  expect(within(works).getByRole('img', { name: 'Работа 1: до и после лечения' })).toHaveAttribute('src', '/web/works/a')
  expect(within(works).getByRole('slider')).toBeInTheDocument()
  expect(within(works).getByRole('img', { name: 'Работа 2: до и после лечения' })).toHaveAttribute('src', '/web/works/b?thumb=true')
  expect(within(works).getAllByRole('link')).toHaveLength(1)
})

test('«Врач в цифрах»: опыт, «30+ приёмов в Tish», «20+ пациентов» плитками; нет чисел — опыт пилюлей, как раньше', async () => {
  window.history.replaceState(null, '', '/c/abc123/d/7')
  server.use(http.get('*/web/doctor', () => HttpResponse.json({ ...DOCTOR, proofVisits: 150, proofPatients: 70 } satisfies DoctorPage)),
    http.get('*/web/clinic', () => HttpResponse.json(CLINIC)))
  const { unmount } = render(<DoctorSite />)
  const proof = await screen.findByRole('list', { name: 'Врач в цифрах' })
  expect(within(proof).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['14лет опыта', '150+приёмов в Tish', '70+пациентов'])
  expect(screen.queryByText('Опыт 14 лет')).not.toBeInTheDocument()
  unmount()

  server.use(http.get('*/web/doctor', () => HttpResponse.json(DOCTOR)))
  render(<DoctorSite />)
  expect(await screen.findByText('Опыт 14 лет')).toBeInTheDocument()
  expect(screen.queryByRole('list', { name: 'Врач в цифрах' })).not.toBeInTheDocument()
})

test('адрес врача: город уже в адресе — «Бишкек, пр. Чуй 100», без «Бишкек, Бишкек, …» (и в описании для поиска)', async () => {
  window.history.replaceState(null, '', '/c/abc123/d/7')
  const meta = document.createElement('meta')
  meta.name = 'description'
  document.head.append(meta)
  server.use(http.get('*/web/doctor', () => HttpResponse.json({ ...DOCTOR, address: 'Бишкек, пр. Чуй 100' } satisfies DoctorPage)),
    http.get('*/web/clinic', () => new HttpResponse(null, { status: 500 })))
  render(<DoctorSite />)
  await screen.findByRole('heading', { level: 1, name: 'Бермет Касымова' })
  expect(screen.getAllByText('Бишкек, пр. Чуй 100').length).toBeGreaterThan(0)
  expect(screen.queryByText(/Бишкек, Бишкек/)).not.toBeInTheDocument()
  await waitFor(() => expect(meta.content).toContain('«Улыбка», Бишкек, пр. Чуй 100.'))
  meta.remove()
})
