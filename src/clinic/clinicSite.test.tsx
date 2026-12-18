import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, openChapter, renderApp } from '../test/fixtures'
import { server } from '../test/server'

const clinic: Schemas['ClinicView'] = {
  brandName: 'Стоматология «Тест»', phones: ['996555123456'], code: 'test1', workStart: '09:00:00', workEnd: '18:00:00',
  workDays: ['MONDAY'], listed: true, independentDoctors: false, separateSupplies: false, settingUp: false, ownHours: false, recallMonths: 6,
}
const empty: Schemas['ClinicProfile'] = { amenities: [], faq: [] }
const photo = (id: number, caption: string): Schemas['ClinicPhotosPhoto'] => ({ id, url: `/web/clinic-photos/${id}`, caption })

beforeEach(() => {
  window.location.hash = '/clinic/about'
  server.use(
    http.get('*/api/clinic', () => HttpResponse.json(clinic)),
    http.get('*/api/clinic/deposit', () => HttpResponse.json({ mode: 'OFF', hasQr: false, noShows: 2 } satisfies Schemas['DepositsSettings'])),
    http.get('*/api/service-types', () => HttpResponse.json([])),
    http.get('*/web/clinic', () => HttpResponse.json({ name: 'Тест', settingUp: false, doctors: [], services: [] } satisfies Schemas['ClinicPageControllerPage'])),
  )
})
afterEach(() => {
  window.location.hash = ''
})

test('руководитель: галочки «Что есть в клинике», слоган, год, вопрос из подсказки — уходят на сервер своим «Сохранить»', async () => {
  let sent: Schemas['ClinicProfile'] | null = null
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/clinic/profile', () => HttpResponse.json(empty)),
    http.get('*/api/clinic/photos', () => HttpResponse.json([])),
    http.put('*/api/clinic/profile', async ({ request }) => {
      sent = await request.json() as Schemas['ClinicProfile']
      return HttpResponse.json(sent)
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await openChapter('Сайт клиники')
  await openChapter('Частые вопросы')
  const form = await screen.findByRole('form', { name: 'Страница клиники для пациентов' })
  await user.click(within(form).getByRole('checkbox', { name: /Свой рентген/ }))
  await user.click(within(form).getByRole('checkbox', { name: /Лечение под наркозом/ }))
  await user.type(within(form).getByRole('textbox', { name: 'Слоган' }), 'Лечим без боли')
  await user.type(within(form).getByRole('textbox', { name: 'Работаем с года' }), '2015')
  expect(within(form).getByText(/лет работы/)).toBeInTheDocument()
  await user.type(within(form).getByRole('textbox', { name: 'Как нас найти' }), 'рядом с площадью Победы')
  await user.click(within(form).getByRole('button', { name: '+ Будет ли больно?' }))
  await user.type(within(form).getByRole('textbox', { name: 'Ответ' }), 'Нет, с анестезией.')
  await user.click(within(form).getByRole('button', { name: 'Сохранить страницу' }))
  await waitFor(() => expect(sent).toMatchObject({
    amenities: ['ANESTHESIA', 'XRAY_CT'], slogan: 'Лечим без боли', foundedYear: 2015, landmark: 'рядом с площадью Победы',
    faq: [{ q: 'Будет ли больно?', a: 'Нет, с анестезией.' }],
  }))
})

test('фото клиники: подсказка «без пациентов», порядок стрелками, удаление; регистратура — только смотрит', async () => {
  let order: unknown = null
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/clinic/profile', () => HttpResponse.json(empty)),
    http.get('*/api/clinic/photos', () => HttpResponse.json([photo(1, 'Холл'), photo(2, 'Кабинет 1')])),
    http.put('*/api/clinic/photos/order', async ({ request }) => {
      order = await request.json()
      return HttpResponse.json([photo(2, 'Кабинет 1'), photo(1, 'Холл')])
    }),
    http.delete('*/api/clinic/photos/1', () => HttpResponse.json([photo(2, 'Кабинет 1')])),
  )
  const user = userEvent.setup()
  const app = renderApp()
  await openChapter('Логотип и фото')
  expect(await screen.findByText(/Только помещения: без пациентов и их лиц/)).toBeInTheDocument()
  expect(await screen.findByRole('img', { name: 'Холл' })).toHaveAttribute('src', '/web/clinic-photos/1')
  await user.click(screen.getByRole('button', { name: 'Фото 1 позже' }))
  await waitFor(() => expect(order).toEqual({ ids: [2, 1] }))
  await user.click(await screen.findByRole('button', { name: 'Удалить фото 2' }))
  await waitFor(() => expect(screen.queryByRole('img', { name: 'Холл' })).toBeNull())
  expect(screen.getByText('1 из 8')).toBeInTheDocument()
  app.unmount()

  server.use(http.get('*/api/patient/me', () => HttpResponse.json({ ...me, admin: false, reception: true, doctorId: undefined })))
  renderApp()
  await openChapter('Логотип и фото')
  expect(await screen.findByRole('img', { name: 'Кабинет 1' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Удалить фото/ })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Сохранить страницу' })).toBeNull()
})

test('«Мой сайт»: ссылка tish.kg/<код>, «Сайт заполнен на N%», что добавить — ссылками; QR для печати', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/clinic/profile', () => HttpResponse.json({ ...empty, slogan: 'Лечим без боли' })),
    http.get('*/api/clinic/photos', () => HttpResponse.json([])),
    http.get('*/web/clinic', () => HttpResponse.json({
      name: 'Тест', settingUp: false, profile: { ...empty, slogan: 'Лечим без боли', amenities: ['PARKING'] }, photos: [],
      doctors: [{ fullName: 'Врач Один', photoUrl: '/doctors/1/photo?v=1', specialty: 'Терапевт' }, { fullName: 'Врач Два' }],
      services: [{ name: 'Чистка', durationMinutes: 60, priceSom: 2000 }, { name: 'Осмотр', durationMinutes: 30 }],
    } satisfies Schemas['ClinicPageControllerPage'])),
  )
  const user = userEvent.setup()
  renderApp()
  await openChapter('Сайт клиники')
  const card = await screen.findByRole('region', { name: 'Мой сайт' })
  expect(within(card).getByRole('link', { name: `${window.location.host}/test1` })).toHaveAttribute('href', `${window.location.origin}/c/test1`)
  // 2 из 11: слоган и «Что есть в клинике»
  expect(await within(card).findByText('Сайт заполнен на 18%')).toBeInTheDocument()
  expect(within(card).getByRole('button', { name: /Фото клиники\s*\(0 из 8\)/ })).toBeInTheDocument()
  expect(within(card).getByRole('button', { name: /Фото врачей\s*\(1 из 2\)/ })).toBeInTheDocument()
  expect(within(card).getByRole('button', { name: 'Цены у 1 услуги' })).toBeInTheDocument()
  expect(within(card).queryByRole('button', { name: /^Слоган/ })).toBeNull()
  await user.click(within(card).getByRole('button', { name: 'Цены у 1 услуги' }))
  expect(window.location.hash).toBe('#/clinic/services')
})

