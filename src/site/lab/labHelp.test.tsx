import { http, HttpResponse } from 'msw'
import { screen, waitFor, within } from '@testing-library/react'

import type { Schemas } from '../../api/client'
import { fakeLab, openLab, warmLab } from '../../test/lab'
import { server } from '../../test/server'

type Question = Schemas['LabHelpDeskQuestion']
type Talk = Schemas['LabHelpDeskTalk']

const question = (over: Partial<Question> = {}): Question => ({ id: 5, status: 'OPEN', preview: 'Не вижу новый заказ', updatedAt: '2026-11-11T05:00:00Z', ...over })
const line = (id: number, over: Partial<Talk['lines'][number]> = {}): Talk['lines'][number] => ({ id, team: false, text: `Строка ${id}`, hasImage: false, at: '2026-11-11T05:00:00Z', ...over })

/** Обращения лаборатории на «сервере»: talk меняет тест, отправленное — в sent. */
function helpDesk(talk: Talk | null = null) {
  const desk = { talk, sent: [] as string[] }
  const post = async (request: Request) => {
    const { text } = await request.json() as { text: string }
    desk.sent.push(text)
    desk.talk = { question: desk.talk?.question ?? question({ preview: text }), lines: [...(desk.talk?.lines ?? []), line(100 + desk.sent.length, { text })] }
    return HttpResponse.json(desk.talk)
  }
  server.use(
    http.get('*/web/l/help/questions', () => HttpResponse.json(desk.talk ? [desk.talk.question] : [])),
    http.get('*/web/l/help/questions/:id', () => desk.talk ? HttpResponse.json(desk.talk) : HttpResponse.json({ status: 404 }, { status: 404 })),
    http.post('*/web/l/help/questions', ({ request }) => post(request)),
    http.post('*/web/l/help/questions/:id/messages', ({ request }) => post(request)),
  )
  return desk
}

beforeAll(warmLab, 60_000)

test('вопрос команде Tish — прямо в кабинете: отправили и сразу видна переписка; WhatsApp здесь нет', async () => {
  fakeLab()
  const desk = helpDesk()
  const { user } = openLab('#/help')
  const field = await screen.findByRole('textbox', { name: 'Ваш вопрос' })
  expect(screen.getByRole('button', { name: 'Отправить' })).toBeDisabled()
  expect(screen.queryByRole('link', { name: /WhatsApp/ })).toBeNull()
  await user.type(field, '  Не вижу новый заказ ')
  await user.click(screen.getByRole('button', { name: 'Отправить' }))
  const feed = within(await screen.findByRole('list', { name: 'Сообщения' }))
  expect(feed.getByText('Не вижу новый заказ')).toBeInTheDocument()
  expect(window.location.hash).toBe('#/help/5')
  expect(desk.sent).toEqual(['Не вижу новый заказ'])
  // Дописать — туда же
  await user.type(screen.getByRole('textbox', { name: 'Ваш вопрос' }), 'Клиника — Проба')
  await user.click(screen.getByRole('button', { name: 'Отправить' }))
  expect(await feed.findByText('Клиника — Проба')).toBeInTheDocument()
  expect(desk.sent).toHaveLength(2)
})

test('ответ подписан «Команда Tish»; закрытое обращение — без поля, новый вопрос — новым обращением', async () => {
  fakeLab()
  helpDesk({ question: question({ status: 'CLOSED' }), lines: [line(1), line(2, { team: true, text: 'Обновите страницу' })] })
  const { user } = openLab('#/help')
  const mine = within(await screen.findByRole('region', { name: /Ваши обращения/ }))
  expect(mine.getByText('Закрыто')).toBeInTheDocument()
  await user.click(mine.getByRole('link', { name: /Не вижу новый заказ/ }))
  const feed = within(await screen.findByRole('list', { name: 'Сообщения' }))
  expect(feed.getByText('Обновите страницу').closest('li')).toHaveTextContent('Команда Tish')
  expect(screen.queryByRole('textbox')).toBeNull()
  expect(screen.getByText(/Обращение закрыто/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Написать команде Tish' })).toHaveAttribute('href', '#/help')
})

test('не отправилось — причина словами, текст остаётся', async () => {
  fakeLab()
  helpDesk()
  server.use(http.post('*/web/l/help/questions', () => HttpResponse.json({ status: 429, detail: 'Слишком много сообщений — подождите немного' }, { status: 429 })))
  const { user } = openLab('#/help')
  await user.type(await screen.findByRole('textbox', { name: 'Ваш вопрос' }), 'Проба')
  await user.click(screen.getByRole('button', { name: 'Отправить' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Слишком много сообщений')
  expect(screen.getByRole('textbox', { name: 'Ваш вопрос' })).toHaveValue('Проба')
})

test('команда Tish в чужом кабинете пишет не здесь, а отвечает в «Платформе»', async () => {
  fakeLab({ cabinet: { support: true } })
  openLab('#/help')
  expect(await screen.findByRole('link', { name: 'Открыть обращения' })).toHaveAttribute('href', '/#/platform/tickets')
  await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull())
})
