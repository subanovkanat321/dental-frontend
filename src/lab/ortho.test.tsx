import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import type { LabPrice } from '../lib/labSite'
import { me } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { toothWork, visitWorks } from './fromVisit'
import { LabOrderDialog } from './LabOrderDialog'
import { LabRow } from './LabRow'
import { pricesFor, totalOf } from './labPriceList'
import { applianceOf, APPLIANCES, orthoJaws, toggleDetail, withAppliance } from './ortho'
import { labKindOf, orderText, workDetail, workName } from './text'
import { newWork, quantityOf } from './workDraft'

/** Работы ортодонта в наряде (V571 бэкенда) и час сдачи (V570). Люди и лаборатории вымышлены. */
type Order = Schemas['LabOrderView']

const price = (name: string, priceSom?: number, per: LabPrice['per'] = 'JAW', section?: string): LabPrice => ({ name, priceSom, per, section, days: 4 })
const prices = [price('Пластинка с винтом', 4500), price('Коронка циркониевая', 9000, 'UNIT', 'Керамика'), price('Дистализатор', 8000, 'WORK', 'Ортодонтия'), price('Капа ночная', 2500, 'WORK'), price('Модель', 500)]
const order: Order = {
  id: 60, patientId: 10, patientName: 'Бакыт Тестов', doctorId: 1, doctorName: 'Айгерим Садыкова', labId: 5, labName: 'Дент-Арт Проба', kind: 'ORTHO', kindNote: 'Пластинка съёмная, верх, винт',
  work: 'Пластинка съёмная', shade: 'розовый', sentOn: '2026-11-02', dueOn: '2026-11-18', dueAt: '15:00:00', status: 'SENT', reworkCount: 0, overdue: false, paid: false, canMoney: true, canDelete: true,
  createdAt: '2026-11-02T05:00:00Z', number: 12, patientCode: 'П-0012', quantity: 1, linkUrl: 'https://tish.kg/l#secret',
  works: [{ kind: 'ORTHO', kindNote: 'Пластинка съёмная, верх, винт', shade: 'розовый', quantity: 1, work: 'Пластинка съёмная' }],
}

test('Подпись аппарата: детали по порядку кнопок, своё — в конце; сменили аппарат — остаётся только челюсть', () => {
  const plate = ['винт', 'низ', 'верх'].reduce(toggleDetail, 'Пластинка съёмная, с бабочкой')
  expect(plate).toBe('Пластинка съёмная, верх, низ, винт, с бабочкой')
  expect(toggleDetail(plate, 'винт')).toBe('Пластинка съёмная, верх, низ, с бабочкой')
  expect(orthoJaws(plate)).toEqual(['верх', 'низ'])
  expect(withAppliance(plate, 'Капа-ретейнер')).toBe('Капа-ретейнер, верх, низ')
  // Все кнопки сразу помещаются в поле: сервер принимает 80 символов
  for (const a of APPLIANCES) expect(['верх', 'низ', ...a.details].reduce(toggleDetail, a.name).length).toBeLessThanOrEqual(80)
})

test('Аппарат узнаём по названию; капа и модель сами по себе — не ортодонтия, а пластиночный протез — протез', () => {
  expect(['Пластинка с винтом', 'Аппарат Hyrax', 'Капа-ретейнер', 'Капа ретенционная', 'Несъёмный ретейнер', 'Элайнерлер (комплект)', 'Винттүү кеңейткич'].map((t) => applianceOf(t)?.name))
    .toEqual(['Пластинка съёмная', 'Расширитель с винтом', 'Капа-ретейнер', 'Капа-ретейнер', 'Ретейнер проволочный', 'Элайнеры (комплект)', 'Расширитель с винтом'])
  expect(['Ретейнер', 'Элайнеры', 'Капа ночная', 'Пластиночный протез', 'Модель', 'Коронка'].map(labKindOf)).toEqual(['ORTHO', 'ORTHO', 'SPLINT', 'DENTURE', null, 'CROWN'])
})

