import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { keepLabInvite, labInvite } from '../lib/labInvite'
import { me } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { withImplants } from './implantNote'
import { LabInvite } from './LabInvite'
import { LabOrderDialog } from './LabOrderDialog'

type Order = Schemas['LabOrderView']

/** Прайс лаборатории в наряде клиники (V563 бэкенда): работа кнопкой, сумма и срок сами. Люди и лаборатории вымышлены. */
const site: Schemas['LabSitesSite'] = {
  code: 'dent-art', name: 'Дент-Арт Проба', phone: '996555111222', photos: [],
  prices: [{ name: 'Коронка циркониевая', priceSom: 9000, days: 5, per: 'UNIT' }, { name: 'Коронка E-max', priceSom: 11000, days: 6, per: 'UNIT' }, { name: 'Винир E-max', priceSom: 12000, days: 7, per: 'UNIT' }, { name: 'Капа ночная', per: 'WORK' }],
}
const lab = (id: number, name: string, page?: string): Schemas['LabView'] => ({ id, name, phone: '996555111222', archived: false, boardLink: false, notified: false, page })
const order: Order = {
  id: 60, patientId: 10, patientName: 'Бакыт Тестов', doctorId: 1, doctorName: 'Айгерим Садыкова', labId: 5, labName: 'Дент-Арт Проба', kind: 'CROWN', teeth: '36', work: 'Коронка 36; Винир 11',
  sentOn: '2026-11-02', dueOn: '2026-11-18', status: 'SENT', reworkCount: 0, unread: 0, overdue: false, paid: false, canMoney: true, canDelete: true, createdAt: '2026-11-02T05:00:00Z', number: 12, patientCode: 'П-0012',
  quantity: 1, priceSom: 20000, linkUrl: 'https://tish.kg/l#secret', works: [{ kind: 'CROWN', teeth: '36', quantity: 1, work: 'Коронка 36' }, { kind: 'VENEER', teeth: '11', quantity: 1, work: 'Винир 11' }],
}

function backend(labs = [lab(5, 'Дент-Арт Проба', 'dent-art')]) {
  const sent: Schemas['LabOrderDraft'][] = []
  const save = async ({ request }: { request: Request }) => {
    sent.push(await request.json() as Schemas['LabOrderDraft'])
    return HttpResponse.json(order)
  }
  server.use(
    http.get('*/api/labs', () => HttpResponse.json(labs)),
    http.get('*/api/labs/recent', () => HttpResponse.json({ labId: 5, labIds: [5] } satisfies Schemas['LabControllerRecentLab'])),
    http.get('*/web/labs/:code', () => HttpResponse.json(site)),
    http.get('*/api/appointments/by-patient/:id', () => HttpResponse.json([])),
    http.post('*/api/lab-orders', save),
    http.put('*/api/lab-orders/:id', save),
  )
  return sent
}

function open(ui: React.ReactElement) {
  render(<QueryClientProvider client={createQueryClient({ queries: { retry: false } })}>{ui}</QueryClientProvider>)
  return userEvent.setup()
}
const openNew = () => open(<LabOrderDialog me={me} preset={{ patient: { id: 10, fullName: 'Бакыт Тестов' } }} onClose={() => {}} />)
const priceField = () => screen.getByLabelText('Цена, сом')
const prices = () => within(screen.getByRole('group', { name: 'По прайсу лаборатории' }))

test('Работу выбрали из прайса — материал, сумма и срок сами; вписали свою цену — она и остаётся', async () => {
  const sent = backend()
  const user = openNew()
  const zirconia = await screen.findByRole('button', { name: /^Коронка циркониевая/ })
  expect(screen.getByRole('link', { name: 'Прайс и фото работ' })).toHaveAttribute('href', '/lab/dent-art')
  // К коронке — только коронки
  expect(prices().getAllByRole('button')).toHaveLength(2)
  await user.click(zirconia)
  await user.type(screen.getByLabelText('Зубы'), '36, 46')
  expect(screen.getByLabelText('Материал')).toHaveValue('циркониевая')
  expect(priceField()).toHaveValue('18000')
  expect(screen.getByText('По прайсу лаборатории', { selector: '.hint' })).toBeInTheDocument()
  // Вторая работа: пока у неё нет цены, неполную сумму не подставляем
  await user.click(screen.getByRole('button', { name: '＋ Ещё работа' }))
  expect(priceField()).toHaveValue('')
  const second = within(screen.getByRole('group', { name: 'Работа 2' }))
  await user.click(second.getByRole('button', { name: 'Винир' }))
  // Винир в прайсе один — цена сама
  expect(priceField()).toHaveValue('30000')
  await user.clear(priceField())
  await user.type(priceField(), '28000')
  await user.type(second.getByLabelText('Зубы'), '11, 21')
  expect(priceField()).toHaveValue('28000')
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(sent).toHaveLength(1))
  // Срок — по самой долгой работе: 7 дней от отправки 11 ноября
  expect(sent[0]).toMatchObject({ labId: 5, kind: 'CROWN', kindNote: 'циркониевая', teeth: '36, 46', quantity: 2, priceSom: 28000, dueOn: '2026-11-18', more: [{ kind: 'VENEER', kindNote: 'E-max', quantity: 2 }] })
})

