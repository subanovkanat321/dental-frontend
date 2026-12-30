import { cleanup, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import { fakeLab, labClient, labOrder, openLab, tishClinic, tishOrder, warmLab } from '../../test/lab'
import { server } from '../../test/server'
import { addDays, todayIn } from '../../lib/time'
import { missing, missingMessage } from './labMissing'
import type { Rework } from './labReworkTexts'

/** Переделки с причиной и «чего не хватает» (V600 бэкенда). «Сейчас» — 11 ноября 2026, полдень. */
beforeAll(warmLab, 60_000)
beforeEach(() => localStorage.clear())
afterEach(() => window.history.replaceState(null, '', '/'))

const plain = (e: Element) => e.textContent!.replace(/\s/g, ' ')
const shipped = labOrder({ status: 'SHIPPED', told: 'SHIPPED', toldAt: '2026-11-10T06:00:00Z' })
const back = (over: Partial<Rework> = {}): Rework => ({ returnedAt: '2026-11-11T06:00:00Z', ...over })
const card = () => screen.findByRole('region', { name: /^Переделк/ })

test('Вернули: причина, чья ошибка, материалы и доплата клиники — в заказе всё видно', async () => {
  const lab = fakeLab({ own: { clients: [labClient()], orders: [shipped] } })
  let sent: unknown
  server.use(http.post('*/web/l/own/orders/9/rework', async ({ request }) => {
    sent = await request.json()
    lab.own.orders = [labOrder({ status: 'IN_WORK', rework: true, priceSom: 7500 })]
    lab.reworks = { reworked: true, list: [back({ reason: 'IMPRESSION', fault: 'CLINIC', materialSom: 900, techsSom: 0, chargedSom: 1500 })] }
    return HttpResponse.json(lab.own.orders[0])
  }))
  const { user } = openLab('#/orders/own/9')
  await user.click(await screen.findByRole('button', { name: 'Вернули на переделку' }))
  // Пока не сказали, в чём дело, про деньги не спрашиваем
  expect(screen.queryByLabelText('Материалы заново, сом')).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Оттиск или скан' }))
  await user.type(screen.getByLabelText('Материалы заново, сом'), '900')
  await user.click(screen.getByRole('button', { name: 'Наша' }))
  expect(screen.queryByLabelText(/^Взять с клиники/)).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Клиники' }))
  await user.type(screen.getByLabelText(/^Взять с клиники/), '1500')
  await user.click(screen.getByRole('button', { name: 'В переделку' }))
  const shown = await card()
  expect(sent).toEqual({ dueOn: addDays(todayIn(), 1), reason: 'IMPRESSION', fault: 'CLINIC', materialSom: 900, chargedSom: 1500 })
  expect(plain(shown)).toContain('Оттиск или скан · ошибка клиники')
  expect(plain(shown)).toContain('материалы 900 сом · клиника платит 1 500 сом')
})

test('Вернули без причины — её называют позже в самом заказе; у сотрудника без денег сумм нет', async () => {
  const lab = fakeLab({ own: { clients: [labClient()], orders: [labOrder({ status: 'IN_WORK', rework: true })] } })
  lab.cabinet = { ...lab.cabinet, role: 'ADMIN', money: false }
  lab.reworks = { reworked: true, list: [back()] }
  let sent: unknown
  server.use(http.put('*/web/l/own/orders/9/reworks', async ({ request }) => {
    sent = await request.json()
    return HttpResponse.json({ reworked: true, list: [back({ reason: 'SHADE', fault: 'LAB' })] })
  }))
  const { user } = openLab('#/orders/own/9')
  const shown = within(await card())
  expect(shown.getByText('Причину не назвали')).toBeVisible()
  await user.click(shown.getByRole('button', { name: 'Назвать причину' }))
  await user.click(shown.getByRole('button', { name: 'Цвет' }))
  await user.click(shown.getByRole('button', { name: 'Наша' }))
  expect(shown.queryByLabelText('Материалы заново, сом')).toBeNull()
  await user.click(shown.getByRole('button', { name: 'Сохранить' }))
  expect(await shown.findByText('Цвет')).toBeVisible()
  expect(shown.getByRole('button', { name: 'Изменить' })).toBeVisible()
  expect(sent).toEqual({ reason: 'SHADE', fault: 'LAB' })
})

test('Чего не хватает: вопрос клинике встаёт в переписку, отправляет сам человек; всё указано — карточки нет', async () => {
  fakeLab({ own: { clients: [labClient()], orders: [labOrder({ works: [{ work: 'Коронка', units: 1 }], teeth: undefined, shade: undefined })] } })
  const { user } = openLab('#/orders/own/9')
  const shown = await screen.findByRole('region', { name: /^Чего не хватает/ })
  expect(within(shown).getAllByRole('listitem').map((i) => i.textContent)).toEqual(['зубы', 'цвет'])
  await user.click(within(shown).getByRole('button', { name: 'Спросить у клиники' }))
  const box = await screen.findByRole('textbox', { name: 'Сообщение' })
  await waitFor(() => expect(box).toHaveValue('Здравствуйте! По заказу № 4 уточните, пожалуйста: какие зубы; цвет.'))
  expect(box).toHaveFocus()
  cleanup()

  fakeLab({ cabinet: { clinics: [tishClinic(5, 'Клиника-А', [{ number: 12 }])] } })
  server.use(http.get('*/web/l/my/5/12', () => HttpResponse.json(tishOrder({ dueOn: '2099-02-10', shade: 'A2', works: [{ work: 'Коронка', teeth: '36', shade: 'A2' }] }))))
  openLab('#/orders/tish/5/12')
  expect(await screen.findByRole('heading', { name: /12/ })).toBeVisible()
  expect(screen.queryByRole('region', { name: /^Чего не хватает/ })).toBeNull()
})

test('Что считаем нехваткой', () => {
  const gaps = (work: string, over: object = {}, due: string | null = '2026-11-20', note?: string) => missing([{ work, ...over }], due, note).map((m) => m.gap)
  expect(gaps('Коронка циркониевая')).toEqual(['teeth', 'shade'])
  expect(gaps('Коронка литая', { teeth: '36' })).toEqual([])
  expect(gaps('Культевая вкладка', { teeth: '36' })).toEqual([])
  expect(gaps('Коронка на импланте', { teeth: '36', shade: 'A2' })).toEqual(['implant'])
  expect(gaps('Коронка на импланте', { teeth: '36', shade: 'A2' }, '2026-11-20', 'Osstem 4,0')).toEqual([])
  expect(gaps('Хирургический шаблон, имплант Osstem')).toEqual([])
  // Протезу и капе зубы не нужны, срок нужен всем
  expect(gaps('Капа ночная', {}, null)).toEqual(['due'])
  expect(gaps('Съёмный протез', { shade: 'A3' })).toEqual([])
  const two = missing([{ work: 'Коронка', teeth: '36' }, { work: 'Мост', teeth: '14-16', shade: 'A2' }], null)
  expect(missingMessage('ru', 7, two, true)).toBe('Здравствуйте! По заказу № 7 уточните, пожалуйста: цвет (Коронка); к какому сроку нужна работа.')
})

test('Отчёт «Почему переделывают»: причины, чья ошибка и во что обошлось', async () => {
  fakeLab({ own: { clients: [labClient()], orders: [] } })
  const total = { works: 4, doneSom: 20_000, gotSom: 5000, techsSom: 0, spentSom: 0 }
  const order = { id: 9, number: 4, on: '2026-11-03', clinic: 'Улыбка', costSom: 900, chargedSom: 1500 }
  server.use(http.get('*/web/l/report', () => HttpResponse.json({ from: '2026-11', to: '2026-11', total, before: total, works: [], clinics: [], techs: [],
    reworks: { count: 3, before: 5, lab: 1, clinic: 1, costSom: 2100, chargedSom: 1500, reasons: [
      { reason: 'IMPRESSION', orders: [{ ...order, fault: 'CLINIC' }, { ...order, id: undefined, labId: 5, number: 12, fault: 'LAB', costSom: 1200, chargedSom: 0 }] },
      { orders: [{ ...order, id: 10, number: 5, costSom: 0, chargedSom: 0 }] }] } })))
  const { user } = openLab('#/reports')
  const shown = await screen.findByRole('region', { name: /^Почему переделывают/ })
  expect(plain(shown)).toContain('Вернулибыло 5' + '3')
  expect(plain(shown)).toContain('Наша ошибка / клиники1 / 1')
  expect(plain(shown)).toContain('Обошлось2 100 сом')
  await user.click(within(shown).getByText('Оттиск или скан', { selector: 'summary > span' }))
  expect(within(shown).getByRole('link', { name: '№ 4' })).toHaveAttribute('href', '#/orders/own/9')
  expect(within(shown).getByRole('link', { name: '№ 12' })).toHaveAttribute('href', '#/orders/tish/5/12')
  await user.click(within(shown).getByText('Причину не назвали', { selector: 'summary > span' }))
  expect(within(shown).getByText(/откройте заказ/)).toBeVisible()
})
