import { readFileSync } from 'node:fs'

import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from './api/client'
import { me, renderApp } from './test/fixtures'
import { server } from './test/server'

/** Клиники и врачи — вымышленные. */
const CLINICS: Schemas['DirectoryControllerClinic'][] = [
  { name: 'Ак-Тиш', address: 'ул. Токтогула 10', city: 'Бишкек', pageUrl: '/c/aktish', bookingUrl: '/c/aktish#book',
    doctors: [{ fullName: 'Айгуль Асанова' }, { fullName: 'Нурлан Бекович' }] },
  { name: 'Жемчуг', address: 'ул. Ленина 5', city: 'Ош', pageUrl: '/c/jemchug', telegramUrl: 'https://t.me/tish_bot?start=c_jemchug', doctors: [] },
]

const unauthorized = () => http.get('*/api/patient/me', () => HttpResponse.json({ detail: 'Войдите' }, { status: 401 }))

beforeEach(() => {
  localStorage.clear()
  window.history.replaceState(null, '', '/')
})
afterEach(() => { delete window.Telegram })

test('tish.kg без входа — главная для пациентов: поиск, клиники с «Записаться», вход для клиник рядом', async () => {
  server.use(unauthorized(), http.get('*/web/clinics', () => HttpResponse.json(CLINICS)),
    http.get('*/web/links', () => HttpResponse.json({ supportWhatsapp: '996700000999' } satisfies Schemas['LinksControllerLinks'])))
  const user = userEvent.setup()
  renderApp()
  expect(await screen.findByRole('heading', { level: 1, name: 'Запишитесь к стоматологу без звонков' })).toBeInTheDocument()
  await waitFor(() => expect(document.title).toBe('Tish (Тиш) — онлайн-запись к стоматологу в Бишкеке'))
  // Шапка: «Для клиник» (глава для клиник ниже на этой же странице) и «Вход для клиник» (тот же вход, что /login)
  const nav = screen.getByRole('navigation', { name: 'Главное меню' })
  expect(within(nav).getByRole('link', { name: 'Для клиник' })).toHaveAttribute('href', '/about')
  expect(within(nav).getByRole('link', { name: /Вход для клиник/ })).toHaveAttribute('href', '/login')
  // Карточки клиник из /web/clinics
  const cards = await screen.findAllByRole('article')
  expect(cards).toHaveLength(2)
  expect(within(cards[0]!).getByRole('link', { name: 'Записаться' })).toHaveAttribute('href', '/c/aktish#book')
  expect(within(cards[0]!).getByRole('list', { name: 'Врачи' })).toHaveTextContent('Айгуль Асанова')
  // Без записи на сайте — на страницу клиники (там бот); Telegram — отдельной кнопкой
  expect(within(cards[1]!).getByRole('link', { name: 'Записаться' })).toHaveAttribute('href', '/c/jemchug')
  expect(within(cards[1]!).getByRole('link', { name: 'В Telegram' })).toHaveAttribute('href', 'https://t.me/tish_bot?start=c_jemchug')
  // Поиск по врачу, потом пусто — «Показать все клиники»
  await user.type(screen.getByRole('searchbox', { name: 'Клиника, врач, адрес или услуга' }), 'нурлан')
  expect(screen.getAllByRole('article')).toHaveLength(1)
  await user.click(screen.getByRole('button', { name: 'Найти' }))
  await user.clear(screen.getByRole('searchbox'))
  await user.type(screen.getByRole('searchbox'), 'нет такой')
  await user.click(screen.getByRole('button', { name: 'Показать все клиники' }))
  expect(screen.getAllByRole('article')).toHaveLength(2)
  // Город — выбор в шапке поиска
  await user.click(within(screen.getByRole('group', { name: 'Город' })).getByRole('button', { name: /Ош/ }))
  expect(screen.getAllByRole('article')).toHaveLength(1)
  // Три шага для пациента, ниже — глава для клиник (подробно — отдельный тест)
  expect(screen.getByRole('heading', { name: 'Как записаться' })).toBeInTheDocument()
  expect(document.getElementById('for-clinics')).toHaveTextContent('Программа для стоматологии, которая работает за вас')
  // Внизу — сами контакты: номер WhatsApp из «Сведений о платформе», остальное — адреса Tish по умолчанию
  const contact = screen.getByRole('region', { name: 'Связаться с нами' })
  await waitFor(() => expect(within(contact).getByRole('link', { name: 'WhatsApp 0700 000 999' })).toHaveAttribute('href', expect.stringMatching(/^https:\/\/wa\.me\/996700000999\?text=/)))
  expect(within(contact).getByRole('link', { name: 'Позвонить 0558 162 998' })).toHaveAttribute('href', 'tel:+996558162998')
  expect(within(contact).getByRole('link', { name: 'Instagram @tish.app.kg' })).toHaveAttribute('href', 'https://www.instagram.com/tish.app.kg/')
  expect(within(contact).getByRole('link', { name: 'Telegram — поддержка @veratti_16' })).toHaveAttribute('href', 'https://t.me/veratti_16')
  // Telegram-группы врачей больше нет (2026-12-17): её заменило «Сообщество» в приложении
  expect(within(contact).queryByRole('link', { name: /Канал Tish/ })).not.toBeInTheDocument()
  for (const a of within(contact).getAllByRole('link').filter((a) => !a.getAttribute('href')!.startsWith('tel:'))) {
    expect(a).toHaveAttribute('rel', 'noopener noreferrer')
  }
  // Вход для клиник на главной не показываем
  expect(screen.queryByRole('heading', { name: 'Вход для клиники' })).not.toBeInTheDocument()
  // По-кыргызски — тексты и заголовок вкладки
  await user.click(screen.getByRole('button', { name: 'Кыргызча' }))
  expect(screen.getByRole('heading', { level: 1, name: 'Тиш дарыгерине чалбай эле жазылыңыз' })).toBeInTheDocument()
  await waitFor(() => expect(document.title).toBe('Tish (Тиш) — Бишкекте тиш дарыгерине онлайн жазылуу'))
})

