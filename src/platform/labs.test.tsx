import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { nav } from '../lib/outLinks'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow, warmSections } from '../test/wait'
import { labLine, type Lab } from './labs'

// «Платформа → Лаборатории»: список, вход в кабинет, карточка и создание. Лаборатории и номера вымышленные.

const owner = { ...me, owner: true, platform: true }
const manager = { ...me, owner: false, platform: true, admin: false }
const lab = (phone: string, name: string | undefined, over: Partial<Lab> = {}): Lab => ({
  phone, name, test: false, shown: true, visited: true, seenAt: '2026-11-11T04:00:00Z', notified: true, clinics: 0, clients: 0, orders: 0, techs: [], ...over,
})
const page = (over: Partial<NonNullable<Lab['page']>> = {}) => ({ code: 'dent-art', published: true, blocked: false, works: 3, photos: 1, ...over })

const DENT = lab('996700000901', 'Дент-Арт Проба', {
  city: 'Бишкек', clinics: 2, clients: 1, orders: 14, page: page(),
  techs: [{ id: 7, name: 'Азамат Пробный', enters: true, seenAt: '2026-11-10T04:00:00Z' }, { id: 8, name: 'Нурбек Пробный', enters: false }],
})
const TEST = lab('996100000001', 'Проба', { test: true, seenAt: undefined, notified: false })
const INVITED = lab('996700000903', 'Новая Проба', { visited: false, seenAt: undefined, notified: false, clinics: 1 })

/** Сервер платформы: список лабораторий живёт здесь, всё отправленное — в sent. */
function backend(labs: Lab[], who: object = owner) {
  const sent: { what: string; body: unknown }[] = []
  const take = async (what: string, request: Request) => {
    const body = await request.json()
    sent.push({ what, body })
    return body
  }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/platform/labs', () => HttpResponse.json(labs)),
    http.post('*/api/platform/labs/enter', async ({ request }) => {
      await take('enter', request)
      return new HttpResponse(null, { status: 204 })
    }),
    http.post('*/api/platform/labs', async ({ request }) => {
      const r = await take('create', request) as Schemas['LabPlatformViewsNewLab']
      const made = lab(r.phone ? '996700000905' : '996100000002', r.name, { test: !r.phone, visited: true, seenAt: undefined, notified: false })
      labs = [made, ...labs]
      return HttpResponse.json(made)
    }),
    http.delete('*/api/platform/labs', async ({ request }) => {
      const { phone } = await take('delete', request) as Schemas['LabPlatformViewsPhone']
      labs = labs.filter((l) => l.phone !== phone)
      return new HttpResponse(null, { status: 204 })
    }),
    http.put('*/api/platform/labs/shown', async ({ request }) => {
      const { phone, shown } = await take('shown', request) as Schemas['LabPlatformViewsShown']
      labs = labs.map((l) => l.phone === phone ? { ...l, shown } : l)
      return HttpResponse.json(labs)
    }),
    http.put('*/api/platform/labs/:code/blocked', async ({ params, request }) => {
      const { blocked } = await take(`blocked ${String(params.code)}`, request) as Schemas['LabPlatformViewsBlocked']
      labs = labs.map((l) => l.page?.code === params.code ? { ...l, page: { ...l.page!, blocked } } : l)
      return HttpResponse.json(labs)
    }),
  )
  return sent
}

const card = async () => within(await screen.findByRole('complementary', { name: 'Лаборатория на платформе' }))
const row = async (name: string) => within((await screen.findByRole('button', { name })).closest('li')!)

beforeAll(warmSections, 60_000)
beforeEach(() => {
  window.location.hash = '/platform/labs'
  localStorage.clear()
})
afterEach(() => {
  window.location.hash = ''
  vi.restoreAllMocks()
})

test('серая строка: сначала когда заходила и сколько работы, город в конце — без нулей', () => {
  expect(labLine(DENT)).toBe('заходила сегодня · 14 заказов за 30 дней · 2 техника · 2 клиники Tish · 1 своя клиника · Бишкек')
  expect(labLine(INVITED)).toBe('сама ещё не заходила · 1 клиника Tish')
  // Для проверки заходим только мы сами — «ещё не заходила» здесь лишнее
  expect(labLine(TEST)).toBe('')
})