/** Четыре варианта стандартного «О клинике» (вымышленная клиника); для сайта выбран второй. */
const ABOUT = ['Стоматология «Тест» в Бишкеке — забота о зубах.', 'Стоматология «Тест» в Бишкеке принимает пациентов.',
  'Стоматология «Тест» помогает сохранить зубы здоровыми.', 'Стоматология «Тест»: лечим зубы.']

/** /web/clinic вымышленной клиники, которая ничего не заполняла: стандартные слоган и вопросы с сервера. */
const site: Schemas['ClinicPageControllerPage'] = {
  name: 'Тест', city: 'Бишкек', address: 'ул. Тестовая 7', settingUp: false, bookingUrl: '/c/test1#book', photos: [],
  hours: { days: ['MONDAY', 'TUESDAY'], start: '09:00', end: '18:00' }, doctors: [{ fullName: 'Врач Один' }], services: [],
  profile: { amenities: [], slogan: 'Стоматология в Бишкеке — запись онлайн за минуту', faq: [
    { q: 'Как записаться на приём?', a: 'Нажмите «Записаться онлайн».' }, { q: 'Будет ли больно?', a: 'Врач сделает обезболивание.' },
    { q: 'Нужно ли есть перед приёмом?', a: 'Лучше поесть заранее.' }] },
  defaults: {
    slogan: true, about: true, faq: true,
    ru: { slogan: 'Стоматология в Бишкеке — запись онлайн за минуту', about: ABOUT[1]!, faq: [
      { q: 'Как записаться на приём?', a: 'Нажмите «Записаться онлайн».' }, { q: 'Будет ли больно?', a: 'Врач сделает обезболивание.' },
      { q: 'Нужно ли есть перед приёмом?', a: 'Лучше поесть заранее.' }],
    slogans: ['Стоматология в Бишкеке — запись онлайн за минуту', 'Заботимся о ваших зубах в Бишкеке', 'Лечим зубы в Бишкеке', 'Здоровая улыбка начинается с осмотра'],
    abouts: ABOUT },
    ky: { slogan: 'Бишкектеги стоматология', about: 'Биздин клиника тиштерди дарылайт.', faq: [], slogans: [], abouts: [] },
  },
}

