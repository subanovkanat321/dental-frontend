import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { FREE_LINE, OFFER } from '../lib/brand'
import { server } from '../test/server'
import { Call } from './Call'
import { ClinicSite } from './ClinicSite'
import { Directory } from './Directory'
import { Go } from './Go'
import { Join } from './Join'
import type { ClinicPage, DirectoryClinic, Links } from './web'

afterEach(() => {
  window.history.replaceState(null, '', '/')
  localStorage.clear()
})

test('страница клиники: запись в Telegram, WhatsApp, звонок на каждый номер, врачи и цены; кыргызский', async () => {
  window.history.replaceState(null, '', '/c/abc123')
  let asked = ''
  server.use(http.get('*/web/clinic', ({ request }) => {
    asked = new URL(request.url).search
    return HttpResponse.json({
      name: 'Улыбка', address: 'Бишкек, Шевченко 6', phones: ['996555000111', '77012345678'], whatsapp: '996700999888', telegramUrl: 'https://t.me/tish_bot?start=c_abc123',
      doctors: [{ fullName: 'Айгерим Садыкова', about: 'терапевт' }], services: [{ name: 'Чистка', durationMinutes: 60, priceSom: 2000 }], settingUp: false
    } satisfies ClinicPage)
  }))
  const user = userEvent.setup()
  render(<ClinicSite />)
  expect(await screen.findByRole('heading', { name: 'Улыбка' })).toBeInTheDocument()
  expect(asked).toBe('?code=abc123')
  expect(screen.getByRole('link', { name: /Записаться онлайн в Telegram/ })).toHaveAttribute('href', 'https://t.me/tish_bot?start=c_abc123')
  expect(screen.getByRole('link', { name: /Позвонить \+996 555 000 111/ })).toHaveAttribute('href', 'tel:+996555000111')
  expect(screen.getByRole('link', { name: /Позвонить \+7 701 234 56 78/ })).toHaveAttribute('href', 'tel:+77012345678')
  expect(screen.getByRole('link', { name: 'Написать в WhatsApp' })).toHaveAttribute('href', expect.stringMatching(/^https:\/\/wa\.me\/996700999888\?text=/))
  expect(screen.getAllByText(/от 2\s000 сом/)[0]).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Кыргызча' }))
  expect(screen.getByRole('link', { name: /Telegram аркылуу онлайн жазылуу/ })).toBeInTheDocument()
  expect(screen.getAllByText(/2\s000 сомдон/)[0]).toBeInTheDocument()
  expect(localStorage.getItem('clinic.lang')).toBe('ky')
})

test('страница клиники: средняя оценка и отзывы с подписью «Айгуль Т.», «проверенный визит» и ответ клиники', async () => {
  window.history.replaceState(null, '', '/c/abc123')
  server.use(http.get('*/web/clinic', () => HttpResponse.json({
    name: 'Улыбка', doctors: [], services: [], settingUp: false, rating: { average: 4.7, count: 12 },
    reviews: [{ author: 'Айгуль Т.', rating: 5, text: 'Очень бережно лечили', visitedOn: '2026-11-20', doctorName: 'Айгерим Садыкова',
      reply: 'Спасибо, ждём снова!', repliedOn: '2026-11-21' }],
  } satisfies ClinicPage)))
  render(<ClinicSite />)
  expect(await screen.findByRole('heading', { name: 'Улыбка' })).toBeInTheDocument()
  expect(screen.getAllByText('4,7')[0]).toBeInTheDocument()
  expect(screen.getAllByText(/12 оценок/)[0]).toBeInTheDocument()
  const reviews = screen.getByRole('region', { name: 'Отзывы пациентов' })
  expect(reviews).toHaveTextContent('Айгуль Т.')
  expect(reviews).toHaveTextContent('✓ Проверенный визит')
  expect(reviews).toHaveTextContent('20 ноября 2026')
  expect(reviews).toHaveTextContent('Врач: Айгерим Садыкова')
  // Полоски 5★…1★ — по присланным отзывам, так и подписано
  expect(within(reviews).getByRole('list', { name: 'По последним 1 отзыву' })).toBeInTheDocument()
  expect(within(reviews).getByRole('listitem', { name: '5 звёзд: 1' })).toBeInTheDocument()
  expect(within(reviews).getByRole('img', { name: 'Оценка 5 из 5' })).toBeInTheDocument()
  expect(reviews).toHaveTextContent('Ответ клиники · 21 ноября 2026')
  expect(reviews).toHaveTextContent('Спасибо, ждём снова!')
})

