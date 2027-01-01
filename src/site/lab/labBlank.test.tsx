import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { fakeLab, LAB_TOKEN, labClient, labOrder, labReady, labStep, labTask, openLab, plain, tishClinic, tishOrder, warmLab } from '../../test/lab'
import { server } from '../../test/server'
import { waitForSlow } from '../../test/wait'
import { labRoute, orderLink, scannedOrder } from './labRoute'

const readQr = vi.hoisted(() => vi.fn<(file: Blob) => Promise<string | null>>())
vi.mock('../../clinic/readQr', () => ({ readQrFromImage: readQr }))

/** Бланк заказа с QR: печатают в лаборатории, а камера телефона по нему открывает заказ — у техника его задание. */
beforeAll(warmLab, 60_000)
beforeEach(() => localStorage.clear())
afterEach(() => {
  window.history.replaceState(null, '', '/')
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'mediaDevices')
})

const works = [{ work: 'Коронка', teeth: '36, 46', shade: 'A2', units: 2, unitSom: 6000 }, { work: 'Винир', teeth: '11', shade: 'A1', units: 1, unitSom: 8000 }]
const order = (over: Partial<Schemas['LabClientViewsOrder']> = {}) => labOrder({ works, priceSom: 20000, dueOn: '2026-11-18', dueAt: '15:00:00', note: 'Край прозрачнее', ...over })
/** Камера телефона: getUserMedia отвечает этим */
const camera = (getUserMedia: () => Promise<unknown>) => Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } })

test('QR бланка — адрес заказа в кабинете, без секрета; любой другой QR заказом не считается', () => {
  expect(labRoute('#/orders/own/9/blank')).toMatchObject({ page: 'orders', kind: 'own', id: 9, blank: true, edit: false })
  expect(labRoute('#/orders/tish/5/12/blank')).toMatchObject({ page: 'orders', kind: 'tish', id: 5, number: 12, blank: true })
  expect(scannedOrder(orderLink('#/orders/own/9'))).toBe('#/orders/own/9')
  expect(scannedOrder(' https://tish.test/l#/orders/tish/5/12 ')).toBe('#/orders/tish/5/12')
  for (const other of [`https://tish.test/l#${LAB_TOKEN}`, 'https://tish.test/l#/money', 'https://tish.test/l#/orders/own/9/edit', 'https://bank.test/pay?x=/l#/orders/own/9', '#/orders/own/9', 'Проба', '']) {
    expect(scannedOrder(other)).toBeNull()
  }
})

