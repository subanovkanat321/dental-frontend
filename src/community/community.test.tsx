import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { ConfirmHost } from '../layout/Confirm'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { looksLikePhone } from './api'
import { CommunityPage } from './CommunityPage'

type Message = Schemas['CommunityServiceMessageView']
type Channel = Schemas['CommunityServiceChannelView']

// Люди и клиники вымышленные. «Сейчас» в тестах — 2026-11-11 12:00 по Бишкеку (test/now.ts)
const channels: Channel[] = [
  { id: 1, slug: 'general', title: 'Общий', about: 'Знакомство и разговоры о работе', emoji: '💬', teamOnly: false, unread: 2,
    last: { authorName: 'Нурлан Б.', text: 'Кто на конференции?', at: '2026-11-11T05:00:00Z' } },
  { id: 2, slug: 'cases', title: 'Клинические случаи', about: 'Без имён и лиц пациентов', emoji: '🦷', teamOnly: false, unread: 0 },
]

const msg = (id: number, text: string, extra: Partial<Message> = {}): Message => ({
  id, channelId: 1, authorName: 'Нурлан Б.', authorRole: 'врач', authorClinic: 'Стоматология «Улыбка»', platform: false, mine: false,
  text, deleted: false, createdAt: '2026-11-11T05:00:00Z', reports: 0, ...extra,
})

function backend(o: { banned?: boolean; moderator?: boolean } = {}) {
  let messages: Message[] = [msg(10, 'Всем привет!'), msg(11, 'Кто на конференции?', { authorName: 'Команда Tish', platform: true, authorClinic: '' })]
  const calls: { path: string; body?: unknown }[] = []
  server.use(
    http.get('*/api/community/channels', () => HttpResponse.json(channels)),
    http.get('*/api/community/me', () => HttpResponse.json({ name: 'Айгерим С.', clinic: 'Демо', moderator: o.moderator ?? false, banned: o.banned ?? false })),
    http.get('*/api/community/channels/:id/messages', () => HttpResponse.json(messages)),
    http.post('*/api/community/channels/:id/read', async ({ request }) => {
      calls.push({ path: 'read', body: await request.json() })
      return new HttpResponse(null, { status: 204 })
    }),
    http.post('*/api/community/channels/:id/messages', async ({ request }) => {
      const body = (await request.json()) as Schemas['CommunityControllerNewMessage']
      calls.push({ path: 'post', body })
      const m = msg(20 + messages.length, body.text, { authorName: 'Айгерим С.', mine: true })
      messages = [...messages, m]
      return HttpResponse.json(m, { status: 201 })
    }),
    http.delete('*/api/community/messages/:id', ({ params }) => {
      calls.push({ path: `delete ${params.id}` })
      messages = messages.map((m) => (m.id === Number(params.id) ? { ...m, deleted: true, text: undefined } : m))
      return new HttpResponse(null, { status: 204 })
    }),
  )
  return calls
}

function show() {
  render(<QueryClientProvider client={createQueryClient()}><CommunityPage /><ConfirmHost /></QueryClientProvider>)
}

test('каналы с непрочитанным; открытый канал — сообщения коллег, отметка «прочитано»', async () => {
  const calls = backend()
  show()
  const nav = await screen.findByRole('navigation', { name: 'Каналы' })
  expect(await within(nav).findByRole('button', { name: 'Общий: непрочитанных — 2' })).toBeInTheDocument()
  expect(within(nav).getByText('Нурлан Б.: Кто на конференции?')).toBeInTheDocument()
  // Компьютер: первый канал открыт сразу
  const chat = await screen.findByRole('region', { name: 'Канал «Общий»' })
  expect(await within(chat).findByText('Всем привет!')).toBeInTheDocument()
  expect(within(chat).getByText('врач · Стоматология «Улыбка»')).toBeInTheDocument()
  expect(within(chat).getAllByText(/Команда Tish/).length).toBeGreaterThan(0)
  await waitForSlow(() => expect(calls).toContainEqual({ path: 'read', body: { lastId: 11 } }))
})

test('написать и ответить; номер телефона — переспросить', async () => {
  const user = userEvent.setup()
  const calls = backend()
  show()
  const chat = await screen.findByRole('region', { name: 'Канал «Общий»' })
  await within(chat).findByText('Всем привет!')
  const box = within(chat).getByRole('textbox', { name: 'Сообщение' })
  await user.type(box, 'Добрый день, коллеги')
  await user.click(within(chat).getByRole('button', { name: 'Отправить' }))
  await waitForSlow(() => expect(calls).toContainEqual({ path: 'post', body: { text: 'Добрый день, коллеги' } }))
  expect(await within(chat).findByText('Добрый день, коллеги')).toBeInTheDocument()

  // Ответ на сообщение — через «⋯ → Ответить»
  const first = within(chat).getByRole('article', { name: /^Нурлан Б\./ })
  await user.click(within(first).getByRole('button', { name: 'Действия с сообщением' }))
  await user.click(await screen.findByRole('menuitem', { name: /Ответить/ }))
  expect(within(chat).getByText(/Ответ/)).toBeInTheDocument()
  await user.type(box, 'Позвоните мне 0555 123 456')
  await user.click(within(chat).getByRole('button', { name: 'Отправить' }))
  // Номер в тексте — вопрос: «Исправить» — ничего не уходит
  await user.click(await screen.findByRole('button', { name: 'Исправить' }))
  expect(calls.filter((c) => c.path === 'post')).toHaveLength(1)
  await user.click(within(chat).getByRole('button', { name: 'Отправить' }))
  await user.click(await screen.findByRole('button', { name: 'Да, отправить' }))
  await waitForSlow(() => expect(calls).toContainEqual({ path: 'post', body: { text: 'Позвоните мне 0555 123 456', replyTo: 10 } }))
})