test('страница клиники: меньше трёх оценок — средней нет', async () => {
  window.history.replaceState(null, '', '/c/abc123')
  server.use(http.get('*/web/clinic', () => HttpResponse.json({
    name: 'Улыбка', doctors: [], services: [], settingUp: false, rating: { count: 2 }, reviews: [],
  } satisfies ClinicPage)))
  render(<ClinicSite />)
  expect(await screen.findByRole('heading', { name: 'Улыбка' })).toBeInTheDocument()
  expect(screen.queryByText(/оценки/)).toBeNull()
  expect(screen.queryByRole('region', { name: 'Отзывы пациентов' })).toBeNull()
})

test('страница клиники с ?promo= из рекламы: код уходит в ссылку бота, кириллица и мусор — нет', async () => {
  server.use(http.get('*/web/clinic', () => HttpResponse.json({
    name: 'Улыбка', telegramUrl: 'https://t.me/tish_bot?start=c_abc123', doctors: [], services: [], settingUp: false
  } satisfies ClinicPage)))
  window.history.replaceState(null, '', '/c/abc123?promo=zuby10')
  const { unmount } = render(<ClinicSite />)
  expect(await screen.findByRole('link', { name: /Записаться онлайн в Telegram/ }))
    .toHaveAttribute('href', 'https://t.me/tish_bot?start=c_abc123-ZUBY10')
  expect(screen.getByText(/Промокод ZUBY10 подставится при записи в боте/)).toBeInTheDocument()
  unmount()

  window.history.replaceState(null, '', '/c/abc123?promo=%D0%9E%D0%A1%D0%95%D0%9D%D0%AC')
  render(<ClinicSite />)
  expect(await screen.findByRole('link', { name: /Записаться онлайн в Telegram/ })).toHaveAttribute('href', 'https://t.me/tish_bot?start=c_abc123')
  expect(screen.queryByText(/подставится/)).toBeNull()
})

test('страница клиники с ?from= (ссылка канала): метка уходит в ссылку бота, вместе с промокодом; мусор — нет', async () => {
  server.use(http.get('*/web/clinic', () => HttpResponse.json({
    name: 'Улыбка', telegramUrl: 'https://t.me/tish_bot?start=c_abc123', doctors: [], services: [], settingUp: false
  } satisfies ClinicPage)))
  window.history.replaceState(null, '', '/c/abc123?promo=zuby10&from=2gis')
  const { unmount } = render(<ClinicSite />)
  expect(await screen.findByRole('link', { name: /Записаться онлайн в Telegram/ }))
    .toHaveAttribute('href', 'https://t.me/tish_bot?start=c_abc123-ZUBY10_2gis')
  unmount()

  // Перешли внутри сайта клиники (адрес уже без метки) — откуда пришёл, помним до закрытия вкладки
  window.history.replaceState(null, '', '/c/abc123')
  const inside = render(<ClinicSite />)
  expect(await screen.findByRole('link', { name: /Записаться онлайн в Telegram/ })).toHaveAttribute('href', 'https://t.me/tish_bot?start=c_abc123_2gis')
  inside.unmount()

  sessionStorage.clear()
  window.history.replaceState(null, '', '/c/abc123?from=%3Cscript%3E')
  render(<ClinicSite />)
  expect(await screen.findByRole('link', { name: /Записаться онлайн в Telegram/ })).toHaveAttribute('href', 'https://t.me/tish_bot?start=c_abc123')
})