test('Прайс для ортодонта — по названию и по разделу «Ортодонтия»; цена «за челюсть» — на обе челюсти дважды', () => {
  expect(pricesFor('ORTHO', prices).map((p) => p.name)).toEqual(['Пластинка с винтом', 'Дистализатор'])
  expect(pricesFor('OTHER', prices).map((p) => p.name)).toEqual(['Модель'])
  const both = newWork({ kind: 'ORTHO', kindNote: 'Пластинка с винтом, верх, низ', priced: prices[0] })
  expect(quantityOf(both)).toBe(2)
  expect(totalOf([both])).toBe(9000)
  expect(totalOf([newWork({ kind: 'ORTHO', kindNote: 'Дистализатор, верх, низ', priced: prices[2] })])).toBe(8000)
})

test('Из плана лечения и услуги приёма подставляется сам аппарат', () => {
  const step = (tooth: number, title: string) => ({ id: tooth, tooth, title, stage: 1 })
  expect(visitWorks(7, [], [step(33, 'Ретейнер несъёмный'), step(43, 'Ретейнер несъёмный'), step(16, 'Элайнеры')]))
    .toEqual([{ kind: 'ORTHO', kindNote: 'Ретейнер проволочный', teeth: '33, 43' }, { kind: 'ORTHO', kindNote: 'Элайнеры (комплект)', teeth: '16' }])
  expect(visitWorks(7, [], [], 'Установка пластинки')).toEqual([{ kind: 'ORTHO', kindNote: 'Пластинка съёмная', teeth: '' }])
  expect(toothWork(33, [step(33, 'Ретейнер')])).toEqual({ kind: 'ORTHO', kindNote: 'Ретейнер проволочный', teeth: '33' })
})

test('Письмо технику и карточка: аппарат, детали, цвет пластмассы и час', () => {
  const text = orderText(order, 'Тиш Дент')
  expect(text).toContain('Работа: Пластинка съёмная\nЦвет пластмассы: розовый\nУточнение: верх, винт\nСрок готовности: 18 нояб, к 15:00')
  expect(text).not.toContain('Количество')
  expect(orderText({ ...order, works: [...order.works, { kind: 'OTHER', kindNote: 'Ложка', quantity: 1, work: 'Ложка' }] }, null)).toContain('1. Пластинка съёмная, верх, винт — 1 шт., цвет розовый\n2. Ложка — 1 шт.')
  expect([workName({ kind: 'ORTHO' }), workDetail({ kind: 'OTHER', kindNote: 'Ложка' }), workDetail({ kind: 'CROWN', kindNote: 'цирконий' })]).toEqual(['Ортодонтия', '', 'цирконий'])
  render(<ul><LabRow order={order} actions={{}} /></ul>)
  expect(screen.getByRole('list', { name: 'Работы' })).toHaveTextContent('Пластинка съёмная · 1 шт. · верх, винт · цвет розовый')
  expect(screen.getByText(/срок 18 нояб, к 15:00/)).toBeInTheDocument()
})

function open(ui: React.ReactElement, page?: string) {
  const sent: Schemas['LabOrderDraft'][] = []
  const save = async ({ request }: { request: Request }) => {
    sent.push(await request.json() as Schemas['LabOrderDraft'])
    return HttpResponse.json(order)
  }
  const lab: Schemas['LabView'] = { id: 5, name: 'Дент-Арт Проба', phone: '996555111222', archived: false, boardLink: false, notified: false, page }
  server.use(
    http.get('*/api/labs', () => HttpResponse.json([lab])),
    http.get('*/api/labs/recent', () => HttpResponse.json({ labId: 5, labIds: [5] } satisfies Schemas['LabControllerRecentLab'])),
    http.get('*/web/labs/:code', () => HttpResponse.json({ code: 'dent-art', name: lab.name, phone: lab.phone!, photos: [], prices } satisfies Schemas['LabSitesSite'])),
    http.get('*/api/appointments/by-patient/:id', () => HttpResponse.json([])),
    http.post('*/api/lab-orders', save),
    http.put('*/api/lab-orders/:id', save),
  )
  render(<QueryClientProvider client={createQueryClient({ queries: { retry: false } })}>{ui}</QueryClientProvider>)
  return { user: userEvent.setup(), sent }
}
const group = (name: string) => within(screen.getByRole('group', { name }))

