import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { sectionsOf } from '../layout/menuSections'
import { subsOf } from '../layout/nav'
import { search } from '../search/match'
import { buildIndex } from '../search/searchIndex'
import { me, openChapter, renderApp } from '../test/fixtures'
import { server } from '../test/server'

/** Главы «Клиника → О клинике» (clinic/Chapters): вымышленная клиника «Тест». */
const clinic: Schemas['ClinicView'] = {
  brandName: 'Стоматология «Тест»', phones: ['996555123456'], code: 'test1', workStart: '09:00:00', workEnd: '18:00:00',
  workDays: ['MONDAY'], listed: true, independentDoctors: false, separateSupplies: false, settingUp: false, ownHours: false, recallMonths: 6,
}
const award = (id: number, title: string): Schemas['ClinicAwardsAward'] => ({ id, title, hidden: false, imageUrl: `/api/clinic/awards/${id}/image` })

beforeEach(() => {
  window.location.hash = '/clinic/about'
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/clinic', () => HttpResponse.json(clinic)),
    http.get('*/api/clinic/deposit', () => HttpResponse.json({ mode: 'NEW', hasQr: true, noShows: 2 } satisfies Schemas['DepositsSettings'])),
    http.get('*/api/clinic/deposit/qr', () => new HttpResponse(new Uint8Array([0x89, 0x50]), { headers: { 'Content-Type': 'image/png' } })),
    http.get('*/api/clinic/bank-qr', () => HttpResponse.json({})),
    http.get('*/api/service-types', () => HttpResponse.json([])),
    http.get('*/api/clinic/profile', () => HttpResponse.json({ amenities: [], faq: [] } satisfies Schemas['ClinicProfile'])),
    http.get('*/api/clinic/photos', () => HttpResponse.json([])),
    http.get('*/api/clinic/awards', () => HttpResponse.json([award(1, 'Лицензия'), award(2, 'Диплом'), award(3, 'Сертификат курса')])),
    http.get('*/api/clinic/awards/:id/image', () => new HttpResponse(new Uint8Array([0xff, 0xd8, 0xff]), { headers: { 'Content-Type': 'image/jpeg' } })),
    http.get('*/web/clinic', () => HttpResponse.json({ name: 'Тест', settingUp: false, doctors: [], services: [] } satisfies Schemas['ClinicPageControllerPage'])),
  )
})
afterEach(() => {
  window.location.hash = ''
})

/** Строка главы по началу имени (название + сводка справа). */
const head = (title: string) => screen.getAllByRole('button', { name: new RegExp(`^${title}`) }).find((b) => b.classList.contains('about-ch-head'))!

test('по умолчанию открыто только «Основное»; заголовок — кнопка с aria-expanded/aria-controls и сводкой справа', async () => {
  renderApp()
  const main = await screen.findByRole('button', { name: /^Основное/ })
  await waitFor(() => expect(head('Сертификаты и награды')).toHaveAccessibleName(/3 документа$/))
  expect(main).toHaveAttribute('aria-expanded', 'true')
  expect(main).toHaveAccessibleName(/Заполнено \d из 6$/)
  for (const t of ['Отзывы и каталог', 'Как работают врачи', 'Сайт клиники', 'Частые вопросы', 'Логотип и фото', 'Сертификаты и награды',
    'Ссылки для записи', 'Предоплата и QR', 'Новогоднее оформление', 'Работать с компьютера']) {
    const h = head(t)
    expect(h).toHaveAttribute('aria-expanded', 'false')
    // Содержимое свёрнутой главы на странице, но спрятано (hidden): не видно ни глазу, ни диктору
    expect(document.getElementById(h.getAttribute('aria-controls')!)).not.toBeVisible()
  }
  expect(document.getElementById(main.getAttribute('aria-controls')!)).toBeVisible()
  expect(screen.getByRole('textbox', { name: 'Название для пациентов' })).toBeVisible()
  expect(screen.queryByRole('region', { name: 'Сертификаты и награды' })).toBeNull()
  // Сводки справа — без раскрытия
  expect(head('Логотип и фото')).toHaveAccessibleName(/нет фото · без логотипа$/)
  expect(head('Предоплата и QR')).toHaveAccessibleName(/новых пациентов · QR есть$/)
  expect(head('Новогоднее оформление')).toHaveAccessibleName(/включено$/)
})

test('раскрыть несколько сразу, свернуть; какие открыты — в sessionStorage только ключами, после перезахода — так же', async () => {
  const user = userEvent.setup()
  const app = renderApp()
  await openChapter('Сертификаты и награды')
  await openChapter('Ссылки для записи')
  expect(await screen.findByRole('region', { name: 'Сертификаты и награды' })).toBeVisible()
  expect(screen.getByRole('region', { name: 'Ссылки для записи' })).toBeVisible()
  await user.click(head('Основное'))
  expect(head('Основное')).toHaveAttribute('aria-expanded', 'false')
  expect(screen.queryByRole('textbox', { name: 'Название для пациентов' })).toBeNull()
  expect(JSON.parse(sessionStorage.getItem('crm.aboutChapters')!)).toEqual(['awards', 'links'])
  // Ни localStorage, ни данных клиники
  expect(JSON.stringify(localStorage)).not.toContain('aboutChapters')
  app.unmount()

  renderApp()
  await waitFor(() => expect(head('Сертификаты и награды')).toHaveAttribute('aria-expanded', 'true'))
  expect(head('Ссылки для записи')).toHaveAttribute('aria-expanded', 'true')
  expect(head('Основное')).toHaveAttribute('aria-expanded', 'false')
})