test('владелец: «Войти» прямо в строке; кого только добавили клиники — отдельно, свёрнуто', async () => {
  const user = userEvent.setup()
  const go = vi.spyOn(nav, 'go').mockImplementation(() => {})
  const sent = backend([DENT, TEST, INVITED])
  renderApp()
  // Число — только те, кто заходил сам, и лаборатория для проверки
  expect(await screen.findByRole('heading', { name: /^Лаборатории\s?· 2$/ })).toBeInTheDocument()
  expect((await row('Проба')).getByText('для проверки')).toBeInTheDocument()
  expect(screen.getByText('Добавили клиники, сами ещё не заходили (1)').closest('details')).not.toHaveAttribute('open')
  await user.click((await row('Дент-Арт Проба')).getByRole('button', { name: 'Войти: Дент-Арт Проба' }))
  await waitForSlow(() => expect(go).toHaveBeenCalledWith('/l'))
  expect(sent).toEqual([{ what: 'enter', body: { phone: '996700000901' } }])
  // Нажатие на «Войти» карточку не открывает
  expect(screen.queryByRole('complementary', { name: 'Лаборатория на платформе' })).toBeNull()
})

test('поиск по названию находит и тех, кто ещё не заходил', async () => {
  const user = userEvent.setup()
  backend([DENT, INVITED])
  renderApp()
  await user.type(await screen.findByRole('searchbox', { name: 'Найти лабораторию' }), 'новая')
  expect(screen.queryByRole('button', { name: 'Дент-Арт Проба' })).toBeNull()
  expect(screen.getByText('Добавили клиники, сами ещё не заходили (1)').closest('details')).toHaveAttribute('open')
  await user.click(screen.getByRole('button', { name: 'Новая Проба' }))
  expect((await card()).getByRole('button', { name: 'Пригласить в WhatsApp' })).toBeInTheDocument()
})

test('карточка: войти как техник — только с номером; номер лаборатории в адрес не попадает', async () => {
  const user = userEvent.setup()
  const go = vi.spyOn(nav, 'go').mockImplementation(() => {})
  const sent = backend([DENT])
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Дент-Арт Проба' }))
  const panel = await card()
  expect(window.location.hash).toBe('#/platform/labs')
  expect(panel.queryByRole('button', { name: 'Войти как техник: Нурбек Пробный' })).toBeNull()
  expect(panel.getByText('номер не указан — сам он не входит')).toBeInTheDocument()
  // Настоящую лабораторию отсюда не удалить
  expect(panel.queryByRole('button', { name: 'Удалить' })).toBeNull()
  await user.click(panel.getByRole('button', { name: 'Войти как техник: Азамат Пробный' }))
  await waitForSlow(() => expect(go).toHaveBeenCalledWith('/l'))
  expect(sent).toEqual([{ what: 'enter', body: { phone: '996700000901', techId: 7 } }])
})

test('страница лаборатории: скрыть — с вопросом, вернуть — сразу', async () => {
  const user = userEvent.setup()
  const sent = backend([DENT])
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Дент-Арт Проба' }))
  const panel = await card()
  expect(panel.getByRole('link', { name: /\/lab\/dent-art$/ })).toHaveAttribute('href', '/lab/dent-art')
  await user.click(panel.getByRole('button', { name: 'Скрыть от посетителей' }))
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Скрыть' }))
  expect(await panel.findByText(/Скрыта нами/)).toBeInTheDocument()
  // Скрытая не открывается — и ссылки на неё нет
  expect(panel.queryByRole('link', { name: /\/lab\/dent-art$/ })).toBeNull()
  expect((await row('Дент-Арт Проба')).getByText('страница скрыта')).toBeInTheDocument()
  await user.click(panel.getByRole('button', { name: 'Показать снова' }))
  expect(await panel.findByText('Открыта')).toBeInTheDocument()
  expect(sent.map((s) => [s.what, s.body])).toEqual([['blocked dent-art', { blocked: true }], ['blocked dent-art', { blocked: false }]])
})

