import { QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { ConfirmHost } from '../layout/Confirm'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { looksLikePhone } from './text'
import { CommunityPage } from './CommunityPage'
import { openChannel, peekChannelRequest } from './intent'
import { pinTitle, splitMessage, videoPath } from './text'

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
  text, deleted: false, createdAt: '2026-11-11T05:00:00Z', reports: 0, reactions: [], ...extra,
})

type Poll = Schemas['CommunityServicePollView']

const POLL: Poll = {
  id: 5, question: 'Чем пломбируете жевательные зубы?', total: 3, channelId: 1, channelTitle: 'Общий', createdAt: '2026-11-10T05:00:00Z',
  options: [{ text: 'Композит' }, { text: 'Стеклоиономер' }, { text: 'Вкладки' }],
}

function backend(o: { banned?: boolean; moderator?: boolean; poll?: Poll; pinned?: Message[] } = {}) {
  let pinned = o.pinned ?? []
  let messages: Message[] = [msg(10, 'Всем привет!'), msg(11, 'Кто на конференции?', { authorName: 'Команда Tish', platform: true, authorClinic: '' })]
  const calls: { path: string; body?: unknown }[] = []
  let poll = o.poll
  server.use(
    http.get('*/api/community/overview', () => HttpResponse.json({ people: 38, clinics: 12, today: 5, faces: ['НБ', 'А'], poll })),
    http.get('*/api/clinic/referral', () => HttpResponse.json({ title: 'Нет доступа', status: 403 }, { status: 403 })),
    http.put('*/api/community/polls/:id/vote', async ({ request }) => {
      const { option } = (await request.json()) as { option: number }
      calls.push({ path: 'vote', body: { option } })
      const votes = [1, 1, 1].map((v, i) => (i === option ? v + 1 : v))
      poll = { ...poll!, myVote: option, total: 4, options: poll!.options.map((x, i) => ({ ...x, votes: votes[i] })) }
      return HttpResponse.json(poll)
    }),
    http.post('*/api/community/polls', async ({ request }) => {
      const body = (await request.json()) as Schemas['CommunityControllerNewPoll']
      calls.push({ path: 'poll', body })
      poll = { ...POLL, id: 6, question: body.question, options: body.options.map((text) => ({ text, votes: 0 })), total: 0 }
      return HttpResponse.json(poll, { status: 201 })
    }),
    http.get('*/api/community/channels', () => HttpResponse.json(channels)),
    http.get('*/api/community/me', () => HttpResponse.json({ name: 'Айгерим С.', clinic: 'Демо', moderator: o.moderator ?? false, banned: o.banned ?? false })),
    http.get('*/api/community/channels/:id/messages', () => HttpResponse.json(messages)),
    http.get('*/api/community/channels/:id/pinned', () => HttpResponse.json(pinned)),
    http.put('*/api/community/messages/:id/pin', ({ params }) => {
      calls.push({ path: `pin ${params.id}` })
      const m = messages.find((x) => x.id === Number(params.id))
      if (m && !pinned.some((x) => x.id === m.id)) pinned = [...pinned, m]
      return new HttpResponse(null, { status: 204 })
    }),
    http.delete('*/api/community/messages/:id/pin', ({ params }) => {
      calls.push({ path: `unpin ${params.id}` })
      pinned = pinned.filter((x) => x.id !== Number(params.id))
      return new HttpResponse(null, { status: 204 })
    }),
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

test('недописанное не пропадает: другой канал и обратно, «Не отвечать»', async () => {
  const user = userEvent.setup()
  backend()
  show()
  const chat = await screen.findByRole('region', { name: 'Канал «Общий»' })
  await within(chat).findByText('Всем привет!')
  await user.type(within(chat).getByRole('textbox', { name: 'Сообщение' }), 'Про конференцию')
  const nav = screen.getByRole('navigation', { name: 'Каналы' })
  await user.click(within(nav).getByRole('button', { name: /^Клинические случаи/ }))
  const other = await screen.findByRole('region', { name: 'Канал «Клинические случаи»' })
  expect(within(other).getByRole('textbox', { name: 'Сообщение' })).toHaveValue('')

  await user.click(within(nav).getByRole('button', { name: /^Общий/ }))
  const again = await screen.findByRole('region', { name: 'Канал «Общий»' })
  expect(within(again).getByRole('textbox', { name: 'Сообщение' })).toHaveValue('Про конференцию')
  // Передумали отвечать — текст остаётся
  await user.click(within(await within(again).findByRole('article', { name: /^Нурлан Б\./ })).getByRole('button', { name: 'Действия с сообщением' }))
  await user.click(await screen.findByRole('menuitem', { name: /Ответить/ }))
  await user.keyboard('{Escape}')
  expect(within(again).getByRole('textbox', { name: 'Сообщение' })).toHaveValue('Про конференцию')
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

test('«Новости Tish»: пост команды у всех слева с фото и «Имя · 📣 Команда Tish» — и у автора; старое «Команда Tish» — логотип без имени', async () => {
  backend({ moderator: true })
  const news: Channel = { id: 3, slug: 'news', title: 'Новости Tish', about: '', emoji: '📣', teamOnly: true, unread: 0 }
  server.use(
    http.get('*/api/community/channels', () => HttpResponse.json([news, ...channels])),
    http.get('*/api/community/channels/:id/messages', () => HttpResponse.json([
      msg(30, 'Канал «Новости Tish»', { authorName: 'Канат С.', authorRole: 'Команда Tish', authorClinic: '', platform: true, mine: true,
        authorPhotoUrl: '/doctors/7/photo?v=2' }),
      msg(32, 'Старая новость', { authorName: 'Команда Tish', authorRole: 'Команда Tish', authorClinic: '', platform: true, createdAt: '2026-11-12T06:00:00Z' }),
    ])),
  )
  show()
  const chat = await screen.findByRole('region', { name: 'Канал «Новости Tish»' })
  const team = await within(chat).findByRole('article', { name: /^Канат С\./ })
  // Своё — не справа синим, а как увидят клиники: слева, фото, имя и значок
  expect(team).not.toHaveClass('mine')
  expect(team.querySelector('img.community-avatar')).toHaveAttribute('src', '/doctors/7/photo?v=2')
  expect(within(team).getByText('Канат С.', { selector: 'strong' })).toBeInTheDocument()
  expect(team).toHaveTextContent('📣 Команда Tish')
  const old = within(chat).getByRole('article', { name: /^Команда Tish,/ })
  expect(old.querySelector('.community-author strong')).toBeNull()
  expect(old.querySelector('img.community-avatar')).toHaveAttribute('src', expect.stringMatching(/logo\.png$/))
  expect(old).toHaveTextContent('📣 Команда Tish')
})

test('как в WhatsApp: у чужих фото или инициалы и имя своим цветом, подряд от одного — только у первого; своё справа без подписи', async () => {
  backend()
  server.use(http.get('*/api/community/channels/:id/messages', () => HttpResponse.json([
    msg(40, 'Коллеги, привет', { authorPhotoUrl: '/doctors/5/photo?v=1' }),
    msg(41, 'Кто на конференции?'),
    msg(42, 'Я буду', { authorName: 'Айпери К.', authorRole: 'регистратура', authorClinic: 'Демо' }),
    msg(43, 'И я', { authorName: 'Айгерим С.', authorClinic: 'Демо', mine: true }),
  ])))
  show()
  const chat = await screen.findByRole('region', { name: 'Канал «Общий»' })
  const [first, second] = await within(chat).findAllByRole('article', { name: /^Нурлан Б\./ })
  expect(first!.querySelector('img.community-avatar')).toHaveAttribute('src', '/doctors/5/photo?v=1')
  expect(within(first!).getByText('Нурлан Б.', { selector: 'strong' })).toBeInTheDocument()
  expect(first).toHaveTextContent('врач · Стоматология «Улыбка»')
  // Второе подряд — без фото и имени
  expect(second).toHaveClass('compact')
  expect(second!.querySelector('.community-avatar')).toBeNull()
  expect(second!.querySelector('.community-author')).toBeNull()

  // Нет фото — кружок с инициалами; цвет человека — свой и постоянный
  const other = within(chat).getByRole('article', { name: /^Айпери К\./ })
  expect(other.querySelector('.community-avatar')).toHaveTextContent('АК')
  expect(other.querySelector('img')).toBeNull()
  const hue = (el: HTMLElement) => el.style.getPropertyValue('--who')
  expect(hue(other)).not.toBe('')
  expect(hue(other)).not.toBe(hue(first!))
  expect(hue(second!)).toBe(hue(first!))

  const mine = within(chat).getByRole('article', { name: /^Айгерим С\./ })
  expect(mine).toHaveClass('mine')
  expect(mine.querySelector('.community-avatar')).toBeNull()
  expect(mine.querySelector('.community-author')).toBeNull()
})

test('фото не загрузилось — инициалы', async () => {
  backend()
  server.use(http.get('*/api/community/channels/:id/messages', () => HttpResponse.json([
    msg(50, 'Привет', { authorPhotoUrl: '/doctors/9/photo?v=1' }),
  ])))
  show()
  const chat = await screen.findByRole('region', { name: 'Канал «Общий»' })
  const m = await within(chat).findByRole('article', { name: /^Нурлан Б\./ })
  fireEvent.error(m.querySelector('img.community-avatar')!)
  expect(m.querySelector('img')).toBeNull()
  expect(m.querySelector('.community-avatar')).toHaveTextContent('НБ')
})

test('«Тема недели» закреплена строкой сверху «Общего»: раскрыть, ответить — снова строка, «Итоги»; сбоку её нет', async () => {
  const calls = backend({ poll: POLL })
  show()
  expect((await screen.findByText(/38 коллег/)).closest('p')).toHaveTextContent('В Tish — 38 коллег из 12 клиник · 5 сегодня писали')
  const chat = await screen.findByRole('region', { name: 'Канал «Общий»' })
  const line = await within(chat).findByRole('button', { name: 'Тема недели: Чем пломбируете жевательные зубы? — ответить' })
  expect(screen.queryByRole('region', { name: 'Тема недели' })).not.toBeInTheDocument()

  await userEvent.click(line)
  const card = within(chat).getByRole('region', { name: 'Тема недели' })
  expect(within(card).getByRole('heading', { name: 'Чем пломбируете жевательные зубы?' })).toBeInTheDocument()
  expect(within(card).queryByText(/%/)).not.toBeInTheDocument()
  expect(within(card).getByText(/Ответили 3 коллеги/)).toHaveTextContent('голоса коллег — после ответа')
  // Обсуждение — этот же канал: кнопка «Обсудить» не нужна
  expect(within(card).queryByRole('button', { name: /Обсудить/ })).not.toBeInTheDocument()
  expect(within(card).queryByRole('button', { name: /Новая тема/ })).not.toBeInTheDocument()

  await userEvent.click(within(card).getByRole('button', { name: 'Вкладки' }))
  expect(calls.find((c) => c.path === 'vote')?.body).toEqual({ option: 2 })
  await userEvent.click(await within(chat).findByRole('button', { name: /Тема недели: .* — итоги/ }))
  const result = within(chat).getByRole('region', { name: 'Тема недели' })
  expect(within(result).getByRole('button', { name: /✓ Вкладки/ })).toHaveAttribute('aria-pressed', 'true')
  expect(within(result).getByRole('button', { name: /✓ Вкладки/ })).toHaveTextContent('50%')
  expect(within(result).getByRole('button', { name: /Композит/ })).toHaveTextContent('25%')
  await userEvent.click(within(result).getByRole('button', { name: 'Свернуть' }))
  expect(within(chat).queryByRole('region', { name: 'Тема недели' })).not.toBeInTheDocument()

  // В других каналах строки нет
  await userEvent.click(screen.getByRole('button', { name: /Клинические случаи/ }))
  const cases = await screen.findByRole('region', { name: 'Канал «Клинические случаи»' })
  expect(within(cases).queryByRole('button', { name: /Тема недели/ })).not.toBeInTheDocument()

  const invite = screen.getByRole('region', { name: 'Позвать коллегу' })
  expect(within(invite).getByRole('button', { name: 'Отправить ссылку' })).toBeInTheDocument()
})

test('команда Tish задаёт «Тему недели»: вопрос, варианты, канал обсуждения', async () => {
  const calls = backend({ moderator: true })
  show()
  await userEvent.click(await screen.findByRole('button', { name: '＋ Тема недели' }))
  const form = screen.getByRole('form', { name: 'Новая тема недели' })
  await userEvent.type(within(form).getByLabelText('Вопрос коллегам'), 'Сколько пациентов в день?')
  await userEvent.type(within(form).getByLabelText('Вариант 1'), 'До 5')
  await userEvent.type(within(form).getByLabelText('Вариант 2'), 'Больше 5')
  await userEvent.click(within(form).getByRole('button', { name: 'Задать всем' }))
  expect(calls.find((c) => c.path === 'poll')?.body).toEqual({ question: 'Сколько пациентов в день?', options: ['До 5', 'Больше 5'], channel: 'general' })
  expect(await screen.findByRole('button', { name: 'Тема недели: Сколько пациентов в день? — ответить' })).toBeInTheDocument()
})

test('«📋 Готовые темы»: отправка только по кнопке и после подтверждения; «Изменить» — в форму с текстом', async () => {
  const calls = backend({ moderator: true })
  show()
  await userEvent.click(await screen.findByRole('button', { name: '📋 Готовые темы' }))
  const list = screen.getByRole('region', { name: 'Готовые темы' })
  // Ничего не ушло само
  expect(calls.some((c) => c.path === 'poll')).toBe(false)

  await userEvent.click(within(list).getByRole('button', { name: 'Изменить: Сколько пациентов в день вы принимаете?' }))
  const form = screen.getByRole('form', { name: 'Новая тема недели' })
  expect(within(form).getByLabelText('Вопрос коллегам')).toHaveValue('Сколько пациентов в день вы принимаете?')
  expect(within(form).getByLabelText('Вариант 4')).toHaveValue('Больше 15')
  await userEvent.click(within(form).getByRole('button', { name: 'Отмена' }))

  await userEvent.click(screen.getByRole('button', { name: '📋 Готовые темы' }))
  await userEvent.click(screen.getByRole('button', { name: 'Отправить: Чем пломбируете жевательные зубы?' }))
  await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Отправить' }))
  expect(calls.find((c) => c.path === 'poll')?.body).toEqual({
    question: 'Чем пломбируете жевательные зубы?', options: ['Композит', 'Стеклоиономер', 'Вкладки', 'По-разному'], channel: 'general',
  })
  expect(await screen.findByRole('button', { name: 'Тема недели: Чем пломбируете жевательные зубы? — ответить' })).toBeInTheDocument()
})

test('«Позвать коллегу»: код клиники спрашивает только руководитель — у врача ссылка регистрации без запроса (403)', async () => {
  backend()
  let asked = 0
  server.use(http.get('*/api/clinic/referral', () => {
    asked += 1
    return HttpResponse.json({ code: 'abc123' })
  }))
  const copied: string[] = []
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t: string) => { copied.push(t); return Promise.resolve() } }, configurable: true })
  const { unmount } = render(<QueryClientProvider client={createQueryClient()}><CommunityPage /></QueryClientProvider>)
  const invite = await screen.findByRole('region', { name: 'Позвать коллегу' })
  await userEvent.click(within(invite).getByRole('button', { name: 'Скопировать' }))
  expect(await within(invite).findByText('Ссылка скопирована')).toBeInTheDocument()
  expect(copied.at(-1)).toMatch(/\/start\?from=community$/)
  expect(asked).toBe(0)
  unmount()

  render(<QueryClientProvider client={createQueryClient()}><CommunityPage admin /></QueryClientProvider>)
  const own = await screen.findByRole('region', { name: 'Позвать коллегу' })
  await waitForSlow(() => expect(asked).toBe(1))
  await userEvent.click(within(own).getByRole('button', { name: 'Скопировать' }))
  await waitForSlow(() => expect(copied.at(-1)).toMatch(/\/join\?ref=abc123$/))
})