test('каталог: поиск по врачу без учёта «ё» и регистра — когда клиник больше пяти', async () => {
  const clinic = (name: string, doctor: string) => ({ name, pageUrl: `/c/${name}`, doctors: [{ fullName: doctor }] } satisfies DirectoryClinic)
  server.use(http.get('*/web/clinics', () => HttpResponse.json([clinic('Улыбка', 'Айгерим'), clinic('Дент', 'Пётр'), clinic('А', 'Б'), clinic('В', 'Г'),
    clinic('Д', 'Е'), clinic('Ж', 'З')])))
  const user = userEvent.setup()
  render(<Directory />)
  await user.type(await screen.findByRole('searchbox', { name: 'Клиника, врач, адрес или услуга' }), 'петр')
  expect(screen.getAllByRole('article')).toHaveLength(1)
  expect(screen.getByRole('heading', { name: 'Дент' })).toBeInTheDocument()
  await user.clear(screen.getByRole('searchbox'))
  await user.type(screen.getByRole('searchbox'), 'нет такого')
  expect(screen.getByText('Ничего не нашлось — попробуйте другое слово.')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Показать все клиники' }))
  expect(screen.getAllByRole('article')).toHaveLength(6)
  // Город у всех один (нет) — выбора городов нет
  expect(screen.queryByRole('group', { name: 'Город' })).not.toBeInTheDocument()
})

test('каталог: клиник мало — ни поиска, ни городов; два города — выбор города, он запоминается', async () => {
  const clinic = (name: string, city: string | undefined, address?: string) => ({ name, city, address, pageUrl: `/c/${name}`, doctors: [] } satisfies DirectoryClinic)
  let list = [clinic('Улыбка', 'Бишкек'), clinic('Дент', 'Бишкек')]
  server.use(http.get('*/web/clinics', () => HttpResponse.json(list)))
  const { unmount } = render(<Directory />)
  expect(await screen.findAllByRole('article')).toHaveLength(2)
  expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
  expect(screen.queryByRole('group', { name: 'Город' })).not.toBeInTheDocument()
  unmount()

  list = [...list, clinic('Ак-Тиш', 'Ош', 'ул. Ленина 1'), clinic('Без города', undefined)]
  const user = userEvent.setup()
  const second = render(<Directory />)
  const cities = await screen.findByRole('group', { name: 'Город' })
  expect(within(cities).getAllByRole('button').map((b) => b.textContent)).toEqual(['Все города', 'Бишкек 2', 'Ош 1'])
  await user.click(within(cities).getByRole('button', { name: /Ош/ }))
  expect(screen.getAllByRole('article')).toHaveLength(1)
  expect(screen.getByText(/Ош, ул\. Ленина 1/)).toBeInTheDocument()
  expect(localStorage.getItem('clinics.city')).toBe('Ош')
  second.unmount()

  // Вернулся — снова его город; «Все города» — снова все
  render(<Directory />)
  expect(await screen.findAllByRole('article')).toHaveLength(1)
  await user.click(screen.getByRole('button', { name: 'Все города' }))
  expect(screen.getAllByRole('article')).toHaveLength(4)
  expect(localStorage.getItem('clinics.city')).toBeNull()
})

test('заявка клиники: ошибки полей с сервера, потом «Заявка отправлена»', async () => {
  const bodies: Record<string, unknown>[] = []
  server.use(
    http.get('*/web/tariffs', () => HttpResponse.json({ pilotMonths: 3, tariffs: [{ code: 'S', name: 'Кабинет', monthSom: 1490, yearSom: 14900 }] })),
    http.post('*/web/clinic-applications', async ({ request }) => {
      const body = await request.json() as Record<string, unknown>
      bodies.push(body)
      return body.consent
        ? new HttpResponse(null, { status: 201 })
        : HttpResponse.json({ status: 422, errors: [{ field: 'consent', message: 'Нужно согласие' }] }, { status: 422 })
    }),
  )
  const user = userEvent.setup()
  render(<Join />)
  // Tish бесплатный (2026-11-25): вместо «Сколько стоит» — блок «Бесплатно», ни цен, ни срока пилота
  // Оффер — одна фраза, как на /go, /start и /about
  expect(await screen.findByText(FREE_LINE, { exact: false })).toBeInTheDocument()
  expect(screen.queryByText(/месяц[а-я]* — бесплатно/)).not.toBeInTheDocument()
  const free = screen.getByRole('region', { name: 'Бесплатно' })
  expect(free).toHaveTextContent('Все функции: запись, бот, напоминания')
  expect(free).toHaveTextContent('Без ограничений по врачам')
  expect(screen.queryByRole('heading', { name: 'Сколько стоит' })).not.toBeInTheDocument()
  expect(document.body.textContent).not.toMatch(/\d\s?сом|сом\/мес|в месяц|договоримся об условиях|пробн[а-я]* период/)
  // Главный путь — регистрация самим; заявка — «помогите подключить»
  for (const a of screen.getAllByRole('link', { name: OFFER })) expect(a).toHaveAttribute('href', '/start?from=join')
  // Вторая кнопка — «Помогите подключить» (2026-12-11): к короткой заявке
  expect(screen.getByRole('link', { name: 'Помогите подключить' })).toHaveAttribute('href', '#form')
  expect(screen.getByRole('heading', { name: 'Помогите подключить' })).toBeInTheDocument()
  // «Тур по Tish» — под «Что умеет» и в подвале
  for (const a of screen.getAllByRole('link', { name: /Тур по Tish/ })) expect(a).toHaveAttribute('href', '/tour')
  expect(screen.getAllByRole('link', { name: /Тур по Tish/ })).toHaveLength(2)
  expect(screen.queryByText('Кабинет')).not.toBeInTheDocument()
  expect(screen.queryByText(/1 490 сом/)).not.toBeInTheDocument()
  const form = screen.getByRole('form', { name: 'Заявка клиники' })
  await user.click(within(form).getByRole('button', { name: 'Частный врач' }))
  await user.type(within(form).getByRole('textbox', { name: /Кабинет/ }), 'Стоматолог Айгерим')
  await user.type(within(form).getByRole('textbox', { name: 'Телефон или WhatsApp' }), '555 000 111')
  // Коротко: без Telegram, числа врачей и комментария — остальное спросим по телефону
  expect(within(form).queryByRole('textbox', { name: /Telegram/ })).not.toBeInTheDocument()
  expect(within(form).queryByRole('spinbutton', { name: 'Сколько врачей' })).not.toBeInTheDocument()
  expect(within(form).queryByRole('textbox', { name: 'Комментарий' })).not.toBeInTheDocument()
  await user.click(within(form).getByRole('checkbox', { name: 'Перенести пациентов из Excel или другой программы' }))
  // Город — из справочника, а не вписать руками
  await user.click(within(form).getByRole('combobox', { name: /Город/ }))
  await user.click(await screen.findByRole('option', { name: 'Ош' }))
  await user.click(within(form).getByRole('button', { name: 'Оставить заявку' }))
  expect(await within(form).findByText('Нужно согласие')).toBeInTheDocument()
  await user.click(within(form).getByRole('checkbox', { name: /Согласен/ }))
  await user.click(within(form).getByRole('button', { name: 'Оставить заявку' }))
  expect(await screen.findByRole('heading', { name: 'Заявка отправлена' })).toBeInTheDocument()
  expect(bodies[1]).toMatchObject({ clinicName: 'Стоматолог Айгерим', phone: '+996555000111', telegram: null, city: 'Ош', solo: true, consent: true, website: '', doctors: null,
    message: 'Перенести пациентов из Excel или другой программы' })
})

test('/join?move=1#form (кнопка «Перенести пациентов» с /about): перенос уже отмечен, под галочкой — что и за сколько; после заявки — шаблон', async () => {
  const bodies: Record<string, unknown>[] = []
  server.use(http.post('*/web/clinic-applications', async ({ request }) => {
    bodies.push(await request.json() as Record<string, unknown>)
    return new HttpResponse(null, { status: 201 })
  }))
  window.history.replaceState(null, '', '/join?move=1#form')
  // jsdom не умеет прокручивать: подставляем свою прокрутку и смотрим, к чему страница подъехала
  const scrolled: string[] = []
  const original = Element.prototype.scrollIntoView
  Element.prototype.scrollIntoView = function (this: Element) { scrolled.push(this.id) }
  const user = userEvent.setup()
  render(<Join />)
  const form = screen.getByRole('form', { name: 'Заявка клиники' })
  const box = within(form).getByRole('checkbox', { name: 'Перенести пациентов из Excel или другой программы' })
  expect(box).toBeChecked()
  // Страница сама подъезжает к заявке — как и по /join#form
  await waitFor(() => expect(scrolled).toEqual(['form']))
  Element.prototype.scrollIntoView = original
  const hint = 'Перенесём за день: пациентов, прайс, сотрудников, склад, будущие записи и долги. День считаем с момента, когда получили таблицу. '
    + 'Историю лечения и снимки не переносим.'
  expect(within(form).getByText(hint)).toBeInTheDocument()
  // Сняли галочку — пояснение ушло; вернули — снова на месте
  await user.click(box)
  expect(within(form).queryByText(hint)).not.toBeInTheDocument()
  await user.click(box)
  expect(screen.getByText(/перенесём ваших пациентов и запустим за день\. Бесплатно\./)).toBeInTheDocument()
  await user.type(within(form).getByRole('textbox', { name: 'Клиника' }), 'Стоматология «Улыбка»')
  await user.type(within(form).getByRole('textbox', { name: 'Телефон или WhatsApp' }), '555 000 111')
  await user.click(within(form).getByRole('checkbox', { name: /Согласен/ }))
  await user.click(within(form).getByRole('button', { name: 'Оставить заявку' }))
  expect(await screen.findByRole('heading', { name: 'Заявка отправлена' })).toBeInTheDocument()
  expect(bodies[0]).toMatchObject({ clinicName: 'Стоматология «Улыбка»', message: 'Перенести пациентов из Excel или другой программы' })
  // Что приготовить, пока ждут звонка: таблица как есть или пустой шаблон (открытая ссылка)
  expect(screen.getByText(/приготовьте таблицу пациентов из Excel или выгрузку из прежней программы/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Скачать шаблон Excel' })).toHaveAttribute('href', '/web/import/tish-perenos.xlsx')
})

test('/join без ?move: перенос не отмечен, пояснения и шаблона после заявки нет', async () => {
  server.use(http.post('*/web/clinic-applications', () => new HttpResponse(null, { status: 201 })))
  const user = userEvent.setup()
  render(<Join />)
  const form = screen.getByRole('form', { name: 'Заявка клиники' })
  expect(within(form).getByRole('checkbox', { name: 'Перенести пациентов из Excel или другой программы' })).not.toBeChecked()
  expect(within(form).queryByText(/^Перенесём за день:/)).not.toBeInTheDocument()
  await user.type(within(form).getByRole('textbox', { name: 'Клиника' }), 'Стоматология «Улыбка»')
  await user.type(within(form).getByRole('textbox', { name: 'Телефон или WhatsApp' }), '555 000 111')
  await user.click(within(form).getByRole('checkbox', { name: /Согласен/ }))
  await user.click(within(form).getByRole('button', { name: 'Оставить заявку' }))
  expect(await screen.findByRole('heading', { name: 'Заявка отправлена' })).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Скачать шаблон Excel' })).not.toBeInTheDocument()
})

test('/go: сначала клиникам (оффер → /start, тур, как это работает, WhatsApp, Telegram, вход), пациентам — мелкой ссылкой внизу', async () => {
  server.use(
    http.get('*/web/links', () => HttpResponse.json({
      supportUrl: 'https://t.me/tish_support', supportTelegram: 'tish_support', supportPhones: ['996555000111', '996700222333'],
      supportWhatsapp: '996770444555', botUrl: 'https://t.me/tish_bot',
    } satisfies Links)),
  )
  const { container } = render(<Go />)
  expect(screen.getByRole('heading', { level: 1, name: 'Tish — программа для стоматологий Кыргызстана' })).toBeInTheDocument()
  expect(screen.getByText('Telegram-запись, ИИ-медкарта голосом, касса — в одном приложении')).toBeInTheDocument()
  const clinics = screen.getByRole('region', { name: 'Для клиник и частных врачей' })
  await within(clinics).findByRole('link', { name: /Спросить в WhatsApp/ })
  expect(await within(clinics).findByRole('link', { name: /Как это работает/ })).toHaveAttribute('href', '/about')
  // Порядок: подключить (с оффером) → тур по Tish → как это работает → WhatsApp → Telegram → вход
  expect(within(clinics).getByRole('link', { name: /Тур по Tish — 2 минуты/ })).toHaveAttribute('href', '/tour')
  const links = within(clinics).getAllByRole('link')
  expect(links.map((a) => a.getAttribute('href'))).toEqual(['/start', '/tour', '/about', 'https://wa.me/996770444555', 'https://t.me/tish_support', '/login'])
  expect(links[0]).toHaveAccessibleName(expect.stringContaining('Регистрация клиники'))
  expect(links[0]).toHaveAccessibleName(expect.stringContaining('Tish бесплатный'))
  expect(container.textContent).not.toMatch(/дней|месяц/)
  expect(links[0]).toHaveClass('main')
  // Первая ссылка страницы — подключение клиники; пациентам — своим блоком ниже, строкой «Записаться к стоматологу»
  const all = Array.from(container.querySelectorAll('main a')).map((a) => a.getAttribute('href'))
  expect(all.indexOf('/start')).toBeLessThan(all.indexOf('/clinics'))
  const patients = screen.getByRole('region', { name: 'Пациентам' })
  expect(within(patients).getByRole('link', { name: /Записаться к стоматологу/ })).toHaveAttribute('href', '/clinics')
  expect(within(patients).getByRole('link', { name: /Записаться к стоматологу/ })).not.toHaveClass('main')
  expect(screen.queryByRole('link', { name: /Скачать/ })).not.toBeInTheDocument()
  // Звонок — на каждый номер, WhatsApp второй раз не повторяем
  const contacts = screen.getByRole('region', { name: 'Позвонить' })
  expect(within(contacts).getAllByRole('link', { name: /^Позвонить/ }).map((a) => a.getAttribute('href'))).toEqual(['tel:+996555000111', 'tel:+996700222333'])
  expect(within(contacts).queryByRole('link', { name: /WhatsApp/ })).not.toBeInTheDocument()
  expect(within(contacts).getByRole('link', { name: 'Instagram @tish.app.kg' })).toHaveAttribute('href', 'https://www.instagram.com/tish.app.kg/')
})

test('/go без контактов: «Как это работает» ведёт на /about', async () => {
  server.use(http.get('*/web/links', () => HttpResponse.json({} satisfies Links)))
  render(<Go />)
  expect(await screen.findByRole('link', { name: /Как это работает/ })).toHaveAttribute('href', '/about')
  expect(screen.getByRole('region', { name: 'Мы в Instagram' })).toBeInTheDocument()
})

test('/go и страница клиники: нет WhatsApp — нет и кнопки WhatsApp', async () => {
  server.use(
    http.get('*/web/links', () => HttpResponse.json({ supportPhones: ['996555000111'] } satisfies Links)),
    http.get('*/web/tariffs', () => HttpResponse.json(null, { status: 500 })),
    http.get('*/web/clinic', () => HttpResponse.json({ name: 'Улыбка', phones: ['996555000111'], doctors: [], services: [], settingUp: false } satisfies ClinicPage)),
  )
  const go = render(<Go />)
  expect(await screen.findByRole('link', { name: /Позвонить/ })).toHaveAttribute('href', 'tel:+996555000111')
  expect(screen.getByRole('link', { name: /Регистрация клиники/ })).toHaveAttribute('href', '/start')
  expect(screen.queryByRole('link', { name: /WhatsApp/ })).not.toBeInTheDocument()
  go.unmount()

  render(<ClinicSite />)
  expect(await screen.findByRole('link', { name: /Позвонить/ })).toHaveAttribute('href', 'tel:+996555000111')
  expect(screen.queryByRole('link', { name: /WhatsApp/ })).not.toBeInTheDocument()
})

test('«‹ Назад»: пришли с нашей страницы — шаг назад в истории; по ссылке снаружи — на /go', async () => {
  server.use(http.get('*/web/tariffs', () => HttpResponse.json({ pilotMonths: 3, tariffs: [] })))
  const back = vi.spyOn(window.history, 'back').mockImplementation(() => {})
  const user = userEvent.setup()
  const outside = render(<Join />)
  const link = await screen.findByRole('link', { name: /Назад/ })
  expect(link).toHaveAttribute('href', '/go')
  // Открыли из Instagram: referrer чужой — обычная ссылка, history.back не зовём
  vi.spyOn(document, 'referrer', 'get').mockReturnValue('https://l.instagram.com/')
  await user.click(link)
  expect(back).not.toHaveBeenCalled()
  outside.unmount()

  window.history.pushState(null, '', '/join')
  vi.spyOn(document, 'referrer', 'get').mockReturnValue(`${window.location.origin}/go`)
  render(<Join />)
  await user.click(await screen.findByRole('link', { name: /Назад/ }))
  expect(back).toHaveBeenCalledOnce()
  // Внизу /join — без «Скачать приложение»
  expect(screen.queryByRole('link', { name: /Скачать/ })).not.toBeInTheDocument()
  vi.restoreAllMocks()
})

test('звонок: номер из фрагмента адреса', () => {
  window.history.replaceState(null, '', '/call.html#996555000111')
  render(<Call />)
  expect(screen.getByRole('link', { name: 'Позвонить +996 555 000 111' })).toHaveAttribute('href', 'tel:+996555000111')
})

test('SMS из Telegram: номер и текст из фрагмента — «Сообщения» с ними', () => {
  window.history.replaceState(null, '', `/call.html#${new URLSearchParams({ sms: '996700111222', body: 'Айгерим, приглашаю: https://t.me/bot?start=staff_x' })}`)
  render(<Call />)
  const link = screen.getByRole('link', { name: 'Отправить SMS на +996 700 111 222' })
  expect(link.getAttribute('href')).toMatch(/^sms:\+996700111222\?&body=/)
  expect(decodeURIComponent(link.getAttribute('href')!)).toContain('https://t.me/bot?start=staff_x')
})

test('/join из Instagram: подсказка «открыть в браузере» и WhatsApp, поля без автозаполнения', async () => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 14) Instagram 300.0.0.0 Android')
  server.use(
    http.get('*/web/tariffs', () => HttpResponse.json({ pilotMonths: 3, tariffs: [] })),
    http.get('*/web/links', () => HttpResponse.json({ supportPhones: ['996555000111'], supportWhatsapp: '996555000111' } satisfies Links)),
  )
  render(<Join />)
  expect(await screen.findByText(/Открыли из Instagram\?/)).toBeInTheDocument()
  expect(await screen.findByRole('link', { name: 'напишите нам в WhatsApp' })).toHaveAttribute('href', expect.stringMatching(/^https:\/\/wa\.me\/996555000111\?text=/))
  const form = screen.getByRole('form', { name: 'Заявка клиники' })
  expect(within(form).getByRole('textbox', { name: 'Как к вам обращаться' })).toHaveAttribute('autocomplete', 'off')
  vi.restoreAllMocks()
})

test('Instagram: подсказка «⋮ → Открыть в браузере» и запасная ссылка tg:// с тем же start', async () => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone) Instagram 300.0')
  window.history.replaceState(null, '', '/c/abc123')
  server.use(http.get('*/web/clinic', () => HttpResponse.json({
    name: 'Улыбка', telegramUrl: 'https://t.me/tish_bot?start=c_abc123', doctors: [], services: [], settingUp: false
  } satisfies ClinicPage)))
  render(<ClinicSite />)
  expect(await screen.findByText(/Открыть в браузере/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'открыть приложение Telegram' })).toHaveAttribute('href', 'tg://resolve?domain=tish_bot&start=c_abc123')
  vi.restoreAllMocks()
})

