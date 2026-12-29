import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { somNumber } from '../../lib/time'
import { fakeLab, labClient, labOrder, labPrice, labStep, labTask, openLab, plain, warmLab, workRow } from '../../test/lab'
import { server } from '../../test/server'
import { waitForSlow } from '../../test/wait'

/** Несколько работ в одном заказе (V567 бэкенда): у каждой свои зубы, цвет и цена; час сдачи и комментарий технику. */
beforeAll(warmLab, 60_000)
beforeEach(() => localStorage.clear())
afterEach(() => window.history.replaceState(null, '', '/'))

const prices = [labPrice('Коронка', 6000, 5, undefined, { section: 'Несъёмные' }), labPrice('Винир', 8000, 7, undefined, { section: 'Несъёмные' }), labPrice('Бюгель', 15000, 9, undefined, { per: 'JAW', section: 'Съёмные' })]
const crowns = { work: 'Коронка', teeth: '36, 46', shade: 'A2', units: 2, unitSom: 6000 }
const veneer = { work: 'Винир', teeth: '11', shade: 'A1', units: 1, unitSom: 8000 }
const order = (over: Partial<Schemas['LabClientViewsOrder']> = {}) => labOrder({ works: [crowns, veneer], priceSom: 20000, dueAt: '15:00:00', note: 'Край прозрачнее', ...over })
type Draft = Schemas['LabClientViewsOrderDraft']

