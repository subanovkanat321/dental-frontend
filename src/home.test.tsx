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
  // Клиникам и лабораториям — полосой в самом верху; «Вход» — кто входит, выбирают внутри; клиника — тот же вход, что /login
  expect(screen.getByRole('link', { name: 'Вы стоматология? Всё о Tish для клиник' })).toHaveAttribute('href', '/about')
  expect(screen.getByRole('link', { name: 'Зубной техник или лаборатория? Tish для лабораторий' })).toHaveAttribute('href', '/labs')
  const nav = screen.getByRole('navigation', { name: 'Главное меню' })
  await user.click(within(nav).getByRole('button', { name: 'Вход' }))
  expect(within(nav).getByRole('link', { name: /^Клиника/ })).toHaveAttribute('href', '/login')
  // Карточки клиник из /web/clinics; в ссылках метка «с tish.kg» — клиника увидит её в записи
  const cards = await screen.findAllByRole('article')
  expect(cards).toHaveLength(2)
  expect(within(cards[0]!).getByRole('link', { name: 'Записаться' })).toHaveAttribute('href', '/c/aktish?from=tish#book')
  expect(within(cards[0]!).getByRole('list', { name: 'Врачи' })).toHaveTextContent('Айгуль Асанова')
  // Без записи на сайте — на страницу клиники (там бот); Telegram — отдельной кнопкой
  expect(within(cards[1]!).getByRole('link', { name: 'Записаться' })).toHaveAttribute('href', '/c/jemchug?from=tish')
  expect(within(cards[1]!).getByRole('link', { name: 'В Telegram' })).toHaveAttribute('href', 'https://t.me/tish_bot?start=c_jemchug_tish')
  // Поиск по врачу, потом пусто — «Показать все клиники»
  await user.type(screen.getByRole('searchbox', { name: 'Клиника, врач, услуга или что болит' }), 'нурлан')
  expect(screen.getAllByRole('article')).toHaveLength(1)
  await user.click(screen.getByRole('button', { name: 'Найти' }))
  await user.clear(screen.getByRole('searchbox'))
  await user.type(screen.getByRole('searchbox'), 'нет такой')
  await user.click(screen.getByRole('button', { name: 'Показать все клиники' }))
  expect(screen.getAllByRole('article')).toHaveLength(2)
  // Город — выбор в шапке поиска
  await user.click(within(screen.getByRole('group', { name: 'Город' })).getByRole('button', { name: /Ош/ }))
  expect(screen.getAllByRole('article')).toHaveLength(1)
  // Три шага для пациента, ниже — карточки для клиник и лабораторий (подробно — отдельный тест)
  expect(screen.getByRole('heading', { name: 'Как записаться' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Программа для стоматологии' })).toBeInTheDocument()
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

test('две двери ниже списка: клинике и лаборатории — что внутри, регистрация, вход и подробности; демо — если включено', async () => {
  server.use(unauthorized(), http.get('*/web/clinics', () => HttpResponse.json(CLINICS)),
    http.get('*/web/demo', () => HttpResponse.json({ enabled: true } satisfies Schemas['DemoControllerInfo'])))
  const user = userEvent.setup()
  renderApp()
  expect(await screen.findByRole('heading', { level: 2, name: 'Работаете в стоматологии?' })).toBeInTheDocument()
  // #for-clinics — прежний адрес главы для клиник: на него ведут старые ссылки
  const clinic = screen.getByRole('group', { name: 'Программа для стоматологии' })
  expect(clinic).toHaveAttribute('id', 'for-clinics')
  expect(within(clinic).getAllByRole('listitem')).toHaveLength(4)
  expect(within(clinic).getByRole('link', { name: 'Регистрация клиники' })).toHaveAttribute('href', '/start?from=home')
  expect(within(clinic).getByRole('link', { name: 'Вход: Программа для стоматологии' })).toHaveAttribute('href', '/login')
  expect(within(clinic).getByRole('link', { name: /Всё о Tish/ })).toHaveAttribute('href', '/about')
  expect(within(clinic).getByRole('link', { name: /Тур за 2 минуты/ })).toHaveAttribute('href', '/tour')
  expect(await within(clinic).findByRole('link', { name: /Посмотреть демо/ })).toHaveAttribute('href', '/demo')
  const lab = screen.getByRole('group', { name: 'Кабинет лаборатории' })
  expect(within(lab).getByRole('link', { name: 'Регистрация лаборатории' })).toHaveAttribute('href', '/l?new=1')
  expect(within(lab).getByRole('link', { name: 'Вход: Кабинет лаборатории' })).toHaveAttribute('href', '/l')
  expect(within(lab).getByRole('link', { name: /Что умеет кабинет/ })).toHaveAttribute('href', '/labs')
  // Снимки — с размерами (без сдвига вёрстки) и ленивые
  for (const img of [clinic, lab].map((door) => door.querySelector('img')!)) {
    expect(img).toHaveAttribute('loading', 'lazy')
    expect(img).toHaveAttribute('width')
  }
  await user.click(screen.getByRole('button', { name: 'Кыргызча' }))
  expect(screen.getByRole('group', { name: 'Стоматология үчүн программа' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Лабораторияны каттоо' })).toBeInTheDocument()
})

test('«Как записаться»: пример записи с меткой «Пример» — день и время выбираются, «Записаться» возвращает к поиску клиник', async () => {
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
  await user.click(within(example).getByRole('button', { name: 'Записаться' }))
  expect(scrolled).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' })
  expect(scrolled.mock.contexts.at(-1)).toBe(document.querySelector('.home'))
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

test('главная: поиск по услуге — цена «от», дешевле выше; «Свободно сегодня» — кнопкой с числом; ниже — цены на лечение', async () => {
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
  expect(await screen.findByRole('link', { name: 'Удаление зуба' })).toHaveAttribute('href', '/prices/udalenie-zuba')
  expect(await screen.findAllByRole('article')).toHaveLength(3)
  // Свободно сегодня — у одной клиники: она одна в списке, «Записаться» — сразу на это время
  const today = await within(screen.getByRole('group', { name: 'Что важнее' })).findByRole('button', { name: 'Свободно сегодня 1' })
  await user.click(today)
  await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(1))
  expect(within(screen.getByRole('article')).getByRole('link', { name: 'Записаться' })).toHaveAttribute('href', '/c/aktish?doctor=1&from=tish#book')
  await user.click(today)
  await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(3))
  await user.type(screen.getByRole('searchbox', { name: 'Клиника, врач, услуга или что болит' }), 'удаление')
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
