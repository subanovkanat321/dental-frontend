import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { vi } from 'vitest'

import type { Schemas } from '../api/client'
import { appointment, me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

// Анкета из карточки приёма: 2026-12-12 — строка «Отправить анкету» вручную, 2026-12-27 — предложение после «Подтвердил»
// (просьба владельца), заполнена — больше не предлагаем. Нужна ли она, решает сервер. Пациенты вымышленные; «сейчас» — полдень

type Need = Schemas['HomeSignsAnamnesisState']

const TEXT = 'Клиника просит заполнить анкету: https://tish.kg/s#x'

function backend(visit: Schemas['AppointmentView'], need: Need, who: Schemas['BookingViewsMe'] = me, opts: { botFails?: boolean } = {}) {
  const sent: { kind: string; bot: boolean }[] = []
  let state = need
  let asked = 0
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(
      Number(new URL(request.url).searchParams.get('doctorId')) === visit.doctorId ? [visit] : [])),
    http.get('*/api/appointments/by-patient/:id', () => HttpResponse.json([visit])),
    http.get('*/api/patients/:id/home-sign/anamnesis', () => { asked++; return HttpResponse.json(state) }),
    http.post('*/api/patients/:id/home-sign', async ({ request }) => {
      const body = await request.json() as { kind: string; bot: boolean }
      sent.push(body)
      if (body.bot && opts.botFails) return HttpResponse.json({ status: 409, code: 'not-delivered', detail: 'Пациента нет в боте' }, { status: 409 })
      state = { ...state, sentAt: new Date().toISOString() }
      return HttpResponse.json({ url: 'https://tish.kg/s#x', text: TEXT, expiresAt: '2026-12-19T06:00:00Z', sent: body.bot } satisfies Schemas['HomeSignsLink'])
    }),
  )
  return { sent, asked: () => asked }
}

async function openCard() {
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  return screen.getByRole('complementary', { name: 'Карточка приёма' })
}

const NEEDED: Need = { needed: true, old: false, bot: true, byPatient: false }
const later = (extra: Partial<Schemas['AppointmentView']> = {}) => appointment(10, 1, '16:00', 'Бакыт М.', extra)
const confirmed = (extra: Partial<Schemas['AppointmentView']> = {}) => later({ reply: 'CONFIRMED', ...extra })

test('подтвердил, а анкеты нет — предложение с одной кнопкой: в бот, потом «ждём ответ»', async () => {
  const { sent } = backend(confirmed(), NEEDED)
  const panel = await openCard()
  const offer = await within(panel).findByRole('region', { name: 'Анкета о здоровье' })
  expect(offer).toHaveTextContent('Отправить анкету о здоровье?')
  expect(within(panel).queryByText('Анкеты нет')).toBeNull()
  await userEvent.click(within(offer).getByRole('button', { name: 'Отправить в Telegram' }))
  expect(await within(panel).findByText('Анкета отправлена сегодня, ждём ответ')).toBeInTheDocument()
  expect(within(panel).queryByRole('region', { name: 'Анкета о здоровье' })).toBeNull()
  expect(sent).toEqual([expect.objectContaining({ kind: 'ANAMNESIS', bot: true })])
})

test('пациента нет в боте — та же кнопка открывает WhatsApp с готовым текстом', async () => {
  const opened = vi.spyOn(window, 'open').mockReturnValue(null)
  const visit = confirmed()
  const { sent } = backend({ ...visit, patient: { ...visit.patient, phone: '+996700111222' } }, { ...NEEDED, bot: false })
  const panel = await openCard()
  await userEvent.click(await within(panel).findByRole('button', { name: 'Отправить в WhatsApp' }))
  expect(await within(panel).findByText('Анкета отправлена сегодня, ждём ответ')).toBeInTheDocument()
  expect(sent).toEqual([expect.objectContaining({ kind: 'ANAMNESIS', bot: false })])
  expect(String(opened.mock.calls[0]?.[0])).toContain(encodeURIComponent(TEXT))
})

test('скопировали ссылку — предложение ушло, а «скопирован» остался в карточке', async () => {
  const user = userEvent.setup()
  const copied = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
  const { sent } = backend(confirmed(), NEEDED)
  const panel = await openCard()
  await user.click(await within(panel).findByRole('button', { name: 'Скопировать ссылку' }))
  expect(await within(panel).findByRole('status')).toHaveTextContent('Текст со ссылкой скопирован')
  expect(copied).toHaveBeenCalledWith(TEXT)
  expect(within(panel).queryByRole('region', { name: 'Анкета о здоровье' })).toBeNull()
  expect(sent).toEqual([expect.objectContaining({ kind: 'ANAMNESIS', bot: false })])
})