test('реакция: нажатие ставит её и показывает счётчик под сообщением', async () => {
  backend()
  server.use(http.put('*/api/community/messages/:id/reaction', async ({ params, request }) => {
    const { emoji } = await request.json() as { emoji: string }
    return HttpResponse.json(msg(Number(params.id), 'Всем привет!', { reactions: [{ emoji, count: 1, mine: true }] }))
  }))
  show()
  const chat = await screen.findByRole('region', { name: 'Канал «Общий»' })
  await userEvent.click((await within(chat).findAllByRole('button', { name: 'Добавить реакцию' }))[0]!)
  await userEvent.click(within(chat).getByRole('button', { name: 'Поставить 👍' }))
  expect(await within(chat).findByRole('button', { name: 'Реакция 👍: 1' })).toHaveAttribute('aria-pressed', 'true')
})

const VIDEO_1 = '🎬 Видео 1 · Первый день в Tish\n\nРегистрация клиники и первая запись.\n\nhttps://tish.kg/video/01-pervyj-den.mp4'
const VIDEO_2 = '🎬 Видео 2 · Запись пациента\n\nСвободные окна, перенос, отметки.\n\nhttps://tish.kg/video/02-zapis-pacienta.mp4'

test('закреплённое: строка сверху канала → список названий → сообщение с роликом на месте; не команде — без «Открепить»', async () => {
  const user = userEvent.setup()
  backend({ pinned: [msg(30, VIDEO_1, { platform: true }), msg(31, VIDEO_2, { platform: true })] })
  show()
  const chat = await screen.findByRole('region', { name: 'Канал «Общий»' })
  // Свёрнуто — одна строка: сколько закреплено и название первого
  const line = await within(chat).findByRole('button', { name: 'Закреплено: 🎬 Видео 1 · Первый день в Tish и ещё 1 — открыть' })
  expect(line).toHaveTextContent('Закреплено · 2:')
  await user.click(line)
  const pinned = within(chat).getByRole('region', { name: 'Закреплённые сообщения' })
  const second = within(pinned).getByRole('button', { name: '🎬 Видео 2 · Запись пациента' })
  expect(second).toHaveAttribute('aria-expanded', 'false')
  expect(within(pinned).queryByLabelText('Видео')).not.toBeInTheDocument()
  // Название раскрывает сообщение: текст без голой ссылки и плеер с файлом со своего сайта
  await user.click(second)
  expect(second).toHaveAttribute('aria-expanded', 'true')
  expect(within(pinned).getByText(/Свободные окна, перенос, отметки\./)).toBeInTheDocument()
  expect(within(pinned).queryByText(/tish\.kg\/video/)).not.toBeInTheDocument()
  expect(within(pinned).getByLabelText('Видео')).toHaveAttribute('src', '/video/02-zapis-pacienta.mp4#t=0.1')
  expect(within(pinned).queryByRole('button', { name: 'Открепить' })).not.toBeInTheDocument()
  // Файла на сервере нет — вместо сломанного плеера строка
  fireEvent.error(within(pinned).getByLabelText('Видео'))
  expect(within(pinned).getByText('Видео пока недоступно — попробуйте позже.')).toBeInTheDocument()
  await user.click(within(pinned).getByRole('button', { name: 'Свернуть' }))
  expect(await within(chat).findByRole('button', { name: /^Закреплено:/ })).toBeInTheDocument()
})