test('новая клиника ещё настраивается: «запись скоро» вместо кнопки записи', async () => {
  window.history.replaceState(null, '', '/c/new123')
  server.use(http.get('*/web/clinic', () => HttpResponse.json({
    name: 'Новая', settingUp: true, doctors: [], services: [{ name: 'Осмотр', durationMinutes: 30 }],
  } satisfies ClinicPage)))
  render(<ClinicSite />)
  expect(await screen.findByRole('status')).toHaveTextContent('Клиника ещё настраивается — запись скоро')
  expect(screen.queryByRole('link', { name: /Записаться онлайн/ })).not.toBeInTheDocument()
  expect(screen.queryByText(/Запишитесь онлайн за минуту/)).not.toBeInTheDocument()
})

test('каталог в Instagram: у клиники — «📲 открыть Telegram» по tg://', async () => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 Instagram 300.0')
  server.use(http.get('*/web/clinics', () => HttpResponse.json([
    { name: 'Улыбка', pageUrl: '/c/u', telegramUrl: 'https://t.me/tish_bot?start=c_u', doctors: [] } satisfies DirectoryClinic,
  ])))
  render(<Directory />)
  expect(await screen.findByRole('link', { name: /открыть Telegram/ })).toHaveAttribute('href', 'tg://resolve?domain=tish_bot&start=c_u_tish')
  expect(screen.getByText(/Открыть в браузере/)).toBeInTheDocument()
  vi.restoreAllMocks()
})