test('Заказ ортодонта: аппарат из прайса с ценой, челюсти и детали кнопками, цвет пластмассы, час сдачи', async () => {
  const { user, sent } = open(<LabOrderDialog me={me} preset={{ patient: { id: 10, fullName: 'Бакыт Тестов' } }} onClose={() => {}} />, 'dent-art')
  await user.type(await screen.findByLabelText('Материал'), 'цирконий')
  await user.click(screen.getByRole('button', { name: 'A2' }))
  await user.click(group('Вид работы').getByRole('button', { name: 'Ортодонтия' }))
  // «Цирконий» и «A2» — о коронке: к пластинке они не переходят
  expect(screen.getByLabelText('Что именно')).toHaveValue('')
  expect(screen.getByText('Выберите аппарат или впишите свой')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled()
  // Пластинка есть в прайсе лаборатории — второй раз без цены её нет
  const devices = (await screen.findByRole('button', { name: /^Пластинка с винтом/ })).closest('[role=group]') as HTMLElement
  expect(within(devices).queryByRole('button', { name: 'Пластинка съёмная' })).toBeNull()
  expect(within(devices).getByRole('button', { name: 'Капа-ретейнер' })).toBeInTheDocument()
  await user.click(within(devices).getByRole('button', { name: /^Пластинка с винтом/ }))
  for (const d of ['кламмеры', 'верх', 'низ']) await user.click(group('Челюсть и детали').getByRole('button', { name: d }))
  expect(screen.getByLabelText('Что именно')).toHaveValue('Пластинка с винтом, верх, низ, кламмеры')
  expect(screen.getByRole('status', { name: 'Количество' })).toHaveTextContent('2')
  expect(screen.getByLabelText('Цена технику, сом')).toHaveValue('9000')
  await user.click(screen.getByRole('button', { name: 'голубой' }))
  // Дописали руками — аппарат тот же, цена остаётся
  await user.type(screen.getByLabelText('Что именно'), ', тонкая')
  expect(screen.getByLabelText('Цена технику, сом')).toHaveValue('9000')
  await user.type(screen.getByLabelText('Время готовности'), '15:00')
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(sent).toHaveLength(1))
  expect(sent[0]).toMatchObject({ kind: 'ORTHO', kindNote: 'Пластинка с винтом, верх, низ, кламмеры, тонкая', shade: 'голубой', quantity: 2, priceSom: 9000, dueAt: '15:00' })
  expect(sent[0]!.teeth).toBeUndefined()
})

test('Правка заказа: час и цвет на месте; час стёрли — уходит без него; у капы цвета пластмассы нет', async () => {
  const { user, sent } = open(<LabOrderDialog me={me} order={order} onClose={() => {}} />)
  expect(await screen.findByLabelText('Время готовности')).toHaveValue('15:00')
  expect(screen.getByRole('button', { name: 'розовый' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(group('Аппарат').getByRole('button', { name: 'Капа-ретейнер' }))
  expect(screen.getByLabelText('Что именно')).toHaveValue('Капа-ретейнер, верх')
  expect(screen.queryByLabelText('Цвет пластмассы')).toBeNull()
  await user.clear(screen.getByLabelText('Время готовности'))
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(sent).toHaveLength(1))
  expect(sent[0]).toMatchObject({ kind: 'ORTHO', kindNote: 'Капа-ретейнер, верх' })
  expect([sent[0]!.dueAt, sent[0]!.shade]).toEqual([undefined, undefined])
})
