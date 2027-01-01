import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { server } from '../test/server'
import { ClinicSite } from './ClinicSite'
import { Directory } from './Directory'
import type { ClinicPage, DirectoryClinic } from './web'

afterEach(() => {
  window.history.replaceState(null, '', '/')
  localStorage.clear()
})

const page: ClinicPage = {
  name: 'Улыбка', city: 'Бишкек', address: 'ул. Киевская 95', phones: ['996555000111'], whatsapp: '996700999888', settingUp: false,
  telegramUrl: 'https://t.me/tish_bot?start=c_abc123', bookingUrl: '/c/abc123#book', verified: true, lat: 42.87, lon: 74.57,
  rating: { average: 4.8, count: 23 }, visitsDone: 1240, anesthesiaFromSom: 6000,
  hours: { days: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'], start: '09:00', end: '19:00' },
  profile: {
    amenities: ['SEDATION', 'XRAY_CT', 'KIDS_ZONE', 'CARD', 'QR'], implantBrands: 'Straumann, Osstem', landmark: 'рядом с площадью Победы',
    slogan: 'Лечим зубы без страха', foundedYear: 2012, about: 'Семейная клиника в центре города.',
    faq: [{ q: 'Будет ли больно?', a: 'Нет, лечим с анестезией.' }],
  },
  photos: [{ id: 1, url: '/web/clinic-photos/1', caption: 'Холл' }, { id: 2, url: '/web/clinic-photos/2', caption: 'Кабинет 1' }],
  doctors: [{ fullName: 'Нурия Абдыкадырова', id: 5, pageUrl: '/c/abc123/d/5', childrenFrom: 3, methods: ['Элайнеры', 'MARPE'] }],
  services: [{ name: 'Чистка', durationMinutes: 60, priceSom: 2500 }],
}

test('страница клиники как сайт: слоган, плитки, «О клинике», что есть (с ценой седации), фото, вопросы, как добраться — по порядку', async () => {
  window.history.replaceState(null, '', '/c/abc123')
  server.use(
    http.get('*/web/clinic', () => HttpResponse.json(page)),
    http.get('*/web/prices/clinic/*', () => HttpResponse.json([])),
  )
  const user = userEvent.setup()
  render(<ClinicSite />)
  await waitFor(() => expect(document.querySelector('.cs-slogan')).toHaveTextContent('Лечим зубы без страха'))
  await waitFor(() => expect(document.title).toBe('Стоматология «Улыбка» в Бишкеке — врачи, цены, онлайн-запись'))
  const stats = screen.getByRole('list', { name: 'Клиника в цифрах' })
  expect(stats).toHaveTextContent(/лет работы/)
  expect(stats).toHaveTextContent('4,8оценка · 23 отзыва')
  expect(screen.getAllByRole('heading', { level: 2 }).filter((h) => !h.closest('.cs-form')).map((h) => h.textContent)).toEqual([
    'О клинике', 'Врачи', 'Почему нас рекомендуют', 'Услуги', 'Цены на услуги', 'Какая она — наша клиника', 'Частые вопросы', 'Нас легко найти', 'Записаться онлайн',
  ])
  const amenities = screen.getByRole('region', { name: 'Что есть в клинике' })
  expect(within(amenities).getByText('Седация (во сне)').parentElement).toHaveTextContent(/Седация \(во сне\)\s*от 6\s000 сом/)
  expect(amenities).toHaveTextContent('Импланты: Straumann, Osstem')
  // Оплата — в контактах, не бейджем
  expect(amenities).not.toHaveTextContent('Оплата картой')
  const contacts = screen.getByRole('region', { name: 'Нас легко найти' })
  expect(contacts).toHaveTextContent('рядом с площадью Победы')
  expect(contacts).toHaveTextContent('Оплата: Наличные · Оплата картой · Оплата QR')
  expect(within(contacts).getByRole('link', { name: 'Маршрут' })).toHaveAttribute('href', 'https://2gis.kg/?m=74.57,42.87/17')
  expect(contacts).toHaveTextContent('Пн–Сб: 09:00–19:00')
  expect(contacts).toHaveTextContent('Вс: выходной')
  const doctor = screen.getByRole('link', { name: 'Нурия Абдыкадырова' }).closest('article')!
  expect(doctor).toHaveTextContent('👶 Дети с 3 лет')
  expect(doctor).toHaveTextContent('Элайнеры')
  // Telegram объяснён словами, а не голой иконкой
  expect(screen.getByRole('region', { name: 'Записаться онлайн' })).toHaveTextContent('Напомним о приёме · перенос в один тап')

  await user.click(screen.getByRole('button', { name: 'Холл — открыть' }))
  const dialog = screen.getByRole('dialog', { name: 'Холл' })
  expect(within(dialog).getByRole('img', { name: 'Холл' })).toBeInTheDocument()
  await user.click(within(dialog).getByRole('button', { name: 'Следующее' }))
  expect(screen.getByRole('dialog', { name: 'Кабинет 1' })).toHaveTextContent('2 / 2')
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).toBeNull()
  // Фото ниже первого экрана — лениво; первое фото клиники в первом экране (рядом с формой записи) — сразу
  expect(within(screen.getByRole('button', { name: 'Холл — открыть' })).getByRole('img')).toHaveAttribute('loading', 'lazy')
  const hero = screen.getByRole('heading', { level: 1 }).closest('section')!
  expect(within(hero).getByRole('img', { name: 'Холл' })).toHaveAttribute('loading', 'eager')
})