test('стандартные тексты в форме: пометка, без правок уходят пустыми (стандарт на сервере), «Вернуть стандартный», стёрли — не показывать', async () => {
  const sent: Schemas['ClinicProfile'][] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/clinic/profile', () => HttpResponse.json(empty)),
    http.get('*/api/clinic/photos', () => HttpResponse.json([])),
    http.get('*/web/clinic', () => HttpResponse.json(site)),
    http.put('*/api/clinic/profile', async ({ request }) => {
      const body = await request.json() as Schemas['ClinicProfile']
      sent.push(body)
      return HttpResponse.json({ ...body, slogan: body.slogan || undefined, about: body.about || undefined })
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await openChapter('Сайт клиники')
  await openChapter('Частые вопросы')
  const form = await screen.findByRole('form', { name: 'Страница клиники для пациентов' })
  const slogan = within(form).getByRole('textbox', { name: 'Слоган' })
  expect(slogan).toHaveValue('Стоматология в Бишкеке — запись онлайн за минуту')
  expect(within(form).getByText('Стандартный текст — можно изменить')).toBeInTheDocument()
  expect(within(form).getByRole('textbox', { name: 'О клинике' })).toHaveValue(ABOUT[1])
  expect(within(form).getByRole('textbox', { name: 'Вопрос 1' })).toHaveValue('Как записаться на приём?')
  expect(within(form).getByText(/Стандартные вопросы — можно изменить/)).toBeInTheDocument()

  // Поправили слоган — свой; «Вернуть стандартный» — снова стандартный
  await user.type(slogan, '!')
  expect(within(form).queryByText('Стандартный текст — можно изменить')).toBeNull()
  await user.click(within(form).getAllByRole('button', { name: 'Вернуть стандартный' })[0]!)
  expect(slogan).toHaveValue('Стоматология в Бишкеке — запись онлайн за минуту')

  // Галочка и «Сохранить»: стандартные тексты не сохраняются текстом
  await user.click(within(form).getByRole('checkbox', { name: /Парковка/ }))
  await user.click(within(form).getByRole('button', { name: 'Сохранить страницу' }))
  await waitFor(() => expect(sent).toHaveLength(1))
  expect(sent[0]).toMatchObject({ amenities: ['PARKING'], slogan: '', sloganHidden: false, about: '', faq: [], faqHidden: false })

  // Стёрли слоган и убрали все вопросы — «без слогана», «без вопросов»
  await user.clear(slogan)
  expect(within(form).getByText(/Пусто — на сайте не будет слогана/)).toBeInTheDocument()
  for (let i = 0; i < 3; i++) await user.click(within(form).getAllByRole('button', { name: 'Убрать вопрос' })[0]!)
  expect(within(form).getByText(/Вопросов на сайте не будет/)).toBeInTheDocument()
  await user.click(within(form).getByRole('button', { name: 'Сохранить страницу' }))
  await waitFor(() => expect(sent).toHaveLength(2))
  expect(sent[1]).toMatchObject({ slogan: '', sloganHidden: true, faq: [], faqHidden: true })

  // «Вернуть стандартные вопросы» — список снова стандартный
  await user.click(within(form).getByRole('button', { name: 'Вернуть стандартные вопросы' }))
  expect(within(form).getByRole('textbox', { name: 'Вопрос 3' })).toHaveValue('Нужно ли есть перед приёмом?')
})

test('«Мой сайт»: стандартные тексты — «заполнено базово», мягкие советы сделать их своими', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/clinic/profile', () => HttpResponse.json(empty)),
    http.get('*/api/clinic/photos', () => HttpResponse.json([])),
    http.get('*/web/clinic', () => HttpResponse.json(site)),
  )
  renderApp()
  await openChapter('Сайт клиники')
  const card = await screen.findByRole('region', { name: 'Мой сайт' })
  // 3 из 10: слоган, «О клинике», вопросы — стандартные, но на сайте есть
  expect(await within(card).findByText('Сайт заполнен на 30%')).toBeInTheDocument()
  expect(within(card).queryByRole('button', { name: /^Слоган/ })).toBeNull()
  expect(within(card).getByText(/сделайте их своими/)).toBeInTheDocument()
  expect(within(card).getByRole('button', { name: 'Напишите свой слоган (сейчас стандартный)' })).toBeInTheDocument()
  expect(within(card).getByRole('button', { name: /Расскажите о клинике своими словами/ })).toBeInTheDocument()
  expect(within(card).getByRole('button', { name: /Добавьте свои вопросы/ })).toBeInTheDocument()
  expect(within(card).getByRole('button', { name: /Фото клиники/ })).toBeInTheDocument()
})

