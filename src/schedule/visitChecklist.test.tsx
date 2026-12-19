import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { appointment, me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'

// Чек-лист приёма (V374): пункты «по данным» и свои, отметка за приёмом, подсказка после «Приём состоялся». Пациент вымышленный
type Appointment = Schemas['AppointmentView']
type View = Schemas['VisitChecklistsView']
type Item = Schemas['VisitChecklistsItem']

const ITEMS: Item[] = [
  { kind: 'AUTO', key: 'ANAMNESIS', title: 'Анамнез и аллергии проверены', checked: false, auto: false, note: 'анкета от 03.10.2026', listed: true },
  { kind: 'AUTO', key: 'CONSENT', title: 'Согласие подписано', checked: true, auto: true, note: 'подписано 12.11.2026', listed: true },
  { kind: 'AUTO', key: 'PHOTO', title: 'Снимок сделан', checked: false, auto: false, listed: true },
  { kind: 'MANUAL', key: 'Рекомендации выданы', title: 'Рекомендации выданы', checked: false, auto: false, listed: true },
]

function backend(start: Appointment) {
  let a = { ...start }
  let items = ITEMS.map((i) => ({ ...i }))
  const view = (): View => ({ items, editable: true, unchecked: items.filter((i) => !i.checked).length })
  const calls: string[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(new URL(request.url).searchParams.get('doctorId') === '1' ? [a] : [])),
    http.get('*/api/appointments/to-pay', () => HttpResponse.json([])),
    http.get('*/api/appointments/:id/checklist', () => HttpResponse.json(view())),
    http.put('*/api/appointments/:id/checklist', async ({ request }) => {
      const body = (await request.json()) as Schemas['VisitChecklistControllerCheck']
      calls.push(`${body.kind}:${body.key}:${body.checked}`)
      items = items.map((i) => i.kind === body.kind && i.key === body.key ? { ...i, checked: Boolean(body.checked) } : i)
      return HttpResponse.json(view())
    }),
    http.post('*/api/appointments/:id/status', async ({ request }) => {
      const body = (await request.json()) as Schemas['AppointmentRequestsChangeStatus']
      calls.push(`status:${body.status}`)
      a = { ...a, status: body.status, version: a.version + 1 }
      return HttpResponse.json(a)
    }),
  )
  return calls
}

async function openCard(name: string) {
  await userEvent.click(await screen.findByRole('button', { name: new RegExp(name) }))
  return screen.getByRole('complementary', { name: 'Карточка приёма' })
}

test('свёрнут в строку «осталось: …»; «по данным» — статус ✓/○ с подсказкой, свой пункт — галочкой', async () => {
  sessionStorage.clear(); sessionStorage.setItem('tish.appOpened', '1')
  const calls = backend(appointment(31, 1, '00:00', 'Вымышленный Ч.', { arrivedAt: new Date().toISOString() }))
  renderApp()
  const card = await openCard('Вымышленный Ч\\.')
  const block = await within(card).findByRole('region', { name: 'Чек-лист приёма' })
  const head = within(block).getByRole('button', { name: /Чек-лист приёма/ })
  // Свёрнут по умолчанию: одна строка с тем, что осталось (коротко, до двух и «+N»)
  expect(head).toHaveAttribute('aria-expanded', 'false')
  expect(head).toHaveTextContent('осталось: анкета, снимок +1')
  expect(within(block).queryByRole('checkbox')).not.toBeInTheDocument()

  await userEvent.click(head)
  expect(sessionStorage.getItem('dental.checklistOpen')).toBe('1')
  expect(block).toHaveTextContent('Tish отмечает сам')
  // Пункты «по данным» — не галочки: ✓ есть / ○ пока нет и откуда
  expect(within(block).queryByRole('checkbox', { name: /Согласие подписано/ })).not.toBeInTheDocument()
  expect(block).toHaveTextContent('Согласие подписано — да')
  expect(block).toHaveTextContent('подписано 12.11.2026')
  expect(block).toHaveTextContent('анкета от 03.10.2026')
  // Отмечен по данным — руками не снять; не отмечен — можно «отметить вручную» (бумажное согласие), как раньше
  expect(within(block).queryByRole('button', { name: /Снять отметку: Согласие/ })).not.toBeInTheDocument()
  await userEvent.click(within(block).getByRole('button', { name: 'Отметить вручную: Снимок сделан' }))
  await waitFor(() => expect(calls).toContain('AUTO:PHOTO:true'))
  expect(await within(block).findByRole('button', { name: 'Снять отметку: Снимок сделан' })).toBeInTheDocument()

  await userEvent.click(within(block).getByRole('checkbox', { name: /Рекомендации выданы/ }))
  await waitFor(() => expect(within(block).getByRole('checkbox', { name: /Рекомендации выданы/ })).toBeChecked())
  expect(calls).toContain('MANUAL:Рекомендации выданы:true')
  expect(head).toHaveTextContent('осталось: анкета')
})

test('всё отмечено — «✓ Чек-лист пройден»; раскрытый раз — раскрыт и дальше в этой вкладке', async () => {
  sessionStorage.setItem('dental.checklistOpen', '1')
  backend(appointment(34, 1, '00:00', 'Вымышленный Ж.', { arrivedAt: new Date().toISOString() }))
  server.use(http.get('*/api/appointments/:id/checklist', () => HttpResponse.json({
    items: ITEMS.filter((i) => i.kind === 'AUTO').map((i) => ({ ...i, checked: true, auto: true })), editable: true, unchecked: 0,
  } satisfies View)))
  renderApp()
  const card = await openCard('Вымышленный Ж\\.')
  const block = await within(card).findByRole('region', { name: 'Чек-лист приёма' })
  const head = within(block).getByRole('button', { name: /Чек-лист пройден/ })
  expect(head).toHaveTextContent('✓ Чек-лист пройден')
  expect(head).not.toHaveTextContent('осталось')
  expect(head).toHaveAttribute('aria-expanded', 'true')
  sessionStorage.clear(); sessionStorage.setItem('tish.appOpened', '1')
})

test('«Приём состоялся» с неотмеченными пунктами проходит — только подсказка, что не отмечено', async () => {
  const calls = backend(appointment(32, 1, '00:00', 'Вымышленный Д.', { arrivedAt: new Date().toISOString() }))
  renderApp()
  const card = await openCard('Вымышленный Д\\.')
  await within(card).findByRole('region', { name: 'Чек-лист приёма' })
  await userEvent.click(within(card).getByRole('button', { name: 'Приём состоялся' }))
  await waitForSlow(() => expect(calls).toContain('status:DONE'))
  expect(await within(card).findByText(/В чек-листе не отмечено: Анамнез и аллергии проверены, Снимок сделан, Рекомендации выданы/)).toBeInTheDocument()
  // Никаких вопросов «точно?» — статус ушёл сразу
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('клиника не включила чек-лист (V410) или убрала все пункты — блока нет', async () => {
  backend(appointment(33, 1, '00:00', 'Вымышленный Е.', { arrivedAt: new Date().toISOString() }))
  server.use(http.get('*/api/appointments/:id/checklist', () => HttpResponse.json({ items: [], editable: true, unchecked: 0 } satisfies View)))
  renderApp()
  const card = await openCard('Вымышленный Е\\.')
  await within(card).findByRole('button', { name: 'Приём состоялся' })
  expect(within(card).queryByRole('region', { name: 'Чек-лист приёма' })).not.toBeInTheDocument()
})