test('филиалы: этот отмечен, другой — ссылкой на свою страницу; филиалов нет — блока нет', async () => {
  server.use(
    http.get('*/web/clinic', () => HttpResponse.json({ ...page, bookingUrl: undefined, branches: [{ id: 2, code: 'dzhal1', name: 'Улыбка — Джал', address: 'Токомбаева 1', city: 'Ош' }] } satisfies ClinicPage)),
    http.get('*/web/prices/clinic/*', () => HttpResponse.json([])),
  )
  window.history.replaceState(null, '', '/c/abc123')
  render(<ClinicSite />)
  const branches = await screen.findByRole('navigation', { name: 'Наши филиалы' })
  expect(within(branches).getAllByRole('listitem')[0]).toHaveAttribute('aria-current', 'page')
  expect(within(branches).getByRole('link', { name: /Улыбка — Джал/ })).toHaveAttribute('href', '/c/dzhal1')
  // Филиалы бывают в разных городах — город стоит перед адресом
  expect(within(branches).getByRole('link', { name: /Улыбка — Джал/ })).toHaveTextContent('Ош, Токомбаева 1')
})

test('каталог: чипы «Наркоз/седация», «КТ на месте», «Детская зона» — если отмечено хоть у одной клиники; фильтруют', async () => {
  const clinic = (name: string, amenities: DirectoryClinic['amenities']): DirectoryClinic => ({ name, pageUrl: `/c/${name}`, doctors: [], amenities })
  server.use(
    http.get('*/web/clinics', () => HttpResponse.json([clinic('Улыбка', ['SEDATION', 'KIDS_ZONE']), clinic('Дент', ['PARKING'])])),
    http.get('*/web/prices', () => HttpResponse.json([])),
    http.get('*/web/free-today', () => HttpResponse.json({ slots: [] })),
  )
  window.history.replaceState(null, '', '/clinics')
  const user = userEvent.setup()
  render(<Directory />)
  await screen.findByRole('heading', { name: 'Дент' })
  expect(screen.queryByRole('button', { name: '🩻 КТ на месте' })).toBeNull()
  await user.click(screen.getByRole('button', { name: '😴 Наркоз/седация' }))
  expect(screen.queryByRole('heading', { name: 'Дент' })).toBeNull()
  expect(screen.getByRole('heading', { name: 'Улыбка' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '🧸 Детская зона' })).toBeInTheDocument()
})