test('Новый заказ с двумя работами: прайс по разделам, итог складывается, час и комментарий уходят вместе с работами', async () => {
  const lab = fakeLab({ own: { clients: [labClient()], prices } })
  let sent: Draft | undefined
  server.use(http.post('*/web/l/own/orders', async ({ request }) => {
    sent = await request.json() as Draft
    lab.own = { ...lab.own, orders: [order()] }
    return HttpResponse.json(order())
  }))
  const { user } = openLab('#/orders/new')
  // Прайс — по разделам: чужие работы перед глазами не лежат
  const sections = within(await screen.findByRole('group', { name: 'Разделы прайса' }))
  expect(screen.queryByRole('button', { name: 'Бюгель' })).toBeNull()
  await user.click(sections.getByRole('button', { name: 'Съёмные' }))
  expect(screen.getByRole('button', { name: 'Бюгель' })).toBeInTheDocument()
  await user.click(sections.getByRole('button', { name: 'Несъёмные' }))
  // Ещё не сказали, что за работа, — вторую не добавить, и видно почему
  await user.click(screen.getByRole('button', { name: 'Ещё работа' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Выберите или напишите работу')
  await user.click(screen.getByRole('button', { name: 'Коронка' }))
  await user.type(screen.getByLabelText('Зубы'), '36, 46')
  expect(screen.getByLabelText('Цена за зуб, сом')).toHaveValue(somNumber(6000))
  expect(screen.getByText(/^= 12\s000 сом$/)).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Ещё работа' }))
  // Первая свернулась в строку: что, где и сколько
  expect(plain(screen.getByRole('button', { name: 'Изменить: Коронка' }).textContent!)).toBe('1Коронка36, 462 × 6 000 = 12 000 сом')
  expect(screen.getByRole('region', { name: 'Работа 2' })).toBeInTheDocument()
  await user.type(screen.getByLabelText('Что сделать'), 'вин')
  await user.click(screen.getByRole('button', { name: 'Винир' }))
  await user.type(screen.getByLabelText('Зубы'), '11')
  expect(screen.getByText('Итого').parentElement).toHaveTextContent(/20\s000 сом/)
  // Срок — самый долгий из обычных для этих работ
  expect(screen.getByLabelText('Срок')).toHaveTextContent(/18 ноя/)
  await user.type(screen.getByLabelText('К какому часу'), '15:00')
  await user.type(screen.getByLabelText(/Комментарий технику/), 'Край прозрачнее')
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(sent).toEqual({ clientId: 3, dueOn: '2026-11-18', dueAt: '15:00', note: 'Край прозрачнее',
    works: [{ work: 'Коронка', teeth: '36, 46', units: 2, unitSom: 6000 }, { work: 'Винир', teeth: '11', units: 1, unitSom: 8000 }] }))

  // Карточка: работы с расчётом, комментарий, час; клинике — то же, но без комментария и пока без денег
  const works = within(await screen.findByRole('region', { name: 'Работы: 2' }))
  expect(works.getAllByRole('listitem').map((li) => plain(li.textContent!))).toEqual(['КоронкаЗубы: 36, 46Цвет: A22 × 6 000 = 12 000 сом', 'ВинирЗубы: 11Цвет: A18 000 сом'])
  expect(works.getByText('Край прозрачнее')).toBeInTheDocument()
  expect(works.getByText('10 февраля, 15:00')).toBeInTheDocument()
  const message = screen.getByRole('region', { name: 'Сообщение клинике' }).textContent!
  expect(message).toContain('— Коронка, 36, 46, A2\n— Винир, 11, A1\nСрок — 10 февраля, к 15:00.')
  expect(message).not.toMatch(/сом|прозрачнее/)
})

test('Правка: работы — строками; убрали одну — спросили; ошибка сервера открывает ту работу, где она', async () => {
  const lab = fakeLab({ own: { clients: [labClient()], prices, orders: [order()] } })
  const sent: Draft[] = []
  server.use(http.patch('*/web/l/own/orders/9', async ({ request }) => {
    sent.push(await request.json() as Draft)
    if (sent.length === 1) return HttpResponse.json({ status: 422, errors: [{ field: 'works[1].shade', message: 'Цвет — до 20 знаков' }] }, { status: 422 })
    lab.own = { ...lab.own, orders: [order({ works: [veneer], priceSom: 8000 })] }
    return HttpResponse.json(lab.own.orders[0])
  }))
  const { user } = openLab('#/orders/own/9/edit')
  // Открытой нет: видно все работы и итог, правят ту, что нажали
  expect(await screen.findByRole('button', { name: 'Изменить: Коронка' })).toBeInTheDocument()
  expect(screen.queryByLabelText('Зубы')).toBeNull()
  expect(screen.getByLabelText('К какому часу')).toHaveValue('15:00')
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Цвет — до 20 знаков')
  expect(within(screen.getByRole('region', { name: 'Работа 2' })).getByLabelText(/^Цвет/)).toHaveValue('A1')

  await user.click(screen.getByRole('button', { name: 'Изменить: Коронка' }))
  await user.click(screen.getByRole('button', { name: 'Убрать работу' }))
  const asked = within(await screen.findByRole('alertdialog'))
  expect(asked.getByText(/Убрать «Коронка» из заказа\?/)).toBeInTheDocument()
  await user.click(asked.getByRole('button', { name: 'Убрать' }))
  // Осталась одна — открыта; она была второй, и этапы пойдут за ней
  expect(await screen.findByRole('region', { name: 'Работа' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Убрать работу' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(sent).toHaveLength(2))
  expect(sent[1]).toEqual({ mark: 'К-12', dueOn: '2099-02-10', dueAt: '15:00', note: 'Край прозрачнее', works: [{ line: 1, ...veneer }] })
})

test('Список: первая работа и «+1», час рядом со сроком; ищется и вторая работа', async () => {
  fakeLab({ own: { clients: [labClient()], orders: [order({ dueOn: '2026-11-12' }), order({ id: 10, number: 5, dueOn: '2026-11-12', dueAt: '11:00:00', works: [veneer] })] } })
  const { user } = openLab('#/orders')
  const row = await workRow(4)
  expect(row).toHaveTextContent('Коронка, 36, 46, A2 +1 (К-12)')
  expect(row).toHaveTextContent('Завтра, 15:00')
  // Кому раньше сдавать — тот выше
  const tomorrow = within(screen.getByRole('region', { name: 'Завтра' }))
  expect(tomorrow.getAllByRole('listitem').map((li) => /№ \d/.exec(li.textContent!)![0])).toEqual(['№ 5', '№ 4'])
  await user.type(screen.getByRole('searchbox'), 'винир 36')
  await waitFor(() => expect(screen.queryByText('№ 5')).toBeNull())
  expect(screen.getByText('№ 4')).toBeInTheDocument()
})

test('Технику — все работы, час и комментарий, без цен', async () => {
  const task = labTask({ id: 31, labId: undefined, clinicName: 'Улыбка', number: 4, work: 'Коронка, 36, 46, A2; Винир, 11, A1', operation: undefined, dueOn: '2026-11-11', dueAt: '15:00:00' })
  fakeLab({ cabinet: { technician: true, team: false }, own: { labName: undefined }, mine: { name: 'Азамат', tasks: [task] } })
  server.use(http.get('*/web/l/tasks/31', () => HttpResponse.json({
    task, stages: [], own: { work: 'Коронка', teeth: '36, 46', shade: 'A2', dueOn: '2026-11-11', dueAt: '15:00:00', note: 'Край прозрачнее', rework: false,
      works: [{ work: 'Коронка', teeth: '36, 46', shade: 'A2', units: 2 }, { work: 'Капа', units: 2 }] },
  } satisfies Schemas['LabTeamViewsMyTask'])))
  const { user } = openLab('#/mine')
  await user.click(await screen.findByRole('link', { name: /Коронка, 36, 46, A2; Винир, 11, A1.*Сегодня, 15:00/ }))
  const works = within(await screen.findByRole('region', { name: 'Работы: 2' }))
  expect(works.getByText('Край прозрачнее')).toBeInTheDocument()
  expect(works.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['КоронкаЗубы: 36, 46Цвет: A2', 'КапаКоличество: 2'])
  expect(works.queryByRole('listitem', { current: true })).toBeNull()
})

test('Этап — одна из работ заказа: техник видит, какая его, и на дуге только её зубы', async () => {
  const task = labStep(0, 'Восковка', { id: 32, line: 1, clinicName: 'Улыбка', number: 4, work: 'Винир, 11, A1' })
  fakeLab({ cabinet: { technician: true, team: false }, own: { labName: undefined }, mine: { name: 'Азамат', tasks: [task] } })
  server.use(http.get('*/web/l/tasks/32', () => HttpResponse.json({
    task, stages: [], own: { work: 'Коронка', teeth: '36, 46', rework: false, works: [{ work: 'Коронка', teeth: '36, 46', units: 2 }, { work: 'Винир', teeth: '11', shade: 'A1', units: 1 }] },
  } satisfies Schemas['LabTeamViewsMyTask'])))
  openLab('#/mine/32')
  expect(await screen.findByRole('heading', { name: 'Восковка' })).toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: 'Ваша работа' })).getByText('Винир, 11, A1')).toBeInTheDocument()
  const works = within(screen.getByRole('region', { name: 'Работы: 2' }))
  expect(works.getByRole('listitem', { current: true })).toHaveTextContent('ВинирЗубы: 11Цвет: A1')
  expect(works.getByRole('img', { name: /11/ })).not.toHaveAccessibleName(/36/)
})

test('Работа ортодонта: вместо шкалы VITA — цвет пластмассы; у ретейнера цвета нет', async () => {
  fakeLab({ own: { clients: [labClient()], prices: [labPrice('Пластинка съёмная', 4500, 7, undefined, { per: 'JAW' }), labPrice('Ретейнер проволочный', 2500, 3, undefined, { per: 'JAW' }), labPrice('Коронка', 6000)] } })
  const { user } = openLab('#/orders/new')
  await user.click(await screen.findByRole('button', { name: 'Пластинка съёмная' }))
  expect(screen.queryByRole('group', { name: 'Шкала VITA' })).toBeNull()
  await user.click(within(screen.getByRole('group', { name: 'Цвета пластмассы' })).getByRole('button', { name: 'розовый' }))
  expect(screen.getByLabelText('Цвет пластмассы')).toHaveValue('розовый')
  await user.clear(screen.getByLabelText('Цвет пластмассы'))
  await user.clear(screen.getByLabelText('Что сделать'))
  await user.click(screen.getByRole('button', { name: 'Ретейнер проволочный' }))
  expect(screen.queryByLabelText(/^Цвет/)).toBeNull()
  await user.clear(screen.getByLabelText('Что сделать'))
  await user.click(screen.getByRole('button', { name: 'Коронка' }))
  expect(screen.getByRole('group', { name: 'Шкала VITA' })).toBeInTheDocument()
})
