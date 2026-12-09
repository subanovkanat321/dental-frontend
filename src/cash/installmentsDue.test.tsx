import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me } from '../test/fixtures'
import { server } from '../test/server'
import { InstallmentsDue } from './InstallmentsDue'
import { installmentText } from './installmentText'

type Board = Schemas['InstallmentDuesBoard']

/** «Платежи по рассрочке»: просрочили и ближайшие, «Оплачено» одним нажатием и «Вернуть», напоминание ботом. Пациенты вымышленные. */
const late: Schemas['InstallmentDuesDue'] = {
  patientId: 7, fullName: 'Айгуль Т.', installmentId: 70, dueOn: '2026-12-04', amountSom: 25_000, overdue: true, daysLate: 5, daysLeft: 0,
  overdueSom: 25_000, contactPhone: '996700000001', telegram: true, remindedAt: '2026-12-03T06:00:00Z',
}
const soon: Schemas['InstallmentDuesDue'] = {
  patientId: 8, fullName: 'Бакыт С.', installmentId: 80, dueOn: '2026-12-10', amountSom: 40_000, overdue: false, daysLate: 0, daysLeft: 1,
  overdueSom: 0, contactPhone: '996700000002', telegram: false,
}
const board: Board = { rows: [late, soon], overdueCount: 1, overdueSom: 25_000, remindersOn: false }
const reception: Schemas['BookingViewsMe'] = { ...me, admin: false, reception: true, doctorId: undefined }

test('регистратура: просрочили и ближайшие; «Оплачено» — строка уходит, «Вернуть» — назад', async () => {
  const marks: unknown[] = []
  server.use(
    http.get('*/api/plans/installments/due', () => HttpResponse.json(board)),
    http.put('*/api/plans/installments/:id/paid', async ({ params, request }) => {
      const body = (await request.json()) as { paid: boolean }
      marks.push([params.id, body.paid])
      return HttpResponse.json(body.paid ? { ...board, rows: [soon], overdueCount: 0, overdueSom: 0 } : board)
    }),
  )
  const opened: number[] = []
  render(<QueryClientProvider client={new QueryClient()}>
    <InstallmentsDue me={reception} enabled onOpenPatient={(id) => opened.push(id)} />
  </QueryClientProvider>)
  const box = await screen.findByRole('region', { name: 'Платежи по рассрочке' })
  expect(box).toHaveTextContent(/Просрочили: 1 · 25\s000 сом/)
  const lateList = within(box).getByRole('list', { name: 'Просрочили' })
  expect(lateList).toHaveTextContent(/Айгуль Т\.Просрочен 5 дн\.платёж 04\.12 · бот напомнили 03\.12/)
  expect(within(box).getByRole('list', { name: 'В ближайшие 7 дней' })).toHaveTextContent(/Бакыт С\..*платёж 10\.12, завтра/)
  expect(box).toHaveTextContent('Бот о платежах не напоминает — включает руководитель.')

  await userEvent.click(within(lateList).getByRole('button', { name: /^Оплачено: Айгуль Т\./ }))
  expect(marks).toEqual([['70', true]])
  expect(await within(box).findByRole('status')).toHaveTextContent('Отмечено «оплачено»: Айгуль Т.')
  expect(within(box).queryByRole('list', { name: 'Просрочили' })).not.toBeInTheDocument()
  await userEvent.click(within(box).getByRole('button', { name: 'Вернуть' }))
  expect(marks).toEqual([['70', true], ['70', false]])
  expect(await within(box).findByRole('list', { name: 'Просрочили' })).toBeInTheDocument()

  await userEvent.click(within(box).getByRole('button', { name: 'Айгуль Т.' }))
  expect(opened).toEqual([7])
})

test('руководитель включает напоминание ботом прямо в блоке', async () => {
  const puts: unknown[] = []
  server.use(
    http.get('*/api/plans/installments/due', () => HttpResponse.json(board)),
    http.put('*/api/clinic/auto-reminders', async ({ request }) => {
      const body = await request.json()
      puts.push(body)
      return HttpResponse.json({ enabled: true, hour: 18, minute: 0, hours: [12, 15, 18], prepTip: true, aftercareTips: false, twoDays: false, anamnesis: false,
        installmentReminders: true })
    }),
  )
  render(<QueryClientProvider client={new QueryClient()}><InstallmentsDue me={me} enabled /></QueryClientProvider>)
  const toggle = await screen.findByRole('switch', { name: 'Бот напоминает накануне платежа' })
  expect(toggle).not.toBeChecked()
  await userEvent.click(toggle)
  expect(puts).toEqual([{ enabled: true, installmentReminders: true }])
})

test('пусто или нет прав — блока нет', async () => {
  server.use(http.get('*/api/plans/installments/due', () => HttpResponse.json({ rows: [], overdueCount: 0, overdueSom: 0, remindersOn: false })))
  render(<QueryClientProvider client={new QueryClient()}><InstallmentsDue me={reception} enabled /></QueryClientProvider>)
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.queryByRole('region', { name: 'Платежи по рассрочке' })).not.toBeInTheDocument()
})

test('текст в WhatsApp — только сумма и дата', () => {
  expect(installmentText(late, 'Улыбка')).toBe('Здравствуйте, Айгуль Т.! Это Улыбка. Напоминаем о платеже по графику оплаты: 25 000 сом, срок был 04.12.\n\n'
    + 'Если уже оплатили — спасибо, просто не обращайте внимания 🙏')
})
