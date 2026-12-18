import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { todayIn } from '../lib/time'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

const today: Schemas['BirthdaysToday'] = {
  date: todayIn(),
  promoCode: 'TESTBDAY',
  gift: 'скидка 10 %',
  items: [
    { patient: { id: 5, fullName: 'Тест Именинница', phone: '996555000005', telegram: false }, age: 30, giftUsed: false },
    { patient: { id: 6, fullName: 'Тест В боте', phone: '996555000006', telegram: true }, age: 41, giftUsed: false },
  ],
}

function backend() {
  const greets: { id: number; body: unknown }[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', () => HttpResponse.json([])),
    http.get('*/api/birthdays/today', () => HttpResponse.json(today)),
    http.post('*/api/birthdays/:id/greet', async ({ params, request }) => {
      const body = await request.json() as { channel: string; lang: string }
      greets.push({ id: Number(params.id), body })
      return HttpResponse.json({ lang: body.lang === 'KY' ? 'KY' : 'RU', text: body.channel === 'WHATSAPP' ? '🎂 Туулган күнүңүз менен! Саламатсызбы' : undefined, auto: false } satisfies Schemas['BirthdaysGreeting'])
    }),
  )
  return greets
}

beforeEach(() => {
  vi.stubGlobal('open', vi.fn())
  localStorage.clear()
})
afterEach(() => vi.unstubAllGlobals())

test('в «Расписании» плашки «🎂 Дни рождения» нет (2026-12-02) — она в «Пациентах»', async () => {
  backend()
  renderApp()
  await screen.findByRole('navigation', { name: 'Разделы' })
  // Именинники загружены (число у «Пациентов» в меню) — а в расписании их нет
  expect(await screen.findByLabelText(/Пациенты: новое — 2/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /день рождения/i })).toBeNull()
  expect(screen.queryByText(/Дни рождения:/)).toBeNull()
})

test('«Пациенты → Дни рождения · 2»: WhatsApp по-кыргызски и «Поздравить в бот»', async () => {
  const greets = backend()
  const user = userEvent.setup()
  window.location.hash = '#/patients/all'
  renderApp()
  const tabs = await screen.findByRole('navigation', { name: 'Подразделы: Пациенты' })
  const link = await within(tabs).findByRole('link', { name: 'Дни рождения · 2' })
  // Не поздравили — красное число (сегодня или никогда)
  expect(within(link).getByText('2')).not.toHaveClass('quiet')
  await user.click(link)
  const dialog = await screen.findByRole('region', { name: 'Дни рождения' })
  expect(dialog).toHaveTextContent('исполняется 30')
  expect(dialog).toHaveTextContent('TESTBDAY')
  await user.click(within(dialog).getByRole('button', { name: 'Кыргызча' }))
  await user.click(within(dialog).getByRole('button', { name: 'Поздравить в WhatsApp: Тест Именинница' }))
  expect(greets[0]).toEqual({ id: 5, body: { channel: 'WHATSAPP', lang: 'KY' } })
  const url = decodeURIComponent(String(vi.mocked(window.open).mock.calls[0]?.[0]))
  expect(url).toContain('996555000005')
  expect(url).toContain('Саламатсызбы')
  // Без бота — кнопки «в бот» нет; в боте — есть
  expect(within(dialog).queryByRole('button', { name: 'Поздравить в бот: Тест Именинница' })).toBeNull()
  await user.click(within(dialog).getByRole('button', { name: 'Поздравить в бот: Тест В боте' }))
  expect(greets[1]).toEqual({ id: 6, body: { channel: 'TELEGRAM', lang: 'KY' } })
})

test('всех поздравили — у «Дней рождения» числа нет; врачу (не регистратура и не руководитель) — тоже нет', async () => {
  backend()
  server.use(http.get('*/api/birthdays/today', () => HttpResponse.json({ ...today, items: today.items.map((r) => ({ ...r, greetedAt: new Date().toISOString(), greetedVia: 'WHATSAPP' as const })) })))
  window.location.hash = '#/patients/all'
  const { unmount } = renderApp()
  const tabs = await screen.findByRole('navigation', { name: 'Подразделы: Пациенты' })
  expect(await within(tabs).findByRole('link', { name: 'Дни рождения' })).toBeInTheDocument()
  unmount()

  backend()
  server.use(http.get('*/api/patient/me', () => HttpResponse.json({ ...me, admin: false })))
  window.location.hash = '#/patients/all'
  renderApp()
  const again = await screen.findByRole('navigation', { name: 'Подразделы: Пациенты' })
  expect(await within(again).findByRole('link', { name: 'Дни рождения' })).toBeInTheDocument()
  expect(within(again).queryByRole('link', { name: /Дни рождения · / })).toBeNull()
})

test('уведомление «🎂 Сегодня день рождения…» (?screen=birthdays) — «Пациенты → Дни рождения»', async () => {
  const { readDeepLink } = await import('../lib/deepLink')
  expect(readDeepLink('?screen=birthdays')).toMatchObject({ page: 'patients', tab: 'birthdays' })
})

test('возраст не отрывается от «исполнится» переносом строки', async () => {
  const { ageText } = await import('./birthdaysModel')
  expect(ageText(52, 3)).toBe('исполнится\u00a052')
  expect(ageText(30)).toBe('исполняется\u00a030')
})