test('регистрация клиники видна сразу: «Регистрация клиники» в шапке (from=header) и «Вы клиника?» под поиском', async () => {
  server.use(unauthorized(), http.get('*/web/clinics', () => HttpResponse.json(CLINICS)))
  renderApp()
  const nav = await screen.findByRole('navigation', { name: 'Главное меню' })
  expect(within(nav).getByRole('link', { name: 'Регистрация клиники' })).toHaveAttribute('href', '/start?from=header')
  const hero = screen.getByRole('region', { name: 'Запишитесь к стоматологу без звонков' })
  expect(hero).toHaveTextContent('Вы клиника?')
  expect(within(hero).getByRole('link', { name: 'Что умеет Tish ↓' })).toHaveAttribute('href', '#for-clinics')
})

test('глава «Для клиник»: «Регистрация клиники» — /start, демо — если включено, задачи вкладками, вопросы, контакты; по-кыргызски тоже', async () => {
  server.use(unauthorized(), http.get('*/web/clinics', () => HttpResponse.json(CLINICS)),
    http.get('*/web/demo', () => HttpResponse.json({ enabled: true } satisfies Schemas['DemoControllerInfo'])))
  const user = userEvent.setup()
  renderApp()
  const intro = await screen.findByRole('region', { name: 'Программа для стоматологии, которая работает за вас' })
  expect(intro).toHaveAttribute('id', 'for-clinics')
  expect(intro).toHaveTextContent('Бесплатно — без пробного срока и оплаты')
  expect(within(intro).getByRole('link', { name: 'Регистрация клиники' })).toHaveAttribute('href', '/start?from=home')
  expect(await within(intro).findByRole('link', { name: 'Посмотреть демо' })).toHaveAttribute('href', '/demo')
  expect(within(intro).getByRole('link', { name: /Тур по Tish/ })).toHaveAttribute('href', '/tour')
  expect(within(intro).getByRole('link', { name: 'Всё о Tish — подробно →' })).toHaveAttribute('href', '/about')
  // Снимки — с размерами (без сдвига вёрстки) и ленивые
  for (const img of within(intro).getAllByRole('img')) {
    expect(img).toHaveAttribute('loading', 'lazy')
    expect(img).toHaveAttribute('width')
  }
  // Задачи вкладками: первая открыта, щелчок и стрелки переключают, у панели — свой снимок
  const tabs = screen.getByRole('tablist', { name: 'Всё, что нужно клинике, — в одном месте' })
  expect(within(tabs).getAllByRole('tab')).toHaveLength(7)
  expect(within(tabs).getByRole('tab', { name: 'Запись и расписание' })).toHaveAttribute('aria-selected', 'true')
  await user.click(within(tabs).getByRole('tab', { name: 'Склад и лаборатория' }))
  const panel = screen.getByRole('tabpanel', { name: 'Склад и лаборатория' })
  expect(within(panel).getByRole('heading', { name: 'Материалы и заказы технику — под контролем' })).toBeInTheDocument()
  expect(within(panel).getByRole('img', { name: /Склад: материалы/ })).toBeInTheDocument()
  await user.keyboard('{ArrowRight}')
  expect(within(tabs).getByRole('tab', { name: 'Бот и Mini App' })).toHaveFocus()
  expect(screen.getByRole('tabpanel', { name: 'Бот и Mini App' })).toHaveTextContent('Пациент записывается сам — 24/7')
  await user.keyboard('{End}')
  expect(within(tabs).getByRole('tab', { name: 'Отзывы и возвраты' })).toHaveAttribute('aria-selected', 'true')
  // Как начать, защита данных, вопросы пациентов и клиник
  const how = screen.getByRole('region', { name: 'Как начать за 5 минут' })
  expect(within(how).getAllByRole('listitem')).toHaveLength(3)
  expect(within(how).getByRole('link', { name: 'Помогите подключить' })).toHaveAttribute('href', '/join#form')
  expect(screen.getByRole('region', { name: 'Данные клиники — под защитой' })).toHaveTextContent('Резервная копия — ежедневно')
  const faq = screen.getByRole('region', { name: 'Частые вопросы' })
  expect(within(faq).getByRole('group', { name: 'Пациентам' })).toHaveTextContent('Сколько стоит запись через Tish?')
  expect(within(faq).getByRole('group', { name: 'Клиникам' })).toHaveTextContent('Сколько стоит Tish?')
  // Последний призыв: начать, WhatsApp Tish, звонок и вход
  const final = screen.getByRole('region', { name: 'Меньше рутины — больше пациентов и спокойствия' })
  expect(within(final).getByRole('link', { name: 'Регистрация клиники' })).toHaveAttribute('href', '/start?from=home')
  expect(within(final).getByRole('link', { name: 'Написать в WhatsApp' })).toHaveAttribute('href', expect.stringMatching(/^https:\/\/wa\.me\/996558162998\?text=/))
  expect(within(final).getByRole('link', { name: /Позвонить/ })).toHaveAttribute('href', 'tel:+996558162998')
  expect(within(final).getByRole('link', { name: 'Вход для клиник →' })).toHaveAttribute('href', '/login')
  // Липкие кнопки телефона спрятаны, пока их не показал IntersectionObserver
  expect(document.querySelector('.hc-sticky')).toHaveAttribute('aria-hidden', 'true')
  // По-кыргызски — та же глава своими словами
  await user.click(screen.getByRole('button', { name: 'Кыргызча' }))
  expect(screen.getByRole('region', { name: 'Стоматология үчүн программа — сиз үчүн иштейт' })).toBeInTheDocument()
  expect(screen.getByRole('tab', { name: 'Кампа жана лаборатория' })).toBeInTheDocument()
})

