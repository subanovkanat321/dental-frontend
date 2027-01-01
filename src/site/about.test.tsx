import { render, screen, within } from '@testing-library/react'
import { existsSync } from 'node:fs'

import { About } from './About'
import { FREE_LINE, MOVE_PROMISE } from '../lib/brand'

test('сайт-визитка /about: герой, части ролика, заявка и контакты — кликабельные ссылки', () => {
  render(<About />)
  expect(screen.getByRole('heading', { level: 1, name: 'Сколько пациентов вы теряете, потому что не успели ответить?' })).toBeInTheDocument()
  expect(screen.getByText(/программа для стоматологии, которая работает за вас круглосуточно/)).toBeInTheDocument()
  // Возможности — не карточками под первым экраном, а бегущей строкой (2026-12-16: меньше текста на странице)
  const marquee = within(screen.getByLabelText('Что есть в Tish'))
  for (const point of [/Самозапись 24\/7/, /ИИ-помощник/, /Касса и долги/, /Склад материалов/, /Сайт клиники/]) {
    expect(marquee.getAllByText(point)[0]).toBeInTheDocument()
  }
  // Части — сверху вниз (2026-11-30: «Быстрая запись» и «Приём» вместо ИИ-диктовки, карты зубов и «Вся история»)
  for (const title of [/не только на лечении/, /Пациент записывается сам/, /Вся клиника — на одном экране/, /за пять секунд/,
    /ещё до осмотра/, /Вся челюсть и каждый зуб/, /Пациент видит своё лечение/, /деньги, которые уже ваши/, /В цифрах/, /свои права/, /частному врачу/]) {
    expect(screen.getByRole('heading', { level: 2, name: title })).toBeInTheDocument()
  }
  // «Регистрация клиники» — сама (/start, метка from=about для «Аналитики»): в шапке, вверху, в «Как начать» и внизу
  const tries = screen.getAllByRole('link', { name: 'Регистрация клиники' })
  expect(tries.length).toBeGreaterThanOrEqual(4)
  for (const a of tries) expect(a).toHaveAttribute('href', '/start?from=about')
  // «Тур по Tish» (/tour): в шапке, под первым экраном и в подвале
  const tours = screen.getAllByRole('link', { name: /Тур по Tish/ })
  expect(tours.length).toBeGreaterThanOrEqual(3)
  for (const a of tours) expect(a).toHaveAttribute('href', '/tour')
  // Вторая кнопка — написать нам в WhatsApp (вверху и внизу)
  expect(screen.getAllByRole('link', { name: /Написать нам в WhatsApp/ }).length).toBeGreaterThanOrEqual(2)
  // Срок пробного периода не обещаем, заявка — только как «помогите подключить»
  expect(screen.queryByText(/месяц[а-я]* бесплатно|[0-9] месяц[а-я]* —/)).not.toBeInTheDocument()
  expect(screen.queryByText(/дней бесплатно|Оставьте заявку — мы позвоним и/)).not.toBeInTheDocument()
  // «Помогите подключить» — второй кнопкой рядом с регистрацией в «Как начать» (2026-12-11), а не мелкой ссылкой
  expect(within(screen.getByRole('region', { name: 'Как начать за 5 минут' })).getByRole('link', { name: 'Помогите подключить' }))
    .toHaveAttribute('href', '/join#form')
  expect(screen.queryByRole('link', { name: 'Оставьте заявку' })).not.toBeInTheDocument()
  // Оффер — одна фраза, как на /go, /start и /join: под кнопкой вверху, внизу и в «Сколько стоит?»
  expect(screen.getByText('Tish бесплатный — без оплаты и пробного срока, клиника готова за 5 минут, с телефона или компьютера')).toBeInTheDocument()
  expect(screen.getAllByText(new RegExp(`^${FREE_LINE}`)).length).toBeGreaterThanOrEqual(1)
  // Сегодняшние функции: кресла, «Что сделали сегодня?», напоминание в WhatsApp, «позвать автоматически», общие расходы
  for (const point of [/Два врача на одном кресле/, /Что сделали сегодня\?/, /напоминание уходит в WhatsApp/, /звать автоматически/, /Общие расходы клиники/]) {
    expect(screen.getByText(point)).toBeInTheDocument()
  }
  // «Как начать за 5 минут» — три шага; частые вопросы
  const how = within(screen.getByRole('region', { name: 'Как начать за 5 минут' }))
  expect(how.getAllByRole('listitem')).toHaveLength(3)
  const faq = within(screen.getByRole('region', { name: 'Частые вопросы' }))
  // Tish бесплатный (2026-11-25): ни цен, ни «договоримся», WhatsApp — честно, это плата Meta
  expect(faq.getByText(/Нисколько — Tish бесплатный/)).toHaveTextContent('Meta')
  expect(document.body.textContent).not.toMatch(/договоримся об условиях|цена зависит|сом\/мес/)
  for (const q of ['Сколько стоит?', 'Данные в безопасности?', 'Где хранятся данные и можно ли их забрать?', 'Нужен ли Telegram?']) {
    expect(faq.getByText(q)).toBeInTheDocument()
  }

  const contacts = within(screen.getByRole('region', { name: /Меньше рутины/ }))
  expect(contacts.getByRole('link', { name: /Instagram @tish\.app\.kg/ })).toHaveAttribute('href', 'https://www.instagram.com/tish.app.kg/')
  expect(contacts.getByRole('link', { name: /Telegram @veratti_16/ })).toHaveAttribute('href', 'https://t.me/veratti_16')
  const wa = contacts.getByRole('link', { name: /WhatsApp 0558 162 998/ })
  expect(wa.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/996558162998\?text=/)
  expect(decodeURIComponent(new URL(wa.getAttribute('href')!).search)).toContain('Хочу узнать про Tish для клиники')
  expect(contacts.getByRole('link', { name: /Телефон 0558 162 998/ })).toHaveAttribute('href', 'tel:+996558162998')
  // Внешние ссылки — в новой вкладке и без доступа к нашей странице
  expect(wa).toHaveAttribute('rel', 'noopener noreferrer')
})

