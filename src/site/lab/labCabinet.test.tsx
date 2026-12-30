import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { nav } from '../../lib/outLinks'
import { QR_SCREEN } from '../../lib/qrScreen'
import { fakeLab, labClient, labMenu, labOrder, labTask, menuItem, openLab, tishClinic, tishOrder, warmLab, workRow } from '../../test/lab'
import { server } from '../../test/server'

/** Вход и регистрация, меню и настройки кабинета лаборатории (/l). Лаборатории, клиники и техники вымышленные. */
beforeAll(warmLab, 60_000)
beforeEach(() => localStorage.clear())
afterEach(() => { window.history.replaceState(null, '', '/'); vi.unstubAllGlobals() })

type Login = Schemas['LabLinkViewsLogin']
const BOT = 'https://t.me/dental_bot?start=lab_x'

/** Вход через бота: state меняет тест — как будто человек нажал кнопку в Telegram. */
function telegram(start: Login['state'] = 'none') {
  const login = { state: start, sent: [] as { body: unknown; web: string | null }[] }
  server.use(
    http.get('*/web/l/login', () => HttpResponse.json({ state: login.state, link: login.state === 'waiting' ? BOT : undefined } satisfies Login)),
    http.post('*/web/l/login', async ({ request }) => {
      login.sent.push({ body: await request.json().catch(() => null), web: request.headers.get('X-Dental-Web') })
      login.state = 'waiting'
      return HttpResponse.json({ state: login.state, link: BOT } satisfies Login)
    }),
    http.delete('*/web/l/login', () => { login.state = 'none'; return new HttpResponse(null, { status: 204 }) }),
  )
  return login
}
const backToTab = () => document.dispatchEvent(new Event('visibilitychange'))

