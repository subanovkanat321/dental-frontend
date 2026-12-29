import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { LabIncoming } from '../lab/LabIncoming'
import { fakeLab, LAB_TOKEN, labClient, labFile, labOrder, openLab, talkHandlers, talkMessage, tishClinic, tishOrder, warmLab } from '../test/lab'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'

/** Переписка внутри заказа (V581 бэкенда): одна лента в кабинете лаборатории, на странице по ссылке и в CRM клиники. */
beforeAll(warmLab, 60_000)
beforeEach(() => localStorage.clear())
afterEach(() => {
  window.history.replaceState(null, '', '/')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const talkCard = async () => within((await screen.findByRole('heading', { name: 'Переписка' })).closest('section')!)

test('Кабинет: на «Сегодня» — кто написал; открыли заказ, ответили; бот своей клинике не пишет — «Сообщить в WhatsApp»', async () => {
  const lab = fakeLab({ own: { clients: [labClient()], orders: [labOrder({ unread: 1 })] }, talk: { messages: [talkMessage(1, 'Цвет точно A2?')], told: false } })
  const { user } = openLab('#/')
  const asked = within(await screen.findByRole('region', { name: /Сообщения от клиник/ }))
  await user.click(asked.getAllByRole('link', { name: /№ 4/ })[0]!)
  const card = await talkCard()
  expect(await card.findByText('Цвет точно A2?')).toBeInTheDocument()
  expect(card.getByText('Клиника')).toBeInTheDocument()
  // Последнее слово — их: напоминать некому
  expect(card.queryByRole('link', { name: 'Сообщить в WhatsApp' })).toBeNull()
  expect(card.getByRole('button', { name: 'Отправить' })).toBeDisabled()
  await user.type(card.getByLabelText('Сообщение'), 'Да, A2')
  await user.click(card.getByRole('button', { name: 'Отправить' }))
  expect(await card.findByText('Да, A2')).toBeInTheDocument()
  expect(card.getByLabelText('Сообщение')).toHaveValue('')
  expect(lab.sent).toContainEqual({ what: 'POST /web/l/own/orders/9/messages', body: { text: 'Да, A2' } })
  const wa = new URL(card.getByRole('link', { name: 'Сообщить в WhatsApp' }).getAttribute('href')!)
  expect(wa.searchParams.get('text')).toContain(`в заказе № 4. Ответить можно здесь: https://tish.test/l#c.${LAB_TOKEN}`)
  // Отправили не то — удалить можно только своё
  expect(card.getAllByRole('button', { name: /^Удалить сообщение/ })).toHaveLength(1)
  await user.click(card.getByRole('button', { name: /^Удалить сообщение/ }))
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Удалить' }))
  await waitForSlow(() => expect(card.queryByText('Да, A2')).toBeNull())
})

test('Наряд клиники Tish: врача видно по имени, фото уходит с подписью; отказ сервера — его словами, текст не пропадает', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(new Blob(['jpg'], { type: 'image/jpeg' })))
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 3000, height: 2000 })))
  URL.createObjectURL = vi.fn(() => 'blob:photo')
  URL.revokeObjectURL = vi.fn()
  const lab = fakeLab({ cabinet: { clinics: [tishClinic(5, 'Клиника-А', [{ number: 12 }])] }, talk: { messages: [talkMessage(1, 'Пришлите фото каркаса', { author: 'Эрмек Лабов' })] } })
  server.use(http.get('*/web/l/my/5/12', () => HttpResponse.json(tishOrder())))
  const { user } = openLab('#/orders/tish/5/12')
  const card = await talkCard()
  expect(await card.findByText('Эрмек Лабов')).toBeInTheDocument()
  await user.upload(card.getByLabelText('Приложить фото или файл'), new File(['a'], 'каркас.png', { type: 'image/png' }))
  expect(await card.findByRole('button', { name: 'Убрать: Фото' })).toBeInTheDocument()
  await user.type(card.getByLabelText('Сообщение'), 'Готово')
  await user.click(card.getByRole('button', { name: 'Отправить' }))
  await waitForSlow(() => expect(lab.sent).toHaveLength(1))
  expect(lab.sent[0]!.what).toBe('POST /web/l/my/5/12/messages')
  expect(JSON.stringify(lab.sent[0]!.body)).toContain('Готово')
  await waitForSlow(() => expect(card.queryByRole('button', { name: 'Убрать: Фото' })).toBeNull())
  // Боту есть кому написать — о WhatsApp не напоминаем
  expect(card.queryByRole('link', { name: 'Сообщить в WhatsApp' })).toBeNull()
  server.use(http.post('*/web/l/my/5/12/messages', () => HttpResponse.json({ errors: [{ field: 'text', message: 'В этом заказе уже 300 сообщений — позвоните' }] }, { status: 422 })))
  await user.type(card.getByLabelText('Сообщение'), 'Ещё')
  await user.click(card.getByRole('button', { name: 'Отправить' }))
  expect(await card.findByRole('alert')).toHaveTextContent('позвоните')
  expect(card.getByLabelText('Сообщение')).toHaveValue('Ещё')
})