test('команда Tish закрепляет сообщение из «⋯» и открепляет в плашке (с подтверждением)', async () => {
  const user = userEvent.setup()
  const calls = backend({ moderator: true })
  show()
  const chat = await screen.findByRole('region', { name: 'Канал «Общий»' })
  const hello = (await within(chat).findByText('Всем привет!')).closest('article')!
  expect(within(chat).queryByRole('button', { name: /^Закреплено/ })).not.toBeInTheDocument()
  await user.click(within(hello).getByRole('button', { name: 'Действия с сообщением' }))
  await user.click(await screen.findByRole('menuitem', { name: /Закрепить/ }))
  await waitForSlow(() => expect(calls).toContainEqual({ path: 'pin 10' }))
  // Одно закреплённое — строка открывает его сразу; у сообщения в ленте пометка, в меню — «Открепить»
  await user.click(await within(chat).findByRole('button', { name: 'Закреплено: Всем привет! — открыть' }))
  expect(within(hello).getByText('📌 закреплено')).toBeInTheDocument()
  const pinned = within(chat).getByRole('region', { name: 'Закреплённые сообщения' })
  await user.click(within(pinned).getByRole('button', { name: 'Открепить' }))
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Открепить' }))
  await waitForSlow(() => expect(calls).toContainEqual({ path: 'unpin 10' }))
  await waitForSlow(() => expect(within(chat).queryByRole('region', { name: 'Закреплённые сообщения' })).not.toBeInTheDocument())
})