test('главная — бирюзовая по умолчанию: без класса палитры на корне (синий и детский — запасные классы home.css)', async () => {
  server.use(unauthorized(), http.get('*/web/clinics', () => HttpResponse.json(CLINICS)))
  renderApp()
  await screen.findByRole('heading', { level: 1, name: 'Запишитесь к стоматологу без звонков' })
  const home = document.querySelector('.home')
  expect(home).not.toHaveClass('home-color-blue')
  expect(home).not.toHaveClass('home-color-kids')
})

test('пример записи в шапке — с меткой «Пример»: день и время выбираются, «Записаться» ведёт к списку клиник', async () => {
  server.use(unauthorized(), http.get('*/web/clinics', () => HttpResponse.json(CLINICS)))
  const scrolled = vi.fn()
  Element.prototype.scrollIntoView = scrolled
  const user = userEvent.setup()
  renderApp()
  const example = await screen.findByRole('group', { name: 'Пример записи: выберите день и время' })
  expect(example).toHaveTextContent('Пример')
  await user.click(within(example).getByRole('button', { name: /Чт/ }))
  expect(within(example).getByRole('button', { name: /Чт/ })).toHaveAttribute('aria-pressed', 'true')
  await user.click(within(example).getByRole('button', { name: '15:00' }))
  expect(within(example).getByRole('button', { name: '15:00' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.queryByText(/Выберите клинику — и запишитесь/)).not.toBeInTheDocument()
  await user.click(within(example).getByRole('button', { name: 'Записаться' }))
  expect(scrolled).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' })
  expect(screen.getByText(/Выберите клинику — и запишитесь к её врачу/)).toHaveAttribute('role', 'status')
  delete (Element.prototype as Partial<Element>).scrollIntoView
})

test('«Вход для клиник» (/login) — страница входа сотрудников, не главная', async () => {
  server.use(unauthorized(), http.get('*/web/config', () => HttpResponse.json({ botUsername: 'tish_test_bot', passwordLogin: true })))
  window.history.replaceState(null, '', '/login')
  renderApp()
  expect(await screen.findByRole('heading', { name: 'Вход для клиники' })).toBeInTheDocument()
  expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
})

test('сотрудник с входом на «/» — сразу CRM, без главной для пациентов', async () => {
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(me)), http.get('*/api/appointments', () => HttpResponse.json([])))
  renderApp()
  expect(await screen.findByRole('navigation', { name: 'Разделы' })).toBeInTheDocument()
  await waitFor(() => expect(document.title).toBe('Tish CRM'))
  expect(screen.queryByRole('heading', { name: 'Запишитесь к стоматологу без звонков' })).not.toBeInTheDocument()
})