test('несохранённое в свёрнутой главе не пропадает: «Сохранить» остаётся, после раскрытия — то же значение', async () => {
  let saved: Schemas['ClinicControllerRequest'] | null = null
  server.use(http.put('*/api/clinic', async ({ request }) => {
    saved = await request.json() as Schemas['ClinicControllerRequest']
    return HttpResponse.json({ ...clinic, ...saved })
  }))
  const user = userEvent.setup()
  renderApp()
  const name = await screen.findByRole('textbox', { name: 'Название для пациентов' })
  await user.clear(name)
  await user.type(name, 'Стоматология «Тест плюс»')
  await user.click(head('Основное'))
  expect(screen.queryByRole('textbox', { name: 'Название для пациентов' })).toBeNull()
  const form = screen.getByRole('form', { name: 'О клинике' })
  expect(within(form).getByText('Есть несохранённые изменения')).toBeInTheDocument()
  await user.click(head('Основное'))
  expect(screen.getByRole('textbox', { name: 'Название для пациентов' })).toHaveValue('Стоматология «Тест плюс»')
  await user.click(head('Основное'))
  await user.click(within(form).getByRole('button', { name: 'Сохранить' }))
  await waitFor(() => expect(saved).toMatchObject({ brandName: 'Стоматология «Тест плюс»' }))
})

test('ошибка сервера в поле свёрнутой главы — глава раскрывается, ошибка под полем', async () => {
  server.use(http.put('*/api/clinic', () => HttpResponse.json({ status: 422, title: 'Unprocessable Content', detail: 'Проверьте поля',
    errors: [{ field: 'googleReviewUrl', message: 'Нужна ссылка на Google' }] }, { status: 422 })))
  const user = userEvent.setup()
  renderApp()
  await user.type(await screen.findByRole('textbox', { name: 'Название для пациентов' }), '!')
  expect(head('Отзывы и каталог')).toHaveAttribute('aria-expanded', 'false')
  await user.click(within(screen.getByRole('form', { name: 'О клинике' })).getByRole('button', { name: 'Сохранить' }))
  await waitFor(() => expect(head('Отзывы и каталог')).toHaveAttribute('aria-expanded', 'true'))
  const field = screen.getByRole('textbox', { name: 'Отзывы в Google' })
  expect(field.closest('.about-row')).toHaveTextContent('Нужна ссылка на Google')
})

test('адрес с главой (#/clinic/about/awards) раскрывает её и прокручивает к ней; адрес снова «О клинике»', async () => {
  const scrolled: Element[] = []
  // В jsdom прокрутки нет — подставляем свою и запоминаем, к чему прокрутили
  const had = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView')
  Element.prototype.scrollIntoView = function (this: Element) { scrolled.push(this) }
  try {
    window.location.hash = '/clinic/about/awards'
    renderApp()
    await waitFor(() => expect(head('Сертификаты и награды')).toHaveAttribute('aria-expanded', 'true'))
    expect(await screen.findByRole('region', { name: 'Сертификаты и награды' })).toBeVisible()
    await waitFor(() => expect(scrolled.some((el) => el.contains(head('Сертификаты и награды')))).toBe(true))
    expect(head('Основное')).toHaveAttribute('aria-expanded', 'true')
    expect(window.location.hash).toBe('#/clinic/about')

    // Уже на странице — переход по ссылке «Добавить QR» (#/clinic/about/payment)
    window.location.hash = '/clinic/about/payment'
    await waitFor(() => expect(head('Предоплата и QR')).toHaveAttribute('aria-expanded', 'true'))
    expect(await screen.findByRole('spinbutton', { name: 'Сколько, сом' })).toBeVisible()
  } finally {
    if (had) Object.defineProperty(Element.prototype, 'scrollIntoView', had)
    else delete (Element.prototype as Partial<Element>).scrollIntoView
  }
})

test('поиск по приложению: «предоплата» и «награды» ведут в главу «О клинике»; без прав руководителя — главы «Предоплата» нет', () => {
  const index = (who: Schemas['BookingViewsMe']) => buildIndex(who, { sections: sectionsOf(who), subs: (p) => subsOf(p, who), lean: null })
  const pay = search(index(me), 'предоплата')[0]?.item
  expect(pay?.id).toBe('s:clinic/about/payment')
  expect(pay?.target).toEqual({ kind: 'sub', page: 'clinic', sub: 'about', tab: 'payment' })
  expect(search(index(me), 'сертификаты и награды').map((r) => r.item.id)).toContain('s:clinic/about/awards')
  const doctor = { ...me, admin: false, owner: false, doctorId: 1 }
  expect(index(doctor).map((i) => i.id)).not.toContain('s:clinic/about/payment')
})