test('Бланк своего заказа: всё, что нужно технику, и QR; цен нет, печать — кнопкой', async () => {
  const print = vi.fn()
  vi.stubGlobal('print', print)
  const tasks = [labStep(0, 'Каркас', { status: 'DONE', doneAt: '2026-11-11T05:00:00Z' }), labStep(1, 'Керамика', { techName: 'Бакыт' }), labStep(0, 'Модель', { id: 200, line: 1, techName: undefined })]
  fakeLab({ own: { clients: [labClient()], orders: [order({ doctor: 'Врач Пробный' })] }, team: { tasks } })
  const { user } = openLab('#/orders/own/9')
  await user.click(await screen.findByRole('link', { name: 'Бланк' }))
  const sheet = within(await screen.findByRole('article', { name: 'Заказ № 4' }))
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Бланк № 4')
  expect(await sheet.findByRole('img', { name: 'QR: Заказ № 4' })).toHaveAttribute('data-link', `${window.location.origin}/l#/orders/own/9`)
  // Этапы — под своей работой; кто сделал и когда — уже видно, остальное впишут ручкой
  await waitFor(() => expect(sheet.getByRole('row', { name: /Каркас/ })).toHaveTextContent(/Азамат\s*11\.11/))
  expect(sheet.getByRole('row', { name: /Керамика/ })).toHaveTextContent('Бакыт')
  const text = plain(screen.getByRole('article').textContent!)
  for (const part of ['Проба-Лаб', 'Улыбка', 'Врач Пробный', 'К-12', 'Среда, 18 ноября', '15:00', 'Коронка', 'Зубы: 36, 46', 'Цвет: A2', 'Количество: 2', 'Винир', 'Зубы: 11', 'Край прозрачнее', 'Модель']) expect(text).toContain(part)
  expect(text).not.toMatch(/сом|6 ?000|20 ?000/)
  expect(sheet.getByRole('img', { name: /^Схема зубов/ })).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Печать' }))
  expect(print).toHaveBeenCalledTimes(1)
  await user.click(screen.getByRole('link', { name: 'К заказу' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Заказ № 4' })).toBeInTheDocument()
})

test('Бланк наряда клиники Tish: пациент — кодом, врач и материал; этапов нет — пустые строки для ручки', async () => {
  fakeLab({ cabinet: { clinics: [tishClinic(5, 'Клиника-А', [{ number: 12 }])] } })
  server.use(http.get('*/web/l/my/5/12', () => HttpResponse.json(tishOrder({ doctorName: 'Врач Пробный', material: 'Цирконий', shade: 'A3', dueOn: '2026-11-20', note: 'Без металла', works: [{ work: 'Коронка', teeth: '36, 37', material: 'Цирконий', shade: 'A3', quantity: 2 }] }))))
  const { user } = openLab('#/orders/tish/5/12')
  await user.click(await screen.findByRole('link', { name: 'Бланк' }))
  const sheet = await screen.findByRole('article', { name: 'Наряд № 12' })
  for (const part of ['Клиника-А', 'Врач Пробный', 'П-0012', 'Материал: Цирконий', 'Количество: 2', 'Пятница, 20 ноября', 'Без металла']) expect(sheet).toHaveTextContent(part)
  expect(await within(sheet).findByRole('img', { name: 'QR: Наряд № 12' })).toHaveAttribute('data-link', `${window.location.origin}/l#/orders/tish/5/12`)
  await waitFor(() => expect(screen.getByRole('button', { name: 'Печать' })).toBeEnabled())
  expect(within(sheet).getAllByRole('row')).toHaveLength(4)
})

test('Наряд отменили — бланка нет', async () => {
  fakeLab({ cabinet: { clinics: [tishClinic(5, 'Клиника-А', [{ number: 12 }])] } })
  server.use(http.get('*/web/l/my/5/12', () => HttpResponse.json(tishOrder({ state: 'CANCELLED' }))))
  openLab('#/orders/tish/5/12/blank')
  expect(await screen.findByRole('heading', { name: 'Заказ отменён клиникой' })).toBeInTheDocument()
  expect(screen.queryByRole('article')).toBeNull()
})

test('Техник навёл камеру на бланк — открылось его задание: то, что можно делать, а не то, что ждёт соседа', async () => {
  const task = (id: number, over: Partial<Schemas['LabTeamViewsTask']>) => labTask({ id, orderId: 9, labId: undefined, number: 4, ...over })
  fakeLab({ cabinet: { technician: true, team: false }, mine: { tasks: [task(31, { operation: 'Керамика', waiting: true }), task(32, { operation: 'Каркас', status: 'DONE' }), task(33, { operation: 'Модель', status: 'IN_WORK' }), labTask({ id: 34, orderId: 8, labId: undefined, number: 3 })] } })
  openLab('#/orders/own/9')
  await waitForSlow(() => expect(window.location.hash).toBe('#/mine/33'))
})

test('Наряд клиники по бланку: у техника — его задание; чужой заказ — понятные слова, без цен и клиники', async () => {
  fakeLab({ cabinet: { technician: true, team: false }, mine: { tasks: [labTask({ id: 41, labId: 5, number: 12 })] } })
  openLab('#/orders/tish/5/12')
  await waitForSlow(() => expect(window.location.hash).toBe('#/mine/41'))
  window.location.hash = '#/orders/tish/5/13'
  expect(await screen.findByRole('heading', { name: 'В заказе № 13 нет вашей работы' })).toBeInTheDocument()
  window.location.hash = '#/orders/own/77'
  expect(await screen.findByRole('heading', { name: 'Вашей работы в этом заказе нет' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Все задания' })).toHaveAttribute('href', '#/mine')
})

test('Сканер: камеру не разрешили — читает QR с фото; чужой QR не открывает ничего', async () => {
  camera(() => Promise.reject(new DOMException('нельзя', 'NotAllowedError')))
  fakeLab({ own: { clients: [labClient()], orders: [order()] } })
  const { user } = openLab('#/orders')
  await user.click(await screen.findByRole('button', { name: 'Сканировать бланк' }))
  const scan = within(await screen.findByRole('dialog', { name: 'Сканировать бланк' }))
  expect(await scan.findByText(/Камера закрыта для этого сайта/)).toBeInTheDocument()
  const photo = new File(['x'], 'qr.jpg', { type: 'image/jpeg' })
  readQr.mockResolvedValueOnce(null)
  await user.upload(scan.getByLabelText('Выбрать фото'), photo)
  expect(await scan.findByText(/QR на фото не нашли/)).toBeInTheDocument()
  readQr.mockResolvedValueOnce('https://bank.test/pay')
  await user.upload(scan.getByLabelText('Выбрать фото'), photo)
  expect(await scan.findByText('Это не бланк заказа Tish')).toBeInTheDocument()
  readQr.mockResolvedValueOnce('https://tish.test/l#/orders/own/9')
  await user.upload(scan.getByLabelText('Выбрать фото'), photo)
  expect(await screen.findByRole('heading', { level: 1, name: 'Заказ № 4' })).toBeInTheDocument()
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('Сканер: камера прочитала бланк — заказ открылся, камера выключена', async () => {
  const stop = vi.fn()
  camera(() => Promise.resolve({ getTracks: () => [{ stop }] }))
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
  const seen = ['https://bank.test/pay', 'https://tish.test/l#/orders/own/9']
  vi.stubGlobal('BarcodeDetector', class {
    static getSupportedFormats = () => Promise.resolve(['qr_code'])
    detect = () => Promise.resolve([{ rawValue: seen.length > 1 ? seen.shift()! : seen[0]! }])
  })
  fakeLab({ own: { clients: [labClient()], orders: [order()] } })
  const { user } = openLab('#/orders')
  await user.click(await screen.findByRole('button', { name: 'Сканировать бланк' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Заказ № 4' })).toBeInTheDocument()
  expect(stop).toHaveBeenCalled()
})

test('Техник сканирует прямо из «Моих заданий»; закрыл — остался в них', async () => {
  fakeLab({ cabinet: { technician: true, team: false }, mine: { tasks: [labTask()] } })
  const { user } = openLab()
  await labReady()
  await user.click(await screen.findByRole('button', { name: 'Сканировать бланк' }))
  const scan = within(await screen.findByRole('dialog', { name: 'Сканировать бланк' }))
  expect(await scan.findByText(/Камеры здесь нет/)).toBeInTheDocument()
  await user.click(scan.getByRole('button', { name: 'Закрыть' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByRole('heading', { level: 1, name: 'Мои задания' })).toBeInTheDocument()
})