test('ссылка в сообщении нажимается и открывается в новой вкладке', async () => {
  backend({ pinned: [] })
  server.use(http.get('*/api/community/channels/:id/messages', () => HttpResponse.json([msg(40, 'Таблица для переезда: https://tish.kg/web/import/tish-perenos.xlsx.')])))
  show()
  const chat = await screen.findByRole('region', { name: 'Канал «Общий»' })
  const link = await within(chat).findByRole('link', { name: 'tish.kg/web/import/tish-perenos.xlsx' })
  expect(link).toHaveAttribute('href', 'https://tish.kg/web/import/tish-perenos.xlsx')
  expect(link).toHaveAttribute('target', '_blank')
  expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'))
})

test('разбор текста: ссылки, хвостовая пунктуация, ролик только со своего сайта', () => {
  expect(splitMessage('Просто текст').pieces).toEqual([{ text: 'Просто текст' }])
  expect(splitMessage('См. (https://example.com/a?b=1), потом https://tish.kg/guide.').pieces).toEqual([
    { text: 'См. (' }, { link: 'https://example.com/a?b=1' }, { text: '), потом ' }, { link: 'https://tish.kg/guide' }, { text: '.' },
  ])
  const video = splitMessage(VIDEO_1)
  expect(video.videos).toEqual(['/video/01-pervyj-den.mp4'])
  expect(video.pieces).toEqual([{ text: '🎬 Видео 1 · Первый день в Tish\n\nРегистрация клиники и первая запись.' }])
  // Один и тот же ролик дважды — один плеер; только ссылка — текста нет вовсе
  expect(splitMessage('https://tish.kg/video/a.mp4 https://tish.kg/video/a.mp4')).toEqual({ pieces: [], videos: ['/video/a.mp4'] })
  // Ролик — только наш сервер (или адрес самого приложения) и только /video/*.mp4: чужое остаётся ссылкой
  expect(videoPath('https://tish.kg/video/02-zapis-pacienta.mp4')).toBe('/video/02-zapis-pacienta.mp4')
  expect(videoPath('https://crm.example.kg/video/x.mp4', 'crm.example.kg')).toBe('/video/x.mp4')
  expect(videoPath('https://evil.example/video/x.mp4', 'tish.kg')).toBeNull()
  expect(videoPath('https://tish.kg/video/../secret.mp4')).toBeNull()
  expect(videoPath('https://tish.kg/video/sub/x.mp4')).toBeNull()
  expect(videoPath('https://tish.kg/files/x.mp4')).toBeNull()
  expect(videoPath('javascript:alert(1)')).toBeNull()
  expect(splitMessage('https://evil.example/video/x.mp4').pieces).toEqual([{ link: 'https://evil.example/video/x.mp4' }])
})