test('обычный браузер — без подсказки про Instagram', async () => {
  server.use(http.get('*/web/clinics', () => HttpResponse.json([
    { name: 'Улыбка', pageUrl: '/c/u', telegramUrl: 'https://t.me/tish_bot?start=c_u', doctors: [] } satisfies DirectoryClinic,
  ])))
  render(<Directory />)
  expect(await screen.findByRole('heading', { name: 'Улыбка' })).toBeInTheDocument()
  expect(screen.queryByText(/Открыть в браузере/)).not.toBeInTheDocument()
})

test('/join: ролика и презентации нет (удалены 2026-11-27) — блока «Посмотрите за минуту» нет', async () => {
  render(<Join />)
  // Оффер — одна фраза, как на /go, /start и /about
  expect(await screen.findByText(FREE_LINE, { exact: false })).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Посмотрите за минуту' })).not.toBeInTheDocument()
  expect(document.querySelector('video')).toBeNull()
})

test('страница клиники как сайт: разделы по порядку, чипы навигации, «Записаться к врачу» и блок записи внизу', async () => {
  window.history.replaceState(null, '', '/c/abc123')
  server.use(http.get('*/web/clinic', () => HttpResponse.json({
    name: 'Улыбка', address: 'Бишкек, Шевченко 6', phones: ['996555000111'], whatsapp: '996700999888', telegramUrl: 'https://t.me/tish_bot?start=c_abc123',
    bookingUrl: '/c/abc123#book', doctors: [{ fullName: 'Айгерим Садыкова', id: 3, pageUrl: '/c/abc123/d/3' }],
    services: [{ name: 'Чистка', durationMinutes: 60, priceSom: 2000 }], settingUp: false,
  } satisfies ClinicPage)))
  render(<ClinicSite />)
  expect(await screen.findByRole('heading', { level: 1, name: 'Улыбка' })).toBeInTheDocument()
  const nav = screen.getByRole('navigation', { name: 'Разделы страницы' })
  expect(within(nav).getAllByRole('link').slice(1).map((a) => a.textContent)).toEqual(['О клинике', 'Врачи', 'Услуги', 'Цены', 'Фото', 'Как добраться'])
  const titles = screen.getAllByRole('heading', { level: 2 }).filter((h) => !h.closest('.cs-form')).map((h) => h.textContent)
  // Своих фото нет — галерея фото-примеров с честным заголовком (lib/samplePhotos)
  expect(titles).toEqual(['О клинике', 'Врачи', 'Услуги', 'Цены на услуги', 'Какой бывает хорошая стоматология', 'Нас легко найти', 'Записаться онлайн'])
  // Клиника не написала «О клинике» — честный автотекст из её данных
  expect(screen.getByRole('region', { name: 'О клинике' })).toHaveTextContent('Стоматология, Бишкек, Шевченко 6: 1 врач, запись онлайн.')
  expect(screen.getByRole('link', { name: 'Записаться к врачу' })).toHaveAttribute('href', '/c/abc123?doctor=3#book')
  expect(within(screen.getByRole('navigation', { name: 'Навигация' })).getByRole('link', { name: /Клиники Tish/ })).toHaveAttribute('href', '/clinics')
  const booking = screen.getByRole('region', { name: 'Записаться онлайн' })
  expect(within(booking).getByText(/Напомним о приёме · перенос в один тап/)).toBeInTheDocument()
  await waitFor(() => expect(document.title).toBe('Стоматология «Улыбка» — врачи, цены, онлайн-запись'))
})