test('вошедший на «/» в новой вкладке — сайт с «Открыть Tish»; открыл — CRM, и обновление страницы оставляет в CRM', async () => {
  sessionStorage.clear()
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(me)), http.get('*/api/appointments', () => HttpResponse.json([])))
  const first = renderApp()
  const open = await screen.findAllByRole('button', { name: /Открыть Tish/ })
  expect(screen.queryByRole('navigation', { name: 'Разделы' })).not.toBeInTheDocument()
  await userEvent.click(open[0]!)
  expect(await screen.findByRole('navigation', { name: 'Разделы' })).toBeInTheDocument()
  first.unmount()
  renderApp()
  expect(await screen.findByRole('navigation', { name: 'Разделы' })).toBeInTheDocument()
})

test('вошёл на /login и обновил страницу — снова CRM, а не сайт (2026-12-23)', async () => {
  sessionStorage.clear()
  let session = false
  server.use(
    http.get('*/api/patient/me', () => (session ? HttpResponse.json(me) : HttpResponse.json({ detail: 'Войдите' }, { status: 401 }))),
    http.get('*/web/config', () => HttpResponse.json({ botUsername: 'tish_test_bot', passwordLogin: true })),
    http.post('*/web/login/phone/password', () => { session = true; return new HttpResponse(null, { status: 204 }) }),
    http.get('*/api/appointments', () => HttpResponse.json([])),
  )
  window.history.replaceState(null, '', '/login')
  const first = renderApp()
  await userEvent.type(await screen.findByRole('textbox', { name: 'Логин или телефон' }), '0700 000 031')
  await userEvent.type(screen.getByLabelText('Пароль'), 'Тишина2026')
  // Одна форма входа не считается «открыли приложение»
  expect(sessionStorage.getItem('tish.appOpened')).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Войти' }))
  expect(await screen.findByRole('navigation', { name: 'Разделы' })).toBeInTheDocument()
  expect(window.location.pathname).toBe('/')
  first.unmount()
  renderApp()
  expect(await screen.findByRole('navigation', { name: 'Разделы' })).toBeInTheDocument()
})