test('лаборатория для проверки: создать с примером, открылась карточка, удалить', async () => {
  const user = userEvent.setup()
  const sent = backend([])
  renderApp()
  expect(await screen.findByText('Лабораторий пока нет')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: '＋ Создать лабораторию' }))
  const form = within(await screen.findByRole('form', { name: 'Создать лабораторию' }))
  // Номер у проверочной не спрашиваем
  expect(form.queryByRole('textbox', { name: 'Номер руководителя' })).toBeNull()
  await user.type(form.getByRole('textbox', { name: 'Название' }), 'Моя Проба')
  await user.click(form.getByRole('button', { name: 'Создать' }))
  const panel = await card()
  expect(panel.getByRole('heading', { name: 'Моя Проба' })).toBeInTheDocument()
  expect(panel.getByText(/номер вымышленный/)).toBeInTheDocument()
  // Звонить по вымышленному номеру некому
  expect(panel.queryByRole('link', { name: 'Позвонить' })).toBeNull()
  await user.click(panel.getByRole('button', { name: 'Удалить' }))
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Удалить' }))
  await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Лаборатория на платформе' })).toBeNull())
  expect(await screen.findByText('Лабораторий пока нет')).toBeInTheDocument()
  expect(sent).toEqual([{ what: 'create', body: { name: 'Моя Проба', sample: true } }, { what: 'delete', body: { phone: '996100000002' } }])
})

test('«Показывать клиникам»: скрыть и вернуть; страница ещё закрыта — сказано, когда появится', async () => {
  const user = userEvent.setup()
  const sent = backend([DENT, { ...TEST, shown: false }])
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Дент-Арт Проба' }))
  const box = (await card()).getByRole('checkbox', { name: 'Показывать клиникам' })
  expect(box).toBeChecked()
  await user.click(box)
  expect(await (await card()).findByText(/Кто уже добавил — работает с ней как раньше/)).toBeInTheDocument()
  expect((await row('Дент-Арт Проба')).getByText('скрыта от клиник')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Проба' }))
  await user.click((await card()).getByRole('checkbox', { name: 'Показывать клиникам' }))
  expect(await (await card()).findByText(/когда её страница будет открыта/)).toBeInTheDocument()
  expect(sent.map((s) => s.body)).toEqual([{ phone: '996700000901', shown: false }, { phone: '996100000001', shown: true }])
})

test('настоящая — по номеру руководителя; такая уже есть — сообщение под полем', async () => {
  const user = userEvent.setup()
  backend([DENT])
  server.use(http.post('*/api/platform/labs', () => HttpResponse.json(
    { status: 422, title: 'Проверьте данные', errors: [{ field: 'phone', message: 'Лаборатория с этим номером уже зарегистрирована — найдите её в списке' }] },
    { status: 422, headers: { 'Content-Type': 'application/problem+json' } })))
  renderApp()
  await user.click(await screen.findByRole('button', { name: '＋ Создать лабораторию' }))
  const form = within(await screen.findByRole('form', { name: 'Создать лабораторию' }))
  await user.click(form.getByRole('button', { name: 'Настоящая' }))
  await user.type(form.getByRole('textbox', { name: 'Название' }), 'Дент-Арт')
  expect(form.getByRole('button', { name: 'Создать' })).toBeDisabled()
  await user.type(form.getByRole('textbox', { name: 'Номер руководителя' }), '0700000901')
  await user.click(form.getByRole('button', { name: 'Создать' }))
  expect(await form.findByText(/уже зарегистрирована/)).toBeInTheDocument()
})

test('менеджер Tish видит список, но не входит и не создаёт', async () => {
  const user = userEvent.setup()
  backend([DENT], manager)
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Дент-Арт Проба' }))
  const panel = await card()
  expect(panel.getByRole('link', { name: 'Позвонить' })).toHaveAttribute('href', 'tel:+996700000901')
  expect(screen.queryByRole('button', { name: /^Войти/ })).toBeNull()
  expect(screen.queryByRole('button', { name: '＋ Создать лабораторию' })).toBeNull()
})