test('название закреплённого — первая непустая строка, длинная обрезается', () => {
  expect(pinTitle(msg(1, '\n  🎬 Видео 3 · Зубная карта  \n\nОписание'))).toBe('🎬 Видео 3 · Зубная карта')
  expect(pinTitle(msg(2, 'я'.repeat(120)))).toBe(`${'я'.repeat(89)}…`)
  expect(pinTitle(msg(3, '', { text: undefined }))).toBe('Сообщение')
})

test('«Помощь» → «Обучающие видео»: открывается «Новости Tish» с раскрытым закреплённым; выбрал другой канал — просьба снята', async () => {
  const user = userEvent.setup()
  backend({ pinned: [msg(30, VIDEO_1, { platform: true, channelId: 3 })] })
  server.use(http.get('*/api/community/channels', () => HttpResponse.json([
    ...channels, { id: 3, slug: 'news', title: 'Новости Tish', about: 'Обновления программы', emoji: '📣', teamOnly: true, unread: 0 },
  ])))
  openChannel('news', true)
  expect(window.location.hash).toBe('#/community')
  show()
  const chat = await screen.findByRole('region', { name: 'Канал «Новости Tish»' })
  // Список закреплённого раскрыт сразу, единственное сообщение — тоже
  const pinned = await within(chat).findByRole('region', { name: 'Закреплённые сообщения' })
  expect(within(pinned).getByRole('button', { name: '🎬 Видео 1 · Первый день в Tish' })).toBeInTheDocument()
  // Сам выбрал «Общий» — дальше раздел ведёт себя как обычно
  await user.click(within(screen.getByRole('navigation', { name: 'Каналы' })).getByRole('button', { name: /^Общий/ }))
  expect(await screen.findByRole('region', { name: 'Канал «Общий»' })).toBeInTheDocument()
  expect(peekChannelRequest()).toBeNull()
  window.location.hash = ''
})