test('Telegram Mini App с устаревшей подписью — как раньше, «откройте из бота», а не главная', async () => {
  window.Telegram = { WebApp: { initData: 'query_id=1&hash=abc' } } as unknown as typeof window.Telegram
  server.use(unauthorized())
  renderApp()
  expect(await screen.findByRole('heading', { name: 'Tish CRM' })).toBeInTheDocument()
  expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
})

test('главная: «Свободно сегодня», поиск по услуге с ценой «от» (дешевле — выше), цены и «Все фильтры» (2026-12-01)', async () => {
  const withPrices: Schemas['DirectoryControllerClinic'][] = [
    { ...CLINICS[0]!, services: [{ name: 'Удаление зуба мудрости', group: 'SURGERY', priceSom: 3000, topics: [] }] },
    { ...CLINICS[1]!, services: [{ name: 'Удаление зуба', group: 'SURGERY', priceSom: 1200, topics: [] }, { name: 'Чистка', group: 'HYGIENE', priceSom: 2000, topics: [] }] },
    { name: 'Без удаления', address: 'ул. Тест 1', city: 'Бишкек', pageUrl: '/c/none', doctors: [], services: [{ name: 'Чистка', group: 'HYGIENE', priceSom: 1500, topics: [] }] },
  ]
  const soon = new Date(Date.now() + 3 * 3600_000).toISOString()
  server.use(unauthorized(), http.get('*/web/clinics', () => HttpResponse.json(withPrices)),
    http.get('*/web/free-today', () => HttpResponse.json([{ bookingUrl: '/c/aktish?doctor=1#book', clinicCode: 'aktish', clinicName: 'Ак-Тиш',
      doctorId: 1, doctorName: 'Айгуль Асанова', durationMinutes: 30, pageUrl: '/c/aktish', serviceName: 'Осмотр', serviceTypeId: 1, startAt: soon }] satisfies Schemas['FreeTodayWindow'][])),
    http.get('*/web/prices', () => HttpResponse.json([
      { slug: 'udalenie-zuba', title: 'Удаление зуба', genitive: 'удаления зуба', url: '/prices/udalenie-zuba', count: 2, minSom: 1200, cities: [], words: [],
        spread: { count: 2, minSom: 1200, medianSom: 2100, maxSom: 3000, cheapestName: 'Улыбка', cheapestUrl: '/c/smile' } },
    ] satisfies Schemas['PricePagesTopic'][])))
  const user = userEvent.setup()
  renderApp()
  const free = await screen.findByRole('region', { name: /Болит зуб\? Свободно сегодня/ })
  expect(within(free).getByRole('link', { name: /^Записаться: .*Ак-Тиш$/ })).toHaveAttribute('href', '/c/aktish?doctor=1#book')
  expect(screen.getByRole('navigation', { name: 'Цены' })).toContainElement(screen.getByRole('link', { name: 'Удаление зуба' }))
  expect(screen.getByRole('link', { name: 'Все фильтры и клиники →' })).toHaveAttribute('href', '/clinics')
  await screen.findAllByRole('article')
  await user.type(screen.getByRole('searchbox', { name: 'Клиника, врач, адрес или услуга' }), 'удаление')
  const cards = screen.getAllByRole('article')
  expect(cards).toHaveLength(2)
  // Дешевле — выше: «Жемчуг» (от 1 200) раньше «Ак-Тиш» (от 3 000); у карточки — найденная услуга с ценой
  expect(cards[0]).toHaveTextContent('Жемчуг')
  expect(cards[0]).toHaveTextContent(/Удаление зуба\s*от 1\s200 сом/)
  expect(cards[1]).toHaveTextContent('Ак-Тиш')
})