test('своё сообщение можно удалить; запрет писать — вместо поля пояснение', async () => {
  const user = userEvent.setup()
  const calls = backend()
  show()
  const chat = await screen.findByRole('region', { name: 'Канал «Общий»' })
  await within(chat).findByText('Всем привет!')
  await user.type(within(chat).getByRole('textbox', { name: 'Сообщение' }), 'Опечатка')
  await user.click(within(chat).getByRole('button', { name: 'Отправить' }))
  const mine = await within(chat).findByRole('article', { name: /^Айгерим С\./ })
  await user.click(within(mine).getByRole('button', { name: 'Действия с сообщением' }))
  await user.click(await screen.findByRole('menuitem', { name: /Удалить/ }))
  await user.click(await screen.findByRole('button', { name: 'Удалить' }))
  await waitForSlow(() => expect(calls.some((c) => c.path.startsWith('delete'))).toBe(true))
  expect(await within(chat).findByText('Сообщение удалено')).toBeInTheDocument()
})

test('запрет писать: читать можно, поля нет', async () => {
  backend({ banned: true })
  show()
  const chat = await screen.findByRole('region', { name: 'Канал «Общий»' })
  expect(await within(chat).findByText(/закрыла вам отправку сообщений/)).toBeInTheDocument()
  expect(within(chat).queryByRole('textbox', { name: 'Сообщение' })).not.toBeInTheDocument()
})

test('похоже на номер телефона', () => {
  expect(looksLikePhone('+996 555 123 456')).toBe(true)
  expect(looksLikePhone('0555-12-34-56')).toBe(true)
  expect(looksLikePhone('Зуб 36, 2 канала, 21 мм')).toBe(false)
})

test('«Новости Tish»: читать можно, писать и отвечать — только команде', async () => {
  const user = userEvent.setup()
  backend()
  const news: Channel = { id: 3, slug: 'news', title: 'Новости Tish', about: 'Пишет только команда Tish', emoji: '📣', teamOnly: true, unread: 0 }
  server.use(http.get('*/api/community/channels', () => HttpResponse.json([news, ...channels])))
  show()
  const chat = await screen.findByRole('region', { name: 'Канал «Новости Tish»' })
  expect(await within(chat).findByText(/Здесь пишет только команда Tish/)).toBeInTheDocument()
  expect(within(chat).queryByRole('textbox', { name: 'Сообщение' })).not.toBeInTheDocument()
  const post = await within(chat).findByRole('article', { name: /^Нурлан Б\./ })
  await user.click(within(post).getByRole('button', { name: 'Действия с сообщением' }))
  expect(await screen.findByRole('menuitem', { name: /Скопировать/ })).toBeInTheDocument()
  expect(screen.queryByRole('menuitem', { name: /Ответить/ })).not.toBeInTheDocument()
})

test('«Новости Tish»: команда Tish пишет', async () => {
  backend({ moderator: true })
  const news: Channel = { id: 3, slug: 'news', title: 'Новости Tish', about: '', emoji: '📣', teamOnly: true, unread: 0 }
  server.use(http.get('*/api/community/channels', () => HttpResponse.json([news, ...channels])))
  show()
  const chat = await screen.findByRole('region', { name: 'Канал «Новости Tish»' })
  expect(await within(chat).findByRole('textbox', { name: 'Сообщение' })).toHaveAttribute('placeholder', 'Новость для всех клиник…')
  expect(chat).toHaveTextContent('увидят все клиники, ответить здесь они не могут')
})

test('своё сообщение команды подписано «Команда Tish» — видно, от чьего имени ушло; своё обычное — без подписи', async () => {
  backend({ moderator: true })
  const news: Channel = { id: 3, slug: 'news', title: 'Новости Tish', about: '', emoji: '📣', teamOnly: true, unread: 0 }
  server.use(
    http.get('*/api/community/channels', () => HttpResponse.json([news, ...channels])),
    http.get('*/api/community/channels/:id/messages', () => HttpResponse.json([
      msg(30, 'Канал «Новости Tish»', { authorName: 'Канат С.', authorRole: 'Команда Tish', authorClinic: '', platform: true, mine: true }),
      msg(31, 'Моё обычное', { authorName: 'Канат С.', mine: true, createdAt: '2026-11-12T05:00:00Z' }),
    ])),
  )
  show()
  const chat = await screen.findByRole('region', { name: 'Канал «Новости Tish»' })
  const [team, plain] = await within(chat).findAllByRole('article', { name: /^Канат С\./ })
  expect(team).toHaveTextContent('📣 Команда Tish')
  expect(team).not.toHaveTextContent('Канат С.')
  expect(plain).not.toHaveTextContent('Команда Tish')
})