test('«Переезд»: обещание отдельным экраном — что перенесём, заявка с отмеченным переносом, срок и «не переносим»', () => {
  render(<About />)
  const move = within(screen.getByRole('region', { name: MOVE_PROMISE }))
  expect(move.getByRole('heading', { level: 2, name: 'Перенесём ваших пациентов и запустим за день' })).toBeInTheDocument()
  // Ровно то, что умеет шаблон переезда (WorkbookSheet бэкенда), — и ничего сверх
  expect(within(move.getByRole('list', { name: 'Что перенесём' })).getAllByRole('listitem').map((li) => li.lastChild?.textContent))
    .toEqual(['Пациенты', 'Услуги и цены', 'Сотрудники', 'Склад', 'Будущие записи', 'Долги'])
  // Главное действие — заявка «Помогите подключить» с уже отмеченным переносом; второе — сразу написать, с готовым текстом
  expect(move.getByRole('link', { name: 'Перенести пациентов' })).toHaveAttribute('href', '/join?move=1#form')
  const wa = move.getByRole('link', { name: /Написать нам в WhatsApp/ })
  expect(wa.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/996558162998\?text=/)
  expect(decodeURIComponent(new URL(wa.getAttribute('href')!).search)).toContain('Хотим перенести пациентов в Tish')
  // Срок и честная оговорка — рядом с обещанием
  expect(move.getByText('День считаем с момента, когда получили таблицу. Историю лечения и снимки не переносим.')).toBeInTheDocument()
  // Видно с первого экрана: плашка под кнопками ведёт к этому экрану; в бегущей строке и в точках справа — тоже
  expect(screen.getByRole('link', { name: /Перенесём базу за день/ })).toHaveAttribute('href', '#move')
  expect(within(screen.getByLabelText('Что есть в Tish')).getAllByText(/Перенос из Excel за день/)[0]).toBeInTheDocument()
  expect(within(screen.getByRole('navigation', { name: 'Слайды' })).getByRole('link', { name: 'Переезд' })).toHaveAttribute('href', '#move')
  // В «Частых вопросах» — тот же срок и то же «не переносим»; лишнего («ничего не потеряется») не обещаем
  const answer = within(screen.getByRole('region', { name: 'Частые вопросы' })).getByText(/^Перенесём за день: пациентов, прайс, сотрудников/)
  expect(answer).toHaveTextContent('склад, будущие записи и долги. День считаем с момента, когда получили таблицу. Историю лечения и снимки не переносим.')
  expect(document.body.textContent).not.toMatch(/ничего не потеряется/)
  // О переносе — один раз крупно, а не мелкой строкой в «Для кого» и «Как начать»
  expect(within(screen.getByRole('region', { name: 'Как начать за 5 минут' })).getByText('Не хотите сами? Оставьте номер — позвоним и подключим.')).toBeInTheDocument()
})

test('сайт-визитка: ролика нет — первый экран из кадров приложения, остальные картинки грузятся лениво', () => {
  const { container } = render(<About />)
  expect(container.querySelector('video')).toBeNull()
  const imgs = [...container.querySelectorAll('img')].filter((i) => i.getAttribute('src')?.includes('/about/'))
  expect(imgs.length).toBeGreaterThan(10)
  for (const img of imgs) expect(img.getAttribute('alt')).not.toBe('')
  // Каждая картинка есть в public/about (старые снимки удалены 2026-11-30)
  for (const img of imgs) expect(existsSync(`public${img.getAttribute('src')}`)).toBe(true)
  expect(container.querySelectorAll('.hero-vis img')).toHaveLength(2)
  for (const img of imgs.filter((i) => !i.closest('.hero-vis'))) expect(img).toHaveAttribute('loading', 'lazy')
})


test('«Посмотреть демо»: пока /web/demo не ответил, место под кнопку занято (невидимая, не нажимается) — страница не прыгает', async () => {
  const { http, HttpResponse } = await import('msw')
  const { server } = await import('../test/server')
  const { waitFor } = await import('@testing-library/react')
  let answer: (v: unknown) => void = () => {}
  const answered = new Promise((r) => { answer = r })
  server.use(http.get('*/web/demo', async () => { await answered; return HttpResponse.json({ enabled: true }) }))
  const { container } = render(<About />)
  const hero = container.querySelector('.hero-copy .about-ctas')!
  const waiting = hero.querySelector('[data-waiting]')
  expect(waiting).toHaveTextContent('Посмотреть демо')
  expect(waiting).toHaveAttribute('aria-hidden', 'true')
  expect(waiting).toHaveAttribute('tabindex', '-1')
  expect(waiting).toHaveStyle({ visibility: 'hidden' })
  const count = hero.children.length
  answer(null)
  await waitFor(() => expect(within(hero as HTMLElement).getByRole('link', { name: /Посмотреть демо/ })).toBeVisible())
  expect(hero.children.length).toBe(count)
  expect(hero.querySelector('[data-waiting]')).toBeNull()
})

test('«Посмотреть демо»: демо выключено — кнопки нет', async () => {
  const { waitFor } = await import('@testing-library/react')
  const { container } = render(<About />)
  await waitFor(() => expect(container.querySelector('.hero-copy .about-ctas [data-waiting]')).toBeNull())
  expect(screen.queryByRole('link', { name: /Посмотреть демо/ })).toBeNull()
})
