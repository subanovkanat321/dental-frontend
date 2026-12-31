import { http, HttpResponse } from 'msw'
import { screen, waitFor, within } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'

import type { Schemas } from '../../api/client'
import { fakeLab, openLab, warmLab } from '../../test/lab'
import { server } from '../../test/server'

type Channel = Schemas['CommunityServiceChannelView']
type Message = Schemas['CommunityServiceMessageView']

const channel = (over: Partial<Channel>): Channel => ({ id: 7, slug: 'lab-general', title: 'Техники', about: 'Разговор техников', emoji: '🛠', teamOnly: false, unread: 0, ...over })
const message = (id: number, over: Partial<Message> = {}): Message => ({
  id, channelId: 7, authorName: 'Проба Эмир', authorRole: 'техник', authorClinic: 'Проба-Керам', platform: false, mine: false, text: `Сообщение ${id}`, deleted: false,
  createdAt: '2026-11-11T05:00:00Z', reactions: [], reports: 0, ...over,
})

/** Темы и сообщения; всё, что отправили, — в sent. */
function community(channels: Channel[], messages: Message[] = []) {
  const sent: { what: string; body: unknown }[] = []
  server.use(
    http.get('*/web/l/community/channels', () => HttpResponse.json(channels)),
    http.get('*/web/l/community/channels/:id/messages', () => HttpResponse.json(messages)),
    http.post('*/web/l/community/channels/:id/read', () => new HttpResponse(null, { status: 204 })),
    http.post('*/web/l/community/channels/:id/messages', async ({ request }) => {
      const body = await request.json() as { text: string }
      sent.push({ what: 'post', body })
      return HttpResponse.json(message(900, { text: body.text, mine: true, authorName: 'Проба-Лаб', authorRole: 'лаборатория', authorClinic: '' }))
    }),
    http.put('*/web/l/community/messages/:id/reaction', async ({ request, params }) => {
      const { emoji } = await request.json() as { emoji: string }
      sent.push({ what: 'react', body: { id: Number(params.id), emoji } })
      return HttpResponse.json(message(Number(params.id), { reactions: [{ emoji, count: 1, mine: true }] }))
    }),
  )
  return sent
}

/** Компьютер: темы и разговор рядом. */
const onDesktop = () => vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('min-width'), media: query, addEventListener() {}, removeEventListener() {} }))
const said = (text: string) => screen.findByText(text).then((el) => el.closest('article')!)
const field = () => screen.getByRole('textbox', { name: 'Сообщение' })
const type = async (user: UserEvent, text: string) => { await user.type(field(), text) }

beforeAll(warmLab)
afterEach(() => { vi.unstubAllGlobals() })

test('видно, кто написал: имя, роль и лаборатория; подряд от одного человека — имя один раз; день — строкой', async () => {
  fakeLab()
  community([channel({})], [message(1, { createdAt: '2026-11-10T05:00:00Z' }), message(2), message(3), message(4, { mine: true, authorName: 'Проба-Лаб' })])
  openLab('#/community/7')
  const first = await said('Сообщение 2')
  expect(within(first).getByText('Проба Эмир')).toBeInTheDocument()
  expect(within(first).getByText('техник · Проба-Керам')).toBeInTheDocument()
  expect(within(await said('Сообщение 3')).queryByText('Проба Эмир')).not.toBeInTheDocument()
  expect(within(await said('Сообщение 4')).queryByText('Проба-Лаб')).not.toBeInTheDocument()
  expect(screen.getByText('Вчера')).toBeInTheDocument()
  expect(screen.getByText('Сегодня', { selector: '.community-day *' })).toBeInTheDocument()
})

