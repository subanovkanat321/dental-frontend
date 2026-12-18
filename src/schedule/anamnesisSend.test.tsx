import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { appointment, me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

// «📲 Отправить анкету» из карточки приёма (2026-12-12): вручную, у принятой будущей записи, пока анкеты нет или она
// старше года. Тот же «Заполнить дома», что в медкарте. Пациенты вымышленные; «сейчас» в тестах — полдень

const DAY = 24 * 3600_000
const items: Schemas['AnamnesisItem'][] = [{ questionId: 1, section: 'QUESTION', kind: 'CHECK_TEXT', title: 'Аллергия?', alert: true, yes: false }]

function backend(visit: Schemas['AppointmentView'], anamnesis: Schemas['AnamnesisView'], who: Schemas['BookingViewsMe'] = me) {
  const sent: { kind: string; bot: boolean }[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(
      Number(new URL(request.url).searchParams.get('doctorId')) === visit.doctorId ? [visit] : [])),
    http.get('*/api/appointments/by-patient/:id', () => HttpResponse.json([visit])),
    http.get('*/api/patients/:id/anamnesis', () => HttpResponse.json(anamnesis)),
    http.post('*/api/patients/:id/home-sign', async ({ request }) => {
      sent.push(await request.json() as { kind: string; bot: boolean })
      return HttpResponse.json({ url: 'https://tish.kg/s#x', text: 'Клиника просит заполнить анкету: https://tish.kg/s#x',
        expiresAt: '2026-12-19T06:00:00Z', sent: true } satisfies Schemas['HomeSignsLink'])
    }),
  )
  return sent
}

async function openCard() {
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  return screen.getByRole('complementary', { name: 'Карточка приёма' })
}

const later = (extra: Partial<Schemas['AppointmentView']> = {}) => appointment(10, 1, '16:00', 'Бакыт М.', extra)

test('анкеты нет — «Анкеты нет · 📲 Отправить анкету»: та же ссылка «Заполнить дома», в бот пациенту', async () => {
  const sent = backend(later(), { items })
  const panel = await openCard()
  expect(await within(panel).findByText('Анкеты нет')).toBeInTheDocument()
  await userEvent.click(within(panel).getByRole('button', { name: '📲 Отправить анкету' }))
  const sheet = within(panel).getByRole('group', { name: 'Отправить анкету пациенту' })
  await userEvent.click(within(sheet).getByRole('button', { name: 'Пациенту через бот' }))
  expect(await within(sheet).findByRole('status')).toHaveTextContent('Ссылка ушла пациенту в бот')
  expect(sent).toEqual([expect.objectContaining({ kind: 'ANAMNESIS', bot: true })])
})

test('анкета старше года — «Анкета старше года»; свежая — строки нет', async () => {
  backend(later(), { items, updatedAt: new Date(Date.now() - 400 * DAY).toISOString() })
  const panel = await openCard()
  expect(await within(panel).findByText('Анкета старше года')).toBeInTheDocument()
  expect(within(panel).getByRole('button', { name: '📲 Отправить анкету' })).toBeInTheDocument()
})

test('анкета заполнена в этом году — отправлять нечего', async () => {
  backend(later(), { items, updatedAt: new Date(Date.now() - 30 * DAY).toISOString() })
  const panel = await openCard()
  expect(await within(panel).findByRole('button', { name: /Бакыт М\./ })).toBeInTheDocument()
  await new Promise((r) => setTimeout(r, 50))
  expect(within(panel).queryByRole('button', { name: '📲 Отправить анкету' })).toBeNull()
})

test('заявку ещё не приняли, приём прошёл или смотрит ассистент — строки нет, сама ничего не уходит', async () => {
  const sent = backend(later({ status: 'REQUESTED' }), { items })
  const panel = await openCard()
  expect(await within(panel).findByRole('button', { name: /Бакыт М\./ })).toBeInTheDocument()
  await new Promise((r) => setTimeout(r, 50))
  expect(within(panel).queryByRole('button', { name: '📲 Отправить анкету' })).toBeNull()
  expect(sent).toEqual([])
})

test('прошедший приём — строки нет', async () => {
  backend(appointment(10, 1, '09:00', 'Бакыт М.'), { items })
  const panel = await openCard()
  expect(await within(panel).findByRole('button', { name: /Бакыт М\./ })).toBeInTheDocument()
  await new Promise((r) => setTimeout(r, 50))
  expect(within(panel).queryByRole('button', { name: '📲 Отправить анкету' })).toBeNull()
})

test('ассистент врача видит анкету, но не отправляет (как в медкарте)', async () => {
  backend(later(), { items }, { ...me, admin: false, doctorId: undefined, assistantOf: [1] })
  const panel = await openCard()
  expect(await within(panel).findByRole('button', { name: /Бакыт М\./ })).toBeInTheDocument()
  await new Promise((r) => setTimeout(r, 50))
  expect(within(panel).queryByRole('button', { name: '📲 Отправить анкету' })).toBeNull()
})