test('Вход по номеру через бота: на сводке наряды двух клиник по сроку, открыть, выключить уведомления и выйти', async () => {
  const lab = fakeLab({ cabinet: { team: false, clinics: [tishClinic(5, 'Клиника-А', [{ number: 12, dueOn: '2027-02-10' }]), tishClinic(6, 'Клиника-Б', [{ number: 12, dueOn: '2027-02-01' }])] } })
  const login = telegram()
  server.use(
    http.get('*/web/l/my/6/12', () => HttpResponse.json(tishOrder({ clinicName: 'Клиника-Б' }))),
    http.delete('*/web/l/notify', () => { lab.cabinet.notified = false; return new HttpResponse(null, { status: 204 }) }),
    http.post('*/web/l/notify', () => new HttpResponse(null, { status: 500 })),
  )
  const { user } = openLab()
  await user.click(await screen.findByRole('button', { name: 'Войти по номеру' }))
  expect(await screen.findByRole('link', { name: 'Открыть Telegram' })).toHaveAttribute('href', BOT)
  expect(login.sent).toEqual([{ body: null, web: '1' }])
  login.state = 'done'
  backToTab()
  const fresh = within(await screen.findByRole('region', { name: /Новые наряды клиник/ }))
  expect(fresh.getAllByRole('listitem').map((r) => r.textContent)).toEqual([expect.stringContaining('Клиника-Б'), expect.stringContaining('Клиника-А')])
  await user.click(fresh.getAllByRole('link', { name: /№ 12/ })[0]!)
  expect(await screen.findByRole('link', { name: 'Клиника-Б' })).toHaveAttribute('href', '#/clinics/tish/6')
  expect(screen.getByRole('heading', { level: 1, name: 'Наряд № 12' })).toBeInTheDocument()

  await user.click(menuItem('Настройки'))
  const news = within(await screen.findByRole('region', { name: 'Уведомления в Telegram' }))
  await user.click(news.getByRole('button', { name: 'Выключить' }))
  expect(await news.findByText('Выключены')).toBeInTheDocument()
  // Не сохранилось — не делаем вид, что включили
  await user.click(news.getByRole('button', { name: 'Включить' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Не получилось')
  expect(news.getByText('Выключены')).toBeInTheDocument()

  await user.click(within(screen.getByRole('region', { name: 'Вход' })).getByRole('button', { name: 'Выйти' }))
  const sure = within(await screen.findByRole('alertdialog'))
  expect(sure.getByText('Выйти из кабинета на этом устройстве?')).toBeInTheDocument()
  await user.click(sure.getByRole('button', { name: 'Выйти' }))
  expect(await screen.findByRole('button', { name: 'Войти по номеру' })).toBeInTheDocument()
})

test('/l?new=1: регистрация — название уходит с началом входа, после подтверждения в Telegram открыт кабинет с первыми шагами', async () => {
  fakeLab({ own: { labName: 'Дент Лаб Ош' }, cabinet: { notified: false } })
  const login = telegram()
  const { user } = openLab('', '?new=1')
  // По ссылке «Регистрация лаборатории» форма открыта сразу; без названия дальше не пускаем
  expect(await screen.findByRole('heading', { name: 'Регистрация лаборатории' })).toBeInTheDocument()
  const go = screen.getByRole('button', { name: 'Продолжить — подтвердить номер' })
  const name = screen.getByLabelText('Название лаборатории')
  await user.click(go)
  expect(screen.getByRole('alert')).toHaveTextContent('Напишите название')
  expect(name).toHaveFocus()
  expect(login.sent).toEqual([])
  await user.type(name, '  Дент Лаб Ош ')
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  await user.click(go)
  expect(await screen.findByRole('link', { name: 'Открыть Telegram' })).toHaveAttribute('href', BOT)
  expect(login.sent).toEqual([{ body: { labName: 'Дент Лаб Ош' }, web: '1' }])
  login.state = 'done'
  backToTab()
  const start = within(await screen.findByRole('region', { name: 'С чего начать' }))
  expect(start.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['#/orders/new', '#/prices', '#/page', '#/team', '#/settings'])
  // Разделы — все сразу, название из регистрации — в меню
  for (const name of ['Сегодня', 'Заказы', 'Клиники', 'Техники', 'Деньги', 'Прайс', 'Моя страница', 'Настройки']) expect(menuItem(name)).toBeInTheDocument()
  expect(screen.getByText('Дент Лаб Ош')).toBeInTheDocument()
  // Вышли — встречаем входом, а не формой регистрации
  await user.click(menuItem('Настройки'))
  await user.click(await screen.findByRole('button', { name: 'Выйти' }))
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Выйти' }))
  expect(await screen.findByRole('button', { name: 'Войти по номеру' })).toBeInTheDocument()
  expect(screen.queryByLabelText('Название лаборатории')).not.toBeInTheDocument()
})

test('Меню на компьютере сворачивается до значков: кнопкой и клавишей «[», выбор запоминается', async () => {
  fakeLab({ own: { labName: 'Дент Лаб Ош' } })
  const { user, view } = openLab()
  await user.click(await screen.findByRole('button', { name: 'Свернуть меню' }))
  // Подписи не видно, но читалка и подсказка раздел называют
  expect(screen.getByRole('button', { name: 'Развернуть меню' })).toHaveAttribute('aria-expanded', 'false')
  expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  await user.hover(menuItem('Деньги'))
  expect(screen.getByRole('tooltip')).toHaveTextContent('Деньги')
  view.unmount()
  const again = openLab()
  const open = await screen.findByRole('button', { name: 'Развернуть меню' })
  await again.user.keyboard('[[')
  expect(open).toHaveAttribute('aria-expanded', 'true')
  expect(open).toHaveAccessibleName('Свернуть меню')
  // В поле «[» — просто символ
  await again.user.click(menuItem('Настройки'))
  await again.user.click(await screen.findByRole('button', { name: 'Изменить' }))
  await again.user.type(await screen.findByDisplayValue('Дент Лаб Ош'), '[[')
  expect(open).toHaveAttribute('aria-expanded', 'true')
})

test('Регистрация рядом со входом: ошибка сервера — под полем, «Назад» возвращает ко входу; по-кыргызски', async () => {
  telegram()
  server.use(http.post('*/web/l/login', () => HttpResponse.json({ status: 422, detail: 'Проверьте поля', errors: [{ field: 'labName', message: 'Название лаборатории — не длиннее 80 знаков' }] }, { status: 422 })))
  const { user } = openLab()
  // Обе кнопки на виду; вход — без названия
  expect(await screen.findByRole('button', { name: 'Войти по номеру' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Регистрация лаборатории' }))
  await user.type(screen.getByLabelText('Название лаборатории'), 'Лаб')
  await user.click(screen.getByRole('button', { name: 'Продолжить — подтвердить номер' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Название лаборатории — не длиннее 80 знаков')
  // Написанное не теряется, форма на месте
  expect(screen.getByLabelText('Название лаборатории')).toHaveValue('Лаб')
  await user.click(screen.getByRole('button', { name: 'Назад' }))
  expect(await screen.findByRole('button', { name: 'Войти по номеру' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Кыргызча' }))
  expect(await screen.findByRole('button', { name: 'Лабораторияны каттоо' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Номер менен кирүү' })).toBeInTheDocument()
})

test('На компьютере рядом с кнопкой — QR-код той же ссылки: Telegram бывает только в телефоне', async () => {
  telegram()
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === QR_SCREEN, addEventListener() {}, removeEventListener() {} }))
  const { user } = openLab()
  await user.click(await screen.findByRole('button', { name: 'Войти по номеру' }))
  expect(await screen.findByRole('img', { name: /Наведите на код камеру/ })).toHaveAttribute('data-link', BOT)
})

test('Не нажали кнопку в Telegram вовремя — говорим, что время вышло; нет связи — так и пишем', async () => {
  const login = telegram('waiting')
  const { user } = openLab()
  expect(await screen.findByRole('link', { name: 'Открыть Telegram' })).toBeInTheDocument()
  login.state = 'none'
  backToTab()
  expect(await screen.findByRole('alert')).toHaveTextContent('Время вышло — войдите ещё раз.')
  server.use(http.post('*/web/l/login', () => HttpResponse.error()))
  await user.click(screen.getByRole('button', { name: 'Войти по номеру' }))
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Нет связи с интернетом'))
})

test('Кабинет открыт, а связь пропала: прежние данные остаются и об этом сказано; связь вернулась — свежие', async () => {
  const lab = fakeLab({ own: { clients: [labClient()], orders: [labOrder()] } })
  openLab('#/orders')
  expect(await workRow(4)).toBeInTheDocument()
  server.use(...['my', 'own', 'team', 'tasks'].map((p) => http.get(`*/web/l/${p}`, () => HttpResponse.error(), { once: true })))
  backToTab()
  expect(await screen.findByText(/показываем последнее, что загрузили/)).toBeInTheDocument()
  expect(await workRow(4)).toBeInTheDocument()
  lab.own.orders = [labOrder({ number: 5 })]
  backToTab()
  expect(await workRow(5)).toBeInTheDocument()
  expect(screen.queryByText(/показываем последнее/)).toBeNull()
})

test('Вошли на другом устройстве или номер отвязали — кабинет закрывается, а не показывает чужое', async () => {
  fakeLab({ own: { clients: [labClient()], orders: [labOrder()] } })
  openLab('#/orders')
  expect(await workRow(4)).toBeInTheDocument()
  server.use(http.get('*/web/l/my', () => HttpResponse.json({ status: 404 }, { status: 404 })))
  backToTab()
  expect(await screen.findByRole('button', { name: 'Войти по номеру' })).toBeInTheDocument()
  expect(screen.queryByText('№ 4')).toBeNull()
})

test('Меню: просроченное — числом у «Заказов»; у техника — только его разделы, его имя и лаборатория', async () => {
  fakeLab({ own: { clients: [labClient()], orders: [labOrder({ dueOn: '2026-11-10' }), labOrder({ id: 10, number: 5, dueOn: '2026-11-09', status: 'DONE' })] } })
  const first = openLab()
  // Готовое просроченным не считается
  expect(await screen.findByText('Проба-Лаб')).toBeInTheDocument()
  expect(menuItem('Заказы')).toHaveTextContent('Заказы 1')
  expect(menuItem('Сегодня')).toHaveAttribute('aria-current', 'page')
  first.view.unmount()

  fakeLab({ cabinet: { team: false, technician: true }, own: { labName: undefined }, mine: { name: 'Азамат', labs: ['Дент-Арт Проба'], tasks: [labTask(), labTask({ id: 2, status: 'IN_WORK' })] } })
  openLab()
  expect(await screen.findByRole('heading', { level: 1, name: 'Мои задания' })).toBeInTheDocument()
  expect(labMenu().getAllByRole('link').map((a) => a.textContent)).toEqual(['Мои задания 1', 'Заработок ', 'Инструменты ', 'Сообщество ', 'Помощь ', 'Настройки '])
  expect(screen.getByText('Азамат')).toBeInTheDocument()
  expect(screen.getByText('Дент-Арт Проба')).toBeInTheDocument()
  // Нижнее меню телефона — тоже без «＋ Новый заказ»; Альтрон посередине и у техника
  expect(screen.queryByRole('link', { name: 'Новый заказ' })).toBeNull()
  const bottom = within(screen.getAllByRole('navigation', { name: 'Разделы' })[1]!)
  expect(bottom.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['#/mine', '#/earned', '#/community', '#/more'])
  expect(bottom.getByRole('button', { name: 'Альтрон' })).toBeInTheDocument()
})

test('«Ещё» на телефоне: чей кабинет, три числа и остальные разделы', async () => {
  fakeLab({ own: { labName: 'Дент-Арт «Проба»', clients: [labClient({ dueSom: 6000 })], orders: [labOrder(), labOrder({ id: 10, number: 5, status: 'DONE' })], money: { dueSom: 6000, monthSom: 0, workingSom: 6000 } } })
  openLab('#/more')
  expect(await screen.findByText('ДП')).toBeInTheDocument()
  const main = within(screen.getByRole('main'))
  expect(main.getByText('В работе').textContent).toBe('1В работе')
  expect(main.getByText('Вам должны')).toHaveTextContent(/6\s000 сом/)
  expect(main.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['#/bell', '#/orders/new', '#/settings', '#/clinics', '#/team', '#/money', '#/stock', '#/prices', '#/page', '#/tools', '#/help', '#/settings'])
  // «Выйти» и язык — в «Настройках», второй раз здесь не повторяются
  expect(main.queryByRole('button', { name: 'Выйти' })).toBeNull()
})

test('Настройки: название лаборатории меняется, помощь — в WhatsApp', async () => {
  const lab = fakeLab()
  server.use(
    http.get('*/web/links', () => HttpResponse.json({ supportWhatsapp: '996700000001' } satisfies Schemas['LinksControllerLinks'])),
    http.post('*/web/l/own/name', async ({ request }) => {
      lab.own.labName = (await request.json() as { name: string }).name
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const { user } = openLab('#/settings')
  const card = within(await screen.findByRole('region', { name: 'Лаборатория' }))
  await user.click(card.getByRole('button', { name: 'Изменить' }))
  await user.clear(card.getByLabelText('Название лаборатории'))
  expect(card.getByRole('button', { name: 'Сохранить' })).toBeDisabled()
  await user.type(card.getByLabelText('Название лаборатории'), ' Новая Проба ')
  await user.click(card.getByRole('button', { name: 'Сохранить' }))
  expect(await card.findByText('Новая Проба')).toBeInTheDocument()
  // И в меню — сразу новое
  await waitFor(() => expect(screen.getAllByText('Новая Проба')).toHaveLength(2))
  expect((await screen.findByRole('link', { name: 'Написать в WhatsApp' })).getAttribute('href')).toContain('996700000001')
})

test('Зашла команда Tish: кабинет как у техника, без полосы; «Вернуться» — в настройках, в «Платформу» без вопроса, сообщения не переключить', async () => {
  const go = vi.spyOn(nav, 'go').mockImplementation(() => {})
  const lab = fakeLab({ cabinet: { support: true } })
  const login = telegram('done')
  const { user } = openLab('#/settings')
  const back = await screen.findByRole('button', { name: 'Вернуться в «Платформу»' })
  // Сообщения идут в Telegram самой лаборатории: видно, включены ли, но переключает их только она
  expect(within(screen.getByRole('region', { name: 'Уведомления в Telegram' })).queryByRole('button')).toBeNull()
  expect(screen.queryByText(/команда Tish/)).toBeNull()
  await user.click(back)
  await waitFor(() => expect(go).toHaveBeenCalledWith('/#/platform/labs'))
  expect(login.state).toBe('none')
  expect(lab.sent).toEqual([])
  go.mockRestore()
})