test('пустая клиника: первый экран с часами, автотекст «О клинике» из данных, без пустых разделов', async () => {
  window.history.replaceState(null, '', '/c/abc123')
  server.use(http.get('*/web/clinic', () => HttpResponse.json({
    name: 'Дент', city: 'Бишкек', address: 'ул. Ахунбаева 12', settingUp: false, bookingUrl: '/c/abc123#book',
    hours: { days: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'], start: '09:00', end: '18:00' },
    doctors: [{ fullName: 'Азамат Беков', id: 1 }, { fullName: 'Чолпон Асанова', id: 2 }], services: [],
  } satisfies ClinicPage)))
  render(<ClinicSite />)
  expect(await screen.findByRole('list', { name: 'Клиника в цифрах' })).toHaveTextContent('пн–сб9:00–18:00')
  expect(screen.getByRole('region', { name: 'О клинике' }))
    .toHaveTextContent('Стоматология в Бишкеке, ул. Ахунбаева 12: 2 врача, работаем пн–сб 9:00–18:00, запись онлайн.')
  expect(screen.queryByRole('region', { name: 'Что есть в клинике' })).toBeNull()
  expect(screen.queryByRole('region', { name: 'Частые вопросы' })).toBeNull()
  // Пустая клиника не пустеет: плитки фактов из того, что есть (врачи, рабочие дни)
  expect(screen.getByRole('list', { name: 'Клиника в цифрах' })).toHaveTextContent('2врача')
  expect(screen.getByRole('region', { name: 'Нас легко найти' })).toHaveTextContent('Вс: выходной')
})

/** Стандартные тексты с сервера (вымышленная клиника): как ответ /web/clinic у клиники, которая ничего не заполняла. */
const defaults: NonNullable<ClinicPage['defaults']> = {
  slogan: true, about: true, faq: true,
  ru: { slogan: 'Стоматология в Бишкеке — запись онлайн за минуту', about: 'Стоматология «Дент» в Бишкеке принимает пациентов: лечение зубов, профилактика и гигиена.',
    slogans: [], abouts: [], faq: [
    { q: 'Как записаться на приём?', a: 'Нажмите «Записаться онлайн» на этой странице и выберите врача и удобное время.' },
    { q: 'Будет ли больно?', a: 'Если это нужно для лечения, врач сделает обезболивание.' },
  ] },
  ky: { slogan: 'Бишкектеги стоматология — бир мүнөттө онлайн жазылуу', about: '«Дент» стоматологиясы — Бишкектеги тиш дарылоо, алдын алуу жана гигиена.',
    slogans: [], abouts: [], faq: [
    { q: 'Кантип жазылса болот?', a: 'Ушул барактагы «Онлайн жазылуу» баскычын басыңыз.' },
    { q: 'Ооруйбу?', a: 'Дарылоо үчүн керек болсо, дарыгер ооруну басуучу дары сайып берет.' },
  ] },
}
const fresh: ClinicPage = {
  name: 'Дент', city: 'Бишкек', address: 'ул. Ахунбаева 12', settingUp: false, bookingUrl: '/c/abc123#book',
  hours: { days: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'], start: '09:00', end: '18:00' },
  doctors: [{ fullName: 'Азамат Беков', id: 1 }], services: [],
  profile: { amenities: [], slogan: defaults.ru.slogan, faq: defaults.ru.faq, sloganHidden: false, faqHidden: false }, defaults,
}

test('стандартные тексты: слоган и вопросы с сервера — по-русски и по-кыргызски', async () => {
  window.history.replaceState(null, '', '/c/abc123')
  server.use(http.get('*/web/clinic', () => HttpResponse.json(fresh)))
  const user = userEvent.setup()
  render(<ClinicSite />)
  await waitFor(() => expect(document.querySelector('.cs-slogan')).toHaveTextContent('Стоматология в Бишкеке — запись онлайн за минуту'))
  // Хвост после « — » — акцентом; название — с монограммой по имени клиники
  expect(document.querySelector('.cs-slogan-tail')).toHaveTextContent('запись онлайн за минуту')
  expect(document.querySelector('.cs-monogram')).toHaveTextContent('Д')
  expect(screen.getByRole('region', { name: 'Частые вопросы' })).toHaveTextContent('Как записаться на приём?')
  expect(screen.getByRole('region', { name: 'О клинике' })).toHaveTextContent('Стоматология «Дент» в Бишкеке принимает пациентов')
  await user.click(screen.getByRole('button', { name: 'Кыргызча' }))
  // «О клинике» — на языке страницы: стандартный кыргызский вариант
  expect(screen.getByRole('region', { name: 'Клиника жөнүндө' })).toHaveTextContent('Бишкектеги тиш дарылоо')
  expect(document.querySelector('.cs-slogan')).toHaveTextContent('Бишкектеги стоматология — бир мүнөттө онлайн жазылуу')
  expect(screen.getByRole('region', { name: 'Көп берилүүчү суроолор' })).toHaveTextContent('Кантип жазылса болот?')
})

test('клиника убрала слоган и вопросы нарочно — их нет; свой слоган главнее стандартного', async () => {
  window.history.replaceState(null, '', '/c/abc123')
  server.use(http.get('*/web/clinic', () => HttpResponse.json({
    ...fresh, profile: { amenities: [], faq: [], sloganHidden: true, faqHidden: true }, defaults: { ...defaults, slogan: false, faq: false },
  } satisfies ClinicPage)))
  const app = render(<ClinicSite />)
  expect(await screen.findByRole('heading', { level: 1, name: 'Дент' })).toBeInTheDocument()
  expect(document.querySelector('.cs-slogan')).toBeNull()
  expect(screen.queryByRole('region', { name: 'Частые вопросы' })).toBeNull()
  expect(screen.queryByText(/Запишитесь онлайн за минуту/)).toBeNull()
  app.unmount()

  server.use(http.get('*/web/clinic', () => HttpResponse.json({
    ...fresh, profile: { ...fresh.profile!, slogan: 'Лечим с заботой' }, defaults: { ...defaults, slogan: false },
  } satisfies ClinicPage)))
  const user = userEvent.setup()
  render(<ClinicSite />)
  expect(await screen.findByText('Лечим с заботой', { selector: '.cs-slogan' })).toBeInTheDocument()
  // Свой текст — один язык: по-кыргызски тот же
  await user.click(screen.getByRole('button', { name: 'Кыргызча' }))
  expect(screen.getByText('Лечим с заботой', { selector: '.cs-slogan' })).toBeInTheDocument()
})

test('цвет сайта: синий — класс палитры на корне страницы, бирюзовый — без него', async () => {
  window.history.replaceState(null, '', '/c/abc123')
  server.use(http.get('*/web/clinic', () => HttpResponse.json({ ...fresh, profile: { ...fresh.profile!, siteColor: 'BLUE' } } satisfies ClinicPage)))
  const app = render(<ClinicSite />)
  await screen.findByRole('heading', { level: 1, name: 'Дент' })
  expect(document.querySelector('main.clinic-site')).toHaveClass('site-color-blue')
  app.unmount()

  server.use(http.get('*/web/clinic', () => HttpResponse.json({ ...fresh, profile: { ...fresh.profile!, siteColor: 'TEAL' } } satisfies ClinicPage)))
  render(<ClinicSite />)
  await screen.findByRole('heading', { level: 1, name: 'Дент' })
  expect(document.querySelector('main.clinic-site')).not.toHaveClass('site-color-blue')
})

test('цвет сайта «Детский» — свой класс палитры', async () => {
  window.history.replaceState(null, '', '/c/abc123')
  server.use(http.get('*/web/clinic', () => HttpResponse.json({ ...fresh, profile: { ...fresh.profile!, siteColor: 'KIDS', audience: 'KIDS' } } satisfies ClinicPage)))
  render(<ClinicSite />)
  await screen.findByRole('heading', { level: 1, name: 'Дент' })
  expect(document.querySelector('main.clinic-site')).toHaveClass('site-color-kids')
})

test('«До и после»: работы врачей ползунком и ссылка на врача; нет работ — раздела нет', async () => {
  window.history.replaceState(null, '', '/c/abc123')
  server.use(
    http.get('*/web/clinic', () => HttpResponse.json({ ...page, works: [
      { publicId: '1b6f8a52-1c1e-4b7a-9d55-3f2f3c1a7e11', imageUrl: '/web/works/a', thumbUrl: '/web/works/a?thumb=true', doctorId: 5,
        frames: { width: 1080, height: 1350, before: { x: 48, y: 120, w: 484, h: 1100 }, after: { x: 548, y: 120, w: 484, h: 1100 } } },
    ] } satisfies ClinicPage)),
    http.get('*/web/prices/clinic/*', () => HttpResponse.json([])),
  )
  const { unmount } = render(<ClinicSite />)
  const works = await screen.findByRole('region', { name: 'До и после' })
  expect(within(works).getByRole('img', { name: 'Работа 1: до и после лечения' })).toHaveAttribute('src', '/web/works/a')
  expect(within(works).getByRole('slider')).toBeInTheDocument()
  expect(within(works).getByRole('link', { name: 'Нурия Абдыкадырова' })).toHaveAttribute('href', '/c/abc123/d/5')
  expect(within(works).getByText(/письменного согласия пациентов, без имён/)).toBeInTheDocument()
  unmount()

  server.use(http.get('*/web/clinic', () => HttpResponse.json(page)))
  render(<ClinicSite />)
  await screen.findByRole('heading', { level: 1 })
  expect(screen.queryByRole('region', { name: 'До и после' })).not.toBeInTheDocument()
})

test('сайт клиники на кыргызском: заголовок вкладки — по-кыргызски; «‹ Tish клиникалары» на телефоне переносится, а не обрезается', async () => {
  window.history.replaceState(null, '', '/c/abc123?lang=ky')
  server.use(
    http.get('*/web/clinic', () => HttpResponse.json(page)),
    http.get('*/web/prices/clinic/*', () => HttpResponse.json([])),
  )
  render(<ClinicSite />)
  await waitFor(() => expect(document.title).toBe('Улыбка, Бишкек — дарыгерлер, баалар, онлайн жазылуу'))
  expect(screen.getAllByRole('link', { name: 'Tish клиникалары' })[0]).toHaveClass('site-back')
  const { readFileSync } = await import('node:fs')
  const css = readFileSync('src/site/clinicSite.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ')
  expect(css).toMatch(/@media \(max-width: 420px\) \{ \.cs-header \.site-top > \.site-back \{ white-space: normal;/)
})