test('бот не доставил (заблокировал) — без второго нажатия WhatsApp', async () => {
  const opened = vi.spyOn(window, 'open').mockReturnValue(null)
  const visit = confirmed()
  const { sent } = backend({ ...visit, patient: { ...visit.patient, phone: '+996700111222' } }, NEEDED, me, { botFails: true })
  const panel = await openCard()
  await userEvent.click(await within(panel).findByRole('button', { name: 'Отправить в Telegram' }))
  expect(await within(panel).findByText('Анкета отправлена сегодня, ждём ответ')).toBeInTheDocument()
  expect(sent.map((s) => s.bot)).toEqual([true, false])
  expect(opened).toHaveBeenCalledTimes(1)
})

test('ещё не подтвердил — только тихая строка «Анкеты нет · Отправить анкету»', async () => {
  const { sent } = backend(later(), NEEDED)
  const panel = await openCard()
  expect(await within(panel).findByText('Анкеты нет')).toBeInTheDocument()
  expect(within(panel).queryByRole('region', { name: 'Анкета о здоровье' })).toBeNull()
  await userEvent.click(within(panel).getByRole('button', { name: 'Отправить анкету' }))
  expect(await within(panel).findByText('Анкета отправлена сегодня, ждём ответ')).toBeInTheDocument()
  expect(sent).toHaveLength(1)
})

test('записался онлайн, заявку приняли — предлагаем сразу; регистратуре тоже, без самой анкеты', async () => {
  backend(later({ source: 'WEB' }), NEEDED, { ...me, admin: false, reception: true, doctorId: undefined })
  const panel = await openCard()
  expect(await within(panel).findByRole('region', { name: 'Анкета о здоровье' })).toBeInTheDocument()
})

test('анкете больше года — тихая строка «Обновить анкету», даже если приём подтверждён', async () => {
  backend(confirmed(), { needed: false, old: true, bot: true, byPatient: false })
  const panel = await openCard()
  expect(await within(panel).findByText('Анкете больше года')).toBeInTheDocument()
  expect(within(panel).getByRole('button', { name: 'Обновить анкету' })).toBeInTheDocument()
  expect(within(panel).queryByRole('region', { name: 'Анкета о здоровье' })).toBeNull()
})

test('анкета заполнена — отправить не предлагаем; регистратуре видно только «заполнена», без ответов', async () => {
  const { asked } = backend(confirmed(), { needed: false, old: false, bot: true, filledAt: '2026-11-10T05:00:00Z', byPatient: true }, { ...me, admin: false, reception: true, doctorId: undefined })
  const panel = await openCard()
  await vi.waitUntil(() => asked() > 0)
  expect(await within(panel).findByRole('button', { name: /Бакыт М\./ })).toBeInTheDocument()
  expect(await within(panel).findByText(/^✓ Анкета заполнена .*, пациентом$/)).toBeInTheDocument()
  expect(within(panel).queryByText(/важного нет/)).toBeNull()
  expect(within(panel).queryByRole('button', { name: /анкету/ })).toBeNull()
})

test('врачу — «важного нет» и «Открыть» в медкарте', async () => {
  backend(confirmed(), { needed: false, old: false, bot: true, filledAt: '2026-11-10T05:00:00Z', byPatient: true })
  server.use(http.get('*/api/patients/:id/anamnesis', () => HttpResponse.json({ items: [], updatedAt: '2026-11-10T05:00:00Z', updatedBy: 'пациент, дома по ссылке' })))
  const panel = await openCard()
  const line = (await within(panel).findByText(/^✓ Анкета заполнена .*, пациентом$/)).closest('p')!
  expect(line).toHaveTextContent('важного нет')
  expect(within(line).getByRole('button', { name: 'Открыть' })).toBeInTheDocument()
})

test.each([
  ['заявку ещё не приняли', later({ status: 'REQUESTED' }), me],
  ['пациент уже пришёл', confirmed({ arrivedAt: '2026-11-11T05:50:00Z' }), me],
  ['приём прошёл', appointment(10, 1, '09:00', 'Бакыт М.', { reply: 'CONFIRMED' }), me],
  ['смотрит ассистент', confirmed(), { ...me, admin: false, doctorId: undefined, assistantOf: [1] }],
] as const)('%s — не предлагаем и сервер не спрашиваем', async (_, visit, who) => {
  const { asked } = backend(visit as Schemas['AppointmentView'], NEEDED, who as Schemas['BookingViewsMe'])
  const panel = await openCard()
  expect(await within(panel).findByRole('button', { name: /Бакыт М\./ })).toBeInTheDocument()
  await new Promise((r) => setTimeout(r, 50))
  expect(asked()).toBe(0)
  expect(within(panel).queryByRole('button', { name: /анкету/ })).toBeNull()
})