test('главная: «Подключите Telegram» одной строкой в разделе для пациентов «Как записаться», не наверху', async () => {
  server.use(unauthorized(), http.get('*/web/clinics', () => HttpResponse.json(CLINICS)))
  renderApp()
  await screen.findAllByRole('article')
  const perks = screen.getByRole('complementary', { name: 'Подключите Telegram — так удобнее' })
  expect(perks).toHaveTextContent('В боте нажмите «📱 Поделиться номером» — запись появится в Telegram.')
  expect(screen.getByRole('heading', { level: 2, name: 'Как записаться' }).closest('section')).toContainElement(perks)
  expect(screen.getByRole('heading', { level: 1 }).compareDocumentPosition(perks) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
})

test('первый экран не прыгает: пока цены грузятся — пустое место строки «Цены», потом сама строка', async () => {
  let answer: (() => void) | null = null
  server.use(unauthorized(), http.get('*/web/clinics', () => HttpResponse.json(CLINICS)),
    http.get('*/web/prices', () => new Promise<Response>((resolve) => {
      answer = () => resolve(HttpResponse.json([{ slug: 'udalenie-zuba', title: 'Удаление зуба', genitive: 'удаления зуба', url: '/prices/udalenie-zuba',
        count: 2, minSom: 1200, cities: [], words: [],
        spread: { count: 2, minSom: 1200, medianSom: 2100, maxSom: 3000, cheapestName: 'Улыбка', cheapestUrl: '/c/smile' } }] satisfies Schemas['PricePagesTopic'][]))
    })))
  renderApp()
  await screen.findByRole('heading', { level: 1, name: 'Запишитесь к стоматологу без звонков' })
  await waitFor(() => expect(answer).not.toBeNull())
  expect(document.querySelector('.home-prices-wait')).toBeInTheDocument()
  expect(screen.queryByRole('navigation', { name: 'Цены' })).not.toBeInTheDocument()
  answer!()
  expect(await screen.findByRole('navigation', { name: 'Цены' })).toContainElement(screen.getByRole('link', { name: 'Удаление зуба' }))
  expect(document.querySelector('.home-prices-wait')).not.toBeInTheDocument()
  // Место — по высоте строки: на телефоне ссылки в 3 строки, на компьютере в 2
  const css = readFileSync('src/site/home.css', 'utf8')
  expect(css).toMatch(/\.home-prices-wait \{ min-height: 5\.2rem; \}/)
  expect(css).toMatch(/@media \(min-width: 760px\) \{ \.home-prices-wait \{ min-height: 3rem; \} \}/)
})

test('строка «Вы стоматология? Всё о Tish для клиник» — белым по переливу: общее «.home a» (цвет ссылок) её не перекрашивает', () => {
  const css = readFileSync('src/site/home.css', 'utf8')
  const style = document.createElement('style')
  style.textContent = css.replace(/@import[^;]+;/g, '')
  document.head.append(style)
  document.body.insertAdjacentHTML('beforeend', '<div class="home"><a class="home-clinics-strip" href="/about">Вы стоматология? <b>Всё о Tish</b></a><a href="/x">ссылка</a></div>')
  const strip = document.querySelector<HTMLElement>('.home-clinics-strip')!
  expect(getComputedStyle(strip).color).toBe('rgb(255, 255, 255)')
  expect(getComputedStyle(document.querySelector<HTMLElement>('.home a[href="/x"]')!).color).not.toBe('rgb(255, 255, 255)')
  style.remove()
  document.querySelector('.home')!.remove()
})

test('зуб первого экрана свисает ниже героя — «Свободно сегодня» и список клиник рисуются поверх него, а не под белой дымкой', () => {
  const css = readFileSync('src/site/home.css', 'utf8')
  // .home-hero — position: relative (рисуется после обычных блоков); следующие блоки тоже позиционированы — и они позже в DOM
  expect(css).toMatch(/\.home-main \.home-hero \{ position: relative;/)
  expect(css).toMatch(/\.home-free-today, \.home-main \.home-list \{ position: relative; \}/)
})
