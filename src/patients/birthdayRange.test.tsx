import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { addDays, todayIn } from '../lib/time'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { monthsAhead, whenText } from './birthdaysModel'

type Day = Schemas['BirthdaysDay']

const today = todayIn()

function day(id: number, fullName: string, days: number, age: number, extra: Partial<Day> = {}): Day {
  return { patient: { id, fullName, phone: `99655500000${id}`, telegram: false }, date: addDays(today, days), age, days, giftUsed: false, ...extra }
}

/** Фальшивый бэкенд «Дней рождения»: сегодня — никого (или today), период — что вернёт range(from, to, limit). */
function backend(range: (from: string, to: string, limit: string | null) => Day[], todayItems: Schemas['BirthdaysRow'][] = []) {
  const asked: string[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', () => HttpResponse.json([])),
    http.get('*/api/birthdays/today', () => HttpResponse.json({ date: today, items: todayItems } satisfies Schemas['BirthdaysToday'])),
    http.get('*/api/birthdays', ({ request }) => {
      const q = new URL(request.url).searchParams
      const from = q.get('from')!, to = q.get('to')!
      asked.push(`${from}..${to}${q.get('limit') ? ` limit ${q.get('limit')}` : ''}`)
      return HttpResponse.json({ today, from, to, items: range(from, to, q.get('limit')) } satisfies Schemas['BirthdaysRange'])
    }),
  )
  return asked
}

async function openBirthdays() {
  window.location.hash = '#/patients/birthdays'
  renderApp()
  return screen.findByRole('region', { name: 'Дни рождения' })
}

test('когда: сегодня, «скоро · завтра», «скоро · через 3 дня» до 6 дней (как «Неделя»), дальше — «через 12 дней», прошедшие — «было … назад»', () => {
  expect(whenText(0)).toEqual({ text: 'сегодня', tone: 'today' })
  expect(whenText(1)).toEqual({ text: 'скоро · завтра', tone: 'soon' })
  expect(whenText(3).text).toBe('скоро · через 3 дня')
  // «Скоро» — до 6 дней, как «Неделя» (сегодня + 6): через 7 дней — уже не «скоро»
  expect(whenText(6)).toEqual({ text: 'скоро · через 6 дней', tone: 'soon' })
  expect(whenText(7)).toEqual({ text: 'через 7 дней', tone: 'later' })
  expect(whenText(8)).toEqual({ text: 'через 8 дней', tone: 'later' })
  expect(whenText(21).text).toBe('через 21 день')
  expect(whenText(-1).text).toBe('было вчера')
  expect(whenText(-5)).toEqual({ text: 'было 5 дней назад', tone: 'past' })
})

test('месяцы — текущий и 11 следующих, через Новый год', () => {
  expect(monthsAhead('2026-12-17')).toEqual(['2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06', '2027-07',
    '2027-08', '2027-09', '2027-10', '2027-11'])
  expect(monthsAhead('2027-01-31')[11]).toBe('2027-12')
})

test('«Сегодня» без именинников — ближайшие с бейджем «скоро» (5 штук, до 60 дней вперёд)', async () => {
  const asked = backend(() => [day(1, 'Тест Завтра', 1, 30), day(2, 'Тест Через три', 3, 41), day(3, 'Тест Через месяц', 25, 7)])
  const box = await openBirthdays()
  expect(await within(box).findByText('Сегодня именинников нет.')).toBeInTheDocument()
  const next = await within(box).findByRole('region', { name: 'Ближайшие дни рождения' })
  const rows = within(next).getAllByRole('listitem')
  expect(rows[0]).toHaveTextContent('Тест Завтра')
  expect(rows[0]).toHaveTextContent('исполнится 30')
  expect(rows[0]).toHaveTextContent('скоро · завтра')
  expect(rows[1]).toHaveTextContent('скоро · через 3 дня')
  expect(rows[2]).toHaveTextContent('через 25 дней')
  expect(rows[2]).not.toHaveTextContent('скоро')
  // Заранее не поздравляем: кнопок «Поздравить» у будущих нет
  expect(within(box).queryByRole('button', { name: /Поздравить/ })).toBeNull()
  expect(asked).toContain(`${addDays(today, 1)}..${addDays(today, 60)} limit 5`)
})

test('«Месяц»: по датам, прошедшие — «было N дней назад», сегодняшний — с «Поздравить»; другой месяц — пусто', async () => {
  const user = userEvent.setup()
  const thisMonth = today.slice(0, 7)
  const asked = backend((from) => from.startsWith(thisMonth)
    ? [day(1, 'Тест Было', -5, 36, { greetedAt: undefined }), day(2, 'Тест Сегодня', 0, 30), day(3, 'Тест Будет', 4, 12)]
    : [])
  const box = await openBirthdays()
  await user.click(await within(box).findByRole('button', { name: 'Месяц' }))
  expect(await within(box).findByText('было 5 дней назад')).toBeInTheDocument()
  expect(asked.some((a) => a.startsWith(`${thisMonth}-01..${thisMonth}-`))).toBe(true)
  const days = within(box).getAllByRole('heading', { level: 3 })
  expect(days).toHaveLength(3) // три разные даты — три заголовка
  expect(within(box).getByText(/исполнилось 36/)).toBeInTheDocument()
  expect(within(box).getByText('скоро · через 4 дня')).toBeInTheDocument()
  expect(within(box).getByRole('button', { name: 'Поздравить в WhatsApp: Тест Сегодня' })).toBeInTheDocument()
  expect(within(box).queryByRole('button', { name: /Поздравить .*: Тест Будет/ })).toBeNull()
  expect(within(box).queryByRole('button', { name: /Поздравить .*: Тест Было/ })).toBeNull()

  // Другой месяц из списка — там никого
  await user.click(within(box).getByRole('combobox', { name: 'Месяц' }))
  const next = monthsAhead(today)[1]!
  const [y, m] = next.split('-')
  const title = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', month: 'long' }).format(new Date(`${next}-01T00:00:00Z`))
  await user.click(await screen.findByRole('option', { name: new RegExp(`${title} ${y}`, 'i') }))
  expect(await within(box).findByText('В этом месяце именинников нет')).toBeInTheDocument()
  expect(asked.some((a) => a.startsWith(`${y}-${m}-01..`))).toBe(true)
})

test('«Неделя» — сегодня и 6 дней вперёд, пусто — «На этой неделе именинников нет»', async () => {
  const user = userEvent.setup()
  const asked = backend(() => [])
  const box = await openBirthdays()
  await user.click(await within(box).findByRole('button', { name: 'Неделя' }))
  expect(await within(box).findByText('На этой неделе именинников нет')).toBeInTheDocument()
  expect(asked).toContain(`${today}..${addDays(today, 6)}`)
})