test('страница клиники: самозапись выключена — «Записаться через WhatsApp» и «Подберите мне время»', async () => {
  window.history.replaceState(null, '', '/c/abc123')
  server.use(http.get('*/web/clinic', () => HttpResponse.json({
    name: 'Улыбка', whatsapp: '996700999888', doctors: [], services: [], settingUp: false,
  } satisfies ClinicPage)))
  render(<ClinicSite />)
  const booking = await screen.findByRole('region', { name: 'Записаться онлайн' })
  expect(within(booking).getByRole('link', { name: /Записаться через WhatsApp/ })).toHaveAttribute('href', expect.stringMatching(/^https:\/\/wa\.me\/996700999888/))
  // «Подберите мне время» — настоящая заявка в лист ожидания (не ссылка в WhatsApp)
  server.use(http.get('*/web/booking', () => HttpResponse.json({ clinicName: 'Улыбка', available: false, unavailable: 'off', daysAhead: 14,
    doctors: [], services: [{ id: 5, name: 'Осмотр и консультация', durationMinutes: 30 }] } satisfies Schemas['WebBookingServiceInfo'])))
  await userEvent.click(within(booking).getByRole('button', { name: /Подберите мне время/ }))
  expect(await within(booking).findByRole('form', { name: 'Подберём время' })).toBeInTheDocument()
  expect(within(booking).getByRole('combobox', { name: 'Услуга' })).toHaveDisplayValue('Осмотр и консультация')
})