test('Страница клиники по ссылке: под своей работой — «Написать»; новое видно числом, файл лаборатории скачивается', async () => {
  const state = { talk: { messages: [talkMessage(3, 'Нужен новый слепок', { file: { id: 8, name: 'прикус.pdf', photo: false, bytes: 340_000, url: `/web/l/client/${LAB_TOKEN}/5/files/8` } })], told: false }, sent: [] as { what: string; body: unknown }[] }
  server.use(
    http.get(`*/web/l/client/${LAB_TOKEN}`, () => HttpResponse.json({
      clientName: 'Улыбка', labName: 'Проба-Лаб', labPhone: '996700000971', dueSom: 0,
      orders: [{ number: 5, work: 'Мост', paidSom: 0, paid: false, status: 'IN_WORK', statusAt: '2026-11-10T06:00:00Z', works: [{ work: 'Мост' }], unread: state.talk.messages.some((m) => !m.read) ? 1 : 0 }],
    } satisfies Schemas['LabClientViewsClientPage'])),
    ...talkHandlers(`*/web/l/client/${LAB_TOKEN}/5/messages`, state),
  )
  const { user } = openLab(`#c.${LAB_TOKEN}`)
  const write = await screen.findByRole('button', { name: 'Написать: № 5' })
  expect(within(write).getByLabelText('Новых сообщений: 1')).toBeInTheDocument()
  await user.click(write)
  expect(await screen.findByText('Нужен новый слепок')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /прикус\.pdf/ })).toHaveAttribute('href', `/web/l/client/${LAB_TOKEN}/5/files/8`)
  await user.type(screen.getByLabelText('Сообщение'), 'Привезём завтра')
  await user.click(screen.getByRole('button', { name: 'Отправить' }))
  expect(await screen.findByText('Привезём завтра')).toBeInTheDocument()
  expect(new URL(screen.getByRole('link', { name: 'Сообщить в WhatsApp' }).getAttribute('href')!).searchParams.get('phone')).toBe('996700000971')
  await user.click(screen.getByRole('button', { name: 'Свернуть: № 5' }))
  await waitForSlow(() => expect(screen.queryByLabelText('Новых сообщений: 1')).toBeNull())
  expect(screen.queryByLabelText('Сообщение')).toBeNull()
})

test('CRM: в заказе, который записала лаборатория, — «Написать» и та же лента', async () => {
  const user = userEvent.setup()
  const state = { talk: { messages: [talkMessage(1, 'Забирайте')], told: true }, sent: [] as { what: string; body: unknown }[] }
  server.use(
    http.get('*/api/labs/incoming', () => HttpResponse.json([{ id: 7, labName: 'Дент-Арт Проба', clientName: 'Улыбка', joined: true, at: '2026-11-10T05:00:00Z', orders: [
      { number: 4, work: 'Коронка', paidSom: 0, paid: false, status: 'DONE', statusAt: '2026-11-10T05:00:00Z', works: [{ work: 'Коронка' }], unread: 1 }] }] satisfies Schemas['LabClientViewsIncoming'][])),
    ...talkHandlers('*/api/labs/incoming/7/4/messages', state),
  )
  render(<QueryClientProvider client={createQueryClient({ queries: { retry: false } })}><LabIncoming /></QueryClientProvider>)
  await user.click(await screen.findByRole('button', { name: 'Написать лаборатории: № 4' }))
  expect(await screen.findByText('Забирайте')).toBeInTheDocument()
  await user.type(screen.getByLabelText('Сообщение'), 'Заберём в 17:00')
  await user.click(screen.getByRole('button', { name: 'Отправить' }))
  await waitForSlow(() => expect(state.sent).toEqual([{ what: 'POST /api/labs/incoming/7/4/messages', body: { text: 'Заберём в 17:00' } }]))
})

test('Файлы: «Показать клинике» и «Скрыть»; присланное клиникой помечено', async () => {
  const lab = fakeLab({ own: { clients: [labClient()], orders: [labOrder()] }, files: [
    labFile(1, { name: 'каркас.stl', photo: false, clinic: 'HIDDEN' }), labFile(2, { name: 'слепок.pdf', photo: false, clinic: 'FROM', removable: false })] })
  const { user } = openLab('#/orders/own/9')
  await user.click(await screen.findByRole('button', { name: 'Показать клинике: каркас.stl' }))
  expect(await screen.findByRole('button', { name: 'Скрыть от клиники: каркас.stl' })).toBeInTheDocument()
  expect(lab.sent).toContainEqual({ what: 'PATCH file 1', body: { shared: true } })
  expect(screen.getByRole('link', { name: /каркас\.stl/ })).toHaveTextContent('видит клиника')
  expect(screen.getByRole('link', { name: /слепок\.pdf/ })).toHaveTextContent('от клиники')
  expect(screen.queryByRole('button', { name: /слепок/ })).toBeNull()
})