test('«Другой вариант» листает 4 готовых текста, не трогая поле; «Взять этот текст» — в поле: не выбранный сайтом вариант сохраняется своим', async () => {
  const sent: Schemas['ClinicProfile'][] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/clinic/profile', () => HttpResponse.json(empty)),
    http.get('*/api/clinic/photos', () => HttpResponse.json([])),
    http.get('*/web/clinic', () => HttpResponse.json(site)),
    http.put('*/api/clinic/profile', async ({ request }) => {
      const body = await request.json() as Schemas['ClinicProfile']
      sent.push(body)
      return HttpResponse.json({ ...body, slogan: body.slogan || undefined, about: body.about || undefined })
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await openChapter('Сайт клиники')
  const form = await screen.findByRole('form', { name: 'Страница клиники для пациентов' })
  const slogan = within(form).getByRole('textbox', { name: 'Слоган' })
  const box = within(form).getByRole('group', { name: 'Варианты слогана' })
  expect(box).toHaveTextContent('вариант 1 из 4 · сейчас в поле')
  expect(within(box).getByRole('button', { name: 'Взять этот текст' })).toBeDisabled()
  // Листаем по кругу: 2, 3, 4, снова 1 — поле не меняется
  await user.click(within(box).getByRole('button', { name: '↻ Другой вариант' }))
  expect(box).toHaveTextContent('Заботимся о ваших зубах в Бишкеке')
  expect(box).toHaveTextContent('вариант 2 из 4')
  expect(slogan).toHaveValue('Стоматология в Бишкеке — запись онлайн за минуту')
  for (let i = 0; i < 3; i++) await user.click(within(box).getByRole('button', { name: '↻ Другой вариант' }))
  expect(box).toHaveTextContent('вариант 1 из 4')
  await user.click(within(box).getByRole('button', { name: '↻ Другой вариант' }))
  await user.click(within(box).getByRole('button', { name: 'Взять этот текст' }))
  expect(slogan).toHaveValue('Заботимся о ваших зубах в Бишкеке')
  expect(within(form).queryByText('Стандартный текст — можно изменить')).toBeNull()

  // «О клинике»: начинаем с выбранного сайтом (второй), берём третий — его можно поправить
  const about = within(form).getByRole('textbox', { name: 'О клинике' })
  expect(about).toHaveAttribute('placeholder', ABOUT[1])
  const aboutBox = within(form).getByRole('group', { name: 'Варианты текста «О клинике»' })
  expect(aboutBox).toHaveTextContent('вариант 2 из 4 · сейчас в поле')
  await user.click(within(aboutBox).getByRole('button', { name: '↻ Другой вариант' }))
  await user.click(within(aboutBox).getByRole('button', { name: 'Взять этот текст' }))
  await user.type(about, ' Ждём вас!')

  await user.click(within(form).getByRole('button', { name: 'Сохранить страницу' }))
  await waitFor(() => expect(sent).toHaveLength(1))
  expect(sent[0]).toMatchObject({ slogan: 'Заботимся о ваших зубах в Бишкеке', about: `${ABOUT[2]} Ждём вас!` })
})

test('«Цвет сайта»: бирюзовый по умолчанию, выбрали синий — уходит с формой', async () => {
  const sent: Schemas['ClinicProfile'][] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/clinic/profile', () => HttpResponse.json(empty)),
    http.get('*/api/clinic/photos', () => HttpResponse.json([])),
    http.get('*/web/clinic', () => HttpResponse.json(site)),
    http.put('*/api/clinic/profile', async ({ request }) => {
      const body = await request.json() as Schemas['ClinicProfile']
      sent.push(body)
      return HttpResponse.json(body)
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await openChapter('Сайт клиники')
  const form = await screen.findByRole('form', { name: 'Страница клиники для пациентов' })
  const colors = within(form).getByRole('group', { name: 'Цвет сайта' })
  expect(within(colors).getByRole('radio', { name: /Бирюзовый/ })).toBeChecked()
  await user.click(within(colors).getByRole('radio', { name: /Синий/ }))
  expect(within(colors).getByRole('radio', { name: /Синий/ }).closest('label')).toHaveClass('on', 'site-color-blue')
  await user.click(within(form).getByRole('button', { name: 'Сохранить страницу' }))
  await waitFor(() => expect(sent).toHaveLength(1))
  expect(sent[0]).toMatchObject({ siteColor: 'BLUE' })
})

test('«Профиль клиники»: по умолчанию «Взрослая и детская», «Только детская» с детским цветом уходит с формой', async () => {
  const sent: Schemas['ClinicProfile'][] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/clinic/profile', () => HttpResponse.json(empty)),
    http.get('*/api/clinic/photos', () => HttpResponse.json([])),
    http.get('*/web/clinic', () => HttpResponse.json(site)),
    http.put('*/api/clinic/profile', async ({ request }) => {
      const body = await request.json() as Schemas['ClinicProfile']
      sent.push(body)
      return HttpResponse.json(body)
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await openChapter('Сайт клиники')
  const form = await screen.findByRole('form', { name: 'Страница клиники для пациентов' })
  const profile = within(form).getByRole('group', { name: 'Профиль клиники' })
  expect(within(profile).getByRole('radio', { name: 'Взрослая и детская' })).toBeChecked()
  await user.click(within(profile).getByRole('radio', { name: 'Только детская' }))
  expect(within(profile).getByText(/Сайт говорит с родителями/)).toBeInTheDocument()
  expect(within(form).getByText(/Стандартные тексты сменятся на детские/)).toBeInTheDocument()
  await user.click(within(profile).getByRole('button', { name: 'Взять детский цвет' }))
  expect(within(form).getByRole('radio', { name: /Детский/ })).toBeChecked()
  await user.click(within(form).getByRole('button', { name: 'Сохранить страницу' }))
  await waitFor(() => expect(sent).toHaveLength(1))
  expect(sent[0]).toMatchObject({ audience: 'KIDS', siteColor: 'KIDS' })
})

test('логотип: загрузить (картинка уходит как есть), он в «О клинике»; убрать', async () => {
  let current: string | undefined
  let sent: FormDataEntryValue | null = null
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, clinic: { ...me.clinic!, logoUrl: current } })),
    http.get('*/api/clinic/profile', () => HttpResponse.json(empty)),
    http.get('*/api/clinic/photos', () => HttpResponse.json([])),
    http.post('*/api/clinic/logo', async ({ request }) => {
      sent = (await request.formData()).get('logo')
      current = '/web/clinic-logo/5'
      return HttpResponse.json({ url: current })
    }),
    http.delete('*/api/clinic/logo', () => {
      current = undefined
      return HttpResponse.json({})
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await openChapter('Логотип и фото')
  expect(await screen.findByText(/Логотипа нет/)).toBeInTheDocument()
  // Подсказка: логотип не только в документах, но и на сайте клиники
  expect(screen.getByText(/На сайте клиники — рядом с названием вместо буквы/)).toBeInTheDocument()
  await user.upload(screen.getByLabelText('Логотип клиники'), new File([new Uint8Array([137, 80, 78, 71])], 'logo.png', { type: 'image/png' }))
  expect(await screen.findByRole('img', { name: 'Логотип клиники' })).toHaveAttribute('src', '/web/clinic-logo/5')
  expect(sent).toMatchObject({ type: 'image/png', size: 4 })
  await user.click(screen.getByRole('button', { name: 'Убрать' }))
  expect(await screen.findByText(/Логотипа нет/)).toBeInTheDocument()
})