test('Срок из прайса идёт за датой отправки; сменили вид работы или лабораторию — цена из прайса больше не действует', async () => {
  backend([lab(5, 'Дент-Арт Проба', 'dent-art'), lab(6, 'Без страницы')])
  const user = openNew()
  await user.click(await screen.findByRole('button', { name: /^Коронка E-max/ }))
  expect(screen.getByLabelText('Срок готовности')).toHaveTextContent('17 ноября 2026')
  expect(priceField()).toHaveValue('11000')
  await user.click(within(screen.getByRole('group', { name: 'Вид работы' })).getByRole('button', { name: 'Капа' }))
  expect(priceField()).toHaveValue('')
  await user.click(prices().getByRole('button', { name: 'Капа ночная' }))
  // Цена «по договорённости» — вписывают сами
  expect(priceField()).toHaveValue('')
  await user.click(screen.getByRole('combobox', { name: 'Лаборатория' }))
  await user.click(screen.getByRole('option', { name: 'Без страницы' }))
  await waitForSlow(() => expect(screen.queryByRole('group', { name: 'По прайсу лаборатории' })).toBeNull())
  expect(screen.queryByRole('link', { name: 'Прайс и фото работ' })).toBeNull()
})

test('Прежний наряд: прайс не стирает договорённую сумму и не двигает срок', async () => {
  const sent = backend()
  const user = open(<LabOrderDialog me={me} order={order} onClose={() => {}} />)
  const first = within(screen.getByRole('group', { name: 'Работа 1' }))
  await user.click(await first.findByRole('button', { name: /^Коронка циркониевая/ }))
  // У второй работы цены из прайса нет — сумма прежняя
  expect(priceField()).toHaveValue('20000')
  await user.click(within(screen.getByRole('group', { name: 'Работа 2' })).getByRole('button', { name: /^Винир E-max/ }))
  expect(priceField()).toHaveValue('21000')
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(sent).toHaveLength(1))
  expect(sent[0]).toMatchObject({ priceSom: 21000, dueOn: '2026-11-18' })
})

test('Со страницы лаборатории в CRM: предложение добавить её — по коду страницы', async () => {
  backend()
  const bodies: unknown[] = []
  server.use(http.post('*/api/labs/invite', async ({ request }) => {
    bodies.push(await request.json())
    return HttpResponse.json({ labId: 7, name: 'Дент-Арт Проба', added: true } satisfies Schemas['LabClientViewsJoined'])
  }))
  keepLabInvite({ code: 'dent-art' }, Date.now())
  const user = open(<LabInvite />)
  expect(await screen.findByText(/Лаборатория «Дент-Арт Проба» ведёт ваши заказы в Tish/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Добавить' }))
  expect(await screen.findByText(/«Дент-Арт Проба» добавлена/)).toBeInTheDocument()
  expect(bodies).toEqual([{ code: 'dent-art' }])
  expect(labInvite()).toBeNull()
})

test('Коронка на имплант — система, размер и платформа уходят технику сами; партия — нет; можно не писать', async () => {
  const sent = backend()
  const implant = (tooth: number, stage: Schemas['ImplantView']['stage']): Schemas['ImplantView'] => ({
    id: tooth, tooth, system: 'Osstem TS III', article: 'TS3S4510S', lot: 'FTS21K118', platform: 'Regular', diameterMm: 4.5, lengthMm: 10,
    elsewhere: false, crown: '', note: '', doctorName: 'Хирургов Болот', createdName: 'Хирургов Болот', stage, crownDue: false, canDelete: false,
  })
  server.use(http.get('*/api/patients/10/implants', () => HttpResponse.json({
    implants: [implant(36, 'OPENED'), implant(46, 'REMOVED')], unrecorded: [], systems: [], healingUpperDays: 183, healingLowerDays: 91,
  } satisfies Schemas['ImplantsOfPatient'])))
  const user = open(<LabOrderDialog me={{ ...me, implants: true }} preset={{ patient: { id: 10, fullName: 'Бакыт Тестов' } }} onClose={() => {}} />)
  await screen.findByRole('button', { name: /^Коронка циркониевая/ })
  await user.type(screen.getByLabelText('Зубы'), '36, 46')
  const line = 'Имплант 36: Osstem TS III · Ø 4,5 × 10 мм · платформа Regular · арт. TS3S4510S'
  const tell = await screen.findByRole('checkbox', { name: /^Написать технику об импланте/ })
  expect(tell).toBeChecked()
  expect(screen.getByText(line)).toBeInTheDocument()
  expect(screen.queryByText(/Имплант 46/)).toBeNull()
  await user.click(screen.getByRole('button', { name: /Сохранить$/ }))
  await waitForSlow(() => expect(sent[0]?.labNote).toBe(line))
})

test('Комментарий врача остаётся, повтора нет, длинный — не обрезаем', () => {
  expect(withImplants(' Слепок верх ', ['Имплант 36: А'])).toBe('Слепок верх\nИмплант 36: А')
  expect(withImplants('Имплант 36: А', ['Имплант 36: А'])).toBe('Имплант 36: А')
  expect(withImplants('я'.repeat(495), ['Имплант 36: А'])).toBe('я'.repeat(495))
})