test('реакция: «☺＋» — набор из пяти, уже поставленная второй раз не предлагается; ответ уходит с номером сообщения', async () => {
  fakeLab()
  const sent = community([channel({})], [message(2, { reactions: [{ emoji: '👍', count: 2, mine: false }] })])
  const { user } = openLab('#/community/7')
  const it = within(await said('Сообщение 2'))
  await user.click(it.getByRole('button', { name: 'Добавить реакцию' }))
  expect(it.queryByRole('button', { name: 'Поставить 👍' })).not.toBeInTheDocument()
  await user.click(it.getByRole('button', { name: 'Поставить 🔥' }))
  expect(await screen.findByRole('button', { name: 'Реакция 🔥: 1' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(within(await said('Сообщение 2')).getByRole('button', { name: 'Действия с сообщением' }))
  await user.click(screen.getByRole('button', { name: 'Ответить' }))
  await type(user, 'Спасибо!')
  await user.click(screen.getByRole('button', { name: 'Отправить' }))
  expect(await said('Спасибо!')).toBeInTheDocument()
  expect(sent).toEqual([{ what: 'react', body: { id: 2, emoji: '🔥' } }, { what: 'post', body: { text: 'Спасибо!', replyTo: 2 } }])
  expect(field()).toHaveValue('')
})

test('номер телефона в сообщении — сначала вопрос; «Исправить» — ничего не ушло, текст на месте', async () => {
  fakeLab()
  const sent = community([channel({})])
  const { user } = openLab('#/community/7')
  await user.click(await screen.findByRole('button', { name: /^Всем привет!/ }))
  expect(field()).toHaveValue('Всем привет! Мы из ')
  await type(user, 'Оша, +996 700 000 111')
  await user.click(screen.getByRole('button', { name: 'Отправить' }))
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Исправить' }))
  expect(sent).toEqual([])
  expect(field()).toHaveValue('Всем привет! Мы из Оша, +996 700 000 111')
})

test('компьютер: темы и разговор рядом, Enter отправляет; недописанное ждёт в своей теме', async () => {
  onDesktop()
  fakeLab()
  const sent = community([channel({}), channel({ id: 9, slug: 'lab-jobs', title: 'Работа и оборудование', unread: 3 })], [message(2)])
  const { user } = openLab('#/community/7')
  await said('Сообщение 2')
  const list = within(screen.getByRole('navigation', { name: 'Все темы' }))
  expect(list.getByRole('link', { name: /Техники/ })).toHaveAttribute('aria-current', 'page')
  await type(user, 'Черновик')
  await user.click(list.getByRole('link', { name: /Работа и оборудование/ }))
  await waitFor(() => expect(screen.getByRole('region', { name: 'Работа и оборудование' })).toBeInTheDocument())
  expect(field()).toHaveValue('')
  await user.click(list.getByRole('link', { name: /Техники/ }))
  await waitFor(() => expect(field()).toHaveValue('Черновик'))
  await type(user, '{Enter}')
  await waitFor(() => expect(sent).toEqual([{ what: 'post', body: { text: 'Черновик' } }]))
})

test('новости пишет только команда Tish: лаборатория читает, команда в чужом кабинете — пишет и видит своё имя', async () => {
  const news = channel({ id: 6, slug: 'lab-news', title: 'Новости для лабораторий', teamOnly: true })
  const post = message(1, { channelId: 6, platform: true, mine: true, authorName: 'Проба Канат', authorRole: 'Команда Tish', authorClinic: '' })
  fakeLab()
  community([news], [post])
  const seen = openLab('#/community/6')
  await said('Сообщение 1')
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('Здесь пишет только команда Tish')
  seen.view.unmount()

  fakeLab({ cabinet: { support: true } })
  community([news], [post])
  openLab('#/community/6')
  const own = within(await said('Сообщение 1'))
  expect(own.getByText('Проба Канат')).toBeInTheDocument()
  expect(own.getByText('📣 Команда Tish')).toBeInTheDocument()
  expect(field()).toBeInTheDocument()
  expect(screen.getByText(/Вы пишете как «Команда Tish»/)).toBeInTheDocument()
})
