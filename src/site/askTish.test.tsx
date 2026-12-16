import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { server } from '../test/server'
import { AskTish } from './AskTish'

test('«Вопрос о Tish?»: пример — ответ ИИ; второй вопрос с прошлой репликой и заголовком сайта; join — кнопка заявки', async () => {
  const bodies: unknown[] = []
  const headers: (string | null)[] = []
  server.use(http.post('*/web/ask-tish', async ({ request }) => {
    bodies.push(await request.json())
    headers.push(request.headers.get('X-Dental-Web'))
    return HttpResponse.json(bodies.length === 1
      ? { text: 'Tish ведёт расписание, медкарту, кассу и склад.', join: false, ai: true }
      : { text: 'Оставьте заявку — команда всё покажет.', join: true, ai: true })
  }))
  render(<AskTish />)
  await userEvent.click(screen.getByRole('button', { name: '💬 Вопрос о Tish?' }))
  const chat = screen.getByRole('dialog', { name: 'Вопрос о Tish' })
  await userEvent.click(within(chat).getByRole('button', { name: 'Что умеет Tish?' }))
  expect(await within(chat).findByText('Tish ведёт расписание, медкарту, кассу и склад.')).toBeInTheDocument()
  expect(within(chat).queryByRole('link', { name: 'Подключить клинику' })).not.toBeInTheDocument()

  await userEvent.type(within(chat).getByRole('textbox', { name: 'Ваш вопрос' }), 'Как подключиться?')
  await userEvent.click(within(chat).getByRole('button', { name: 'Спросить' }))
  expect(await within(chat).findByRole('link', { name: 'Подключить клинику' })).toHaveAttribute('href', '/join')
  expect(bodies[1]).toEqual({ text: 'Как подключиться?', history: [{ question: 'Что умеет Tish?', answer: 'Tish ведёт расписание, медкарту, кассу и склад.' }] })
  expect(headers).toEqual(['1', '1'])
})

test('лимит или ошибка — текст сервера в чате и кнопка заявки', async () => {
  server.use(http.post('*/web/ask-tish', () => HttpResponse.json({ detail: 'Много вопросов за сегодня — напишите нам в WhatsApp, ответим лично' }, { status: 409 })))
  render(<AskTish />)
  await userEvent.click(screen.getByRole('button', { name: '💬 Вопрос о Tish?' }))
  const chat = screen.getByRole('dialog', { name: 'Вопрос о Tish' })
  await userEvent.click(within(chat).getByRole('button', { name: 'Как подключиться?' }))
  expect(await within(chat).findByText(/Много вопросов за сегодня/)).toBeInTheDocument()
  expect(within(chat).getByRole('link', { name: 'Подключить клинику' })).toBeInTheDocument()
})

test('/about: Тишка вместо пилюли — кружок «Вопрос о Tish?» открывает тот же чат, закрывается кнопкой «Закрыть»', async () => {
  render(<AskTish raised mascot />)
  await userEvent.click(screen.getByRole('button', { name: 'Вопрос о Tish?' }))
  const chat = screen.getByRole('dialog', { name: 'Вопрос о Tish' })
  expect(within(chat).getByRole('button', { name: 'Что умеет Tish?' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Закрыть', expanded: true }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Вопрос о Tish?' })).toBeInTheDocument()
})
