import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import type { ReactNode } from 'react'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { ConfirmHost } from '../layout/Confirm'
import { choose } from '../test/select'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { PatientWarranties } from './PatientWarranties'
import { ToothWarrantyLine, WarrantyHint } from './WarrantyHint'
import { WarrantyTalonPaper } from './WarrantyTalon'
import { dayText, leftText, termChoices, termText } from './text'

type Warranty = Schemas['WarrantyView']

// Пациенты, врачи и работы вымышленные. «Сейчас» в тестах — 2026-11-11 по Бишкеку (test/now.ts)
const w = (id: number, extra: Partial<Warranty> = {}): Warranty => ({
  id, appointmentId: 100 + id, serviceName: 'Пломба световая', tooth: 36, doctorId: 7, doctorName: 'Врач Гарантийный', months: 12,
  startsOn: '2026-03-12', endsOn: '2027-03-12', status: 'ACTIVE', daysLeft: 121, claims: [], canVoid: false, canRestore: false, ...extra,
})

function show(ui: ReactNode) {
  return render(<QueryClientProvider client={createQueryClient()}><ConfirmHost />{ui}</QueryClientProvider>)
}

const PATIENT = { id: 5, fullName: 'Асель Вымышленная' }

test('срок и остаток словами: годы, месяцы, дни', () => {
  expect([12, 24, 60, 6, 18].map(termText)).toEqual(['1 год', '2 года', '5 лет', '6 мес.', '1 год 6 мес.'])
  expect([0, 1, 22, 45, 121, 500].map(leftText)).toEqual(['сегодня последний день', 'ещё 1 день', 'ещё 22 дня', 'ещё 45 дней', 'ещё 3 мес.', 'ещё 1 год 4 мес.'])
  expect(dayText('2027-03-12')).toBe('12.03.2027')
  // Срок не из списка (задан через API) в выборе не пропадает
  expect(termChoices(7)).toContain(7)
  expect(termChoices(12)).toEqual(termChoices(null))
})

test('карточка пациента: действующие — на виду с датой и остатком, прошлые — свёрнуты, с причиной аннулирования', async () => {
  server.use(http.get('*/api/patients/5/warranties', () => HttpResponse.json([
    w(1),
    w(2, { serviceName: 'Коронка циркониевая', tooth: 46, months: 24, startsOn: '2024-11-30', endsOn: '2026-11-30', daysLeft: 19 }),
    w(3, { serviceName: 'Профгигиена', tooth: undefined, months: 3, startsOn: '2026-02-01', endsOn: '2026-05-01', status: 'EXPIRED', daysLeft: undefined }),
    w(4, { serviceName: 'Винир', tooth: 11, status: 'VOID', daysLeft: undefined, voidReason: 'Травма', voidedAt: '2026-10-01T05:00:00Z',
      voidedBy: 'Айбек Руководитель' }),
  ] satisfies Warranty[])))
  const user = userEvent.setup()
  show(<PatientWarranties patient={PATIENT} />)

  const block = await screen.findByRole('region', { name: 'Гарантии пациента' })
  expect(within(block).getByRole('heading', { name: 'Гарантии 2 действуют' })).toBeInTheDocument()
  const rows = within(block).getAllByRole('listitem')
  expect(rows).toHaveLength(2)
  expect(rows[0]).toHaveTextContent('Пломба световая · зуб 36')
  expect(rows[0]).toHaveTextContent('до 12.03.2027')
  expect(rows[0]).toHaveTextContent('ещё 3 мес. · работа 12.03.2026 · Врач Гарантийный · гарантия 1 год')
  expect(rows[0]).toHaveAttribute('data-tone', 'ok')
  // Меньше месяца до конца — жёлтая: пациента стоит позвать до конца срока
  expect(rows[1]).toHaveTextContent('Коронка циркониевая · зуб 46')
  expect(rows[1]).toHaveTextContent('ещё 19 дней')
  expect(rows[1]).toHaveAttribute('data-tone', 'soon')
  // Прав на аннулирование сервер не дал — «⋯» у строки нет
  expect(within(block).queryByRole('button', { name: /Действия с гарантией/ })).toBeNull()

  expect(within(block).queryByText('Профгигиена')).toBeNull()
  await user.click(within(block).getByRole('button', { name: /Истёкшие и аннулированные/ }))
  const past = within(block).getByRole('region', { name: 'Истёкшие и аннулированные гарантии' })
  expect(past).toHaveTextContent('Профгигиена')
  expect(past).toHaveTextContent('истекла 01.05.2026')
  expect(past).toHaveTextContent('аннулирована')
  expect(past).toHaveTextContent('Причина: Травма · 01.10.2026 · Айбек Руководитель')
  // По истёкшей и аннулированной обращение не записать
  expect(within(past).queryByRole('button', { name: '＋ Обратился по гарантии' })).toBeNull()
})

test('гарантий нет — блока в карточке нет; только прошлые — одна свёрнутая строка «Гарантии»', async () => {
  let asked = 0
  server.use(http.get('*/api/patients/5/warranties', () => { asked++; return HttpResponse.json([]) }))
  const first = show(<PatientWarranties patient={PATIENT} />)
  await waitForSlow(() => expect(asked).toBe(1))
  expect(screen.queryByRole('region', { name: 'Гарантии пациента' })).toBeNull()
  first.unmount()

  server.use(http.get('*/api/patients/5/warranties', () => HttpResponse.json([w(3, { status: 'EXPIRED', endsOn: '2026-05-01', daysLeft: undefined })])))
  show(<PatientWarranties patient={PATIENT} />)
  const block = await screen.findByRole('region', { name: 'Гарантии пациента' })
  expect(within(block).getByRole('button', { name: /Гарантии/ })).toHaveTextContent('действующих нет · прошлых 1')
  expect(within(block).queryByRole('button', { name: '🖨 Талон' })).toBeNull()
})

test('«＋ Обратился по гарантии»: день — сегодня, заметка и приём уходят на сервер, обращение появляется под работой и удаляется', async () => {
  let list = [w(1)]
  const sent: Schemas['WarrantyControllerClaimRequest'][] = []
  server.use(
    http.get('*/api/patients/5/warranties', () => HttpResponse.json(list)),
    http.post('*/api/patients/5/warranties/1/claims', async ({ request }) => {
      const body = (await request.json()) as Schemas['WarrantyControllerClaimRequest']
      sent.push(body)
      list = [w(1, { claims: [{ id: 9, claimedOn: body.claimedOn!, note: body.note ?? '', appointmentId: body.appointmentId, by: 'Жылдыз Регистратор', canDelete: true }] })]
      return HttpResponse.json(list[0])
    }),
    http.delete('*/api/patients/5/warranties/1/claims/9', () => {
      list = [w(1)]
      return HttpResponse.json(list[0])
    }),
  )
  const user = userEvent.setup()
  show(<PatientWarranties patient={PATIENT} visits={[
    { id: 300, startAt: '2026-11-10T05:00:00Z', label: 'Осмотр' },
    { id: 101, startAt: '2026-03-12T05:00:00Z', label: 'Пломба световая' },
    { id: 250, startAt: '2026-01-10T05:00:00Z', label: 'Профгигиена' },
  ]} />)

  await user.click(await screen.findByRole('button', { name: '＋ Обратился по гарантии' }))
  const sheet = await screen.findByRole('dialog', { name: 'Обращение по гарантии' })
  expect(sheet).toHaveTextContent('Пломба световая · зуб 36 · гарантия до 12.03.2027')
  await user.type(within(sheet).getByLabelText('Что случилось и что сделали'), 'Выпала пломба — поставили заново')
  // Приём самой работы (101) и приём до неё (250) не предлагаются — только визиты после работы
  await choose(within(sheet).getByLabelText('Приём, на котором разобрали'), 'Осмотр')
  await user.click(within(sheet).getByRole('button', { name: 'Записать обращение' }))

  await waitForSlow(() => expect(sent).toEqual([{ claimedOn: '2026-11-11', note: 'Выпала пломба — поставили заново', appointmentId: 300 }]))
  await waitForSlow(() => expect(screen.queryByRole('dialog', { name: 'Обращение по гарантии' })).toBeNull())
  const claims = await screen.findByRole('list', { name: 'Обращения по гарантии' })
  expect(claims).toHaveTextContent('11.11.2026 — обратился по гарантии: Выпала пломба — поставили заново · Жылдыз Регистратор')

  await user.click(within(claims).getByRole('button', { name: 'Удалить обращение от 11.11.2026' }))
  await user.click(await screen.findByRole('button', { name: 'Удалить' }))
  await waitForSlow(() => expect(screen.queryByRole('list', { name: 'Обращения по гарантии' })).toBeNull())
})

test('обращение: ошибка сервера по полю показана под ним, окно остаётся', async () => {
  server.use(
    http.get('*/api/patients/5/warranties', () => HttpResponse.json([w(1)])),
    http.post('*/api/patients/5/warranties/1/claims', () => HttpResponse.json(
      { title: 'Проверьте поля', status: 422, errors: [{ field: 'claimedOn', message: 'На этот день гарантия уже истекла' }] }, { status: 422 })),
  )
  const user = userEvent.setup()
  show(<PatientWarranties patient={PATIENT} />)
  await user.click(await screen.findByRole('button', { name: '＋ Обратился по гарантии' }))
  const sheet = await screen.findByRole('dialog', { name: 'Обращение по гарантии' })
  await user.click(within(sheet).getByRole('button', { name: 'Записать обращение' }))
  expect(await within(sheet).findByText('На этот день гарантия уже истекла')).toBeInTheDocument()
})

test('«⋯ → Аннулировать»: причина обязательна, частая — одним нажатием; аннулированную руководитель возвращает', async () => {
  let list = [w(1, { canVoid: true })]
  const sent: unknown[] = []
  server.use(
    http.get('*/api/patients/5/warranties', () => HttpResponse.json(list)),
    http.post('*/api/patients/5/warranties/1/void', async ({ request }) => {
      const body = (await request.json()) as Schemas['WarrantyControllerVoidRequest']
      sent.push(body)
      list = [w(1, { status: 'VOID', daysLeft: undefined, voidReason: body.reason, voidedAt: '2026-11-11T06:00:00Z', voidedBy: 'Айбек Руководитель', canRestore: true })]
      return HttpResponse.json(list[0])
    }),
    http.post('*/api/patients/5/warranties/1/restore', () => {
      sent.push('restore')
      list = [w(1, { canVoid: true })]
      return HttpResponse.json(list[0])
    }),
  )
  const user = userEvent.setup()
  show(<PatientWarranties patient={PATIENT} />)

  await user.click(await screen.findByRole('button', { name: 'Действия с гарантией: Пломба световая' }))
  await user.click(await screen.findByRole('menuitem', { name: /Аннулировать гарантию/ }))
  const sheet = await screen.findByRole('dialog', { name: 'Аннулировать гарантию' })
  const ok = within(sheet).getByRole('button', { name: 'Аннулировать' })
  expect(ok).toBeDisabled()
  await user.click(within(sheet).getByRole('button', { name: 'Лечение в другой клинике' }))
  expect(ok).toBeEnabled()
  await user.click(ok)
  await waitForSlow(() => expect(sent).toEqual([{ reason: 'Лечение в другой клинике' }]))

  // Действующих не осталось — свёрнутая строка; внутри причина и «Вернуть»
  await user.click(await screen.findByRole('button', { name: /Гарантии/ }))
  const past = await screen.findByRole('region', { name: 'Истёкшие и аннулированные гарантии' })
  expect(past).toHaveTextContent('Причина: Лечение в другой клинике · 11.11.2026 · Айбек Руководитель')
  await user.click(within(past).getByRole('button', { name: 'Действия с гарантией: Пломба световая' }))
  await user.click(await screen.findByRole('menuitem', { name: /Вернуть гарантию/ }))
  await user.click(await screen.findByRole('button', { name: 'Вернуть' }))
  await waitForSlow(() => expect(sent).toEqual([{ reason: 'Лечение в другой клинике' }, 'restore']))
  expect(await screen.findByRole('heading', { name: 'Гарантии 1 действует' })).toBeInTheDocument()
})

test('подсказка в приёме: действующая гарантия на прошлую работу; работы этого же приёма и истёкшие не считаются', async () => {
  server.use(http.get('*/api/patients/5/warranties', () => HttpResponse.json([
    w(1), w(2, { serviceName: 'Коронка циркониевая', tooth: 46 }), w(3, { status: 'EXPIRED', daysLeft: undefined }),
  ])))
  let opened = 0
  const user = userEvent.setup()
  const first = show(<WarrantyHint patientId={5} exceptAppointmentId={102} onOpen={() => { opened++ }} />)
  const hint = await screen.findByRole('note')
  // Гарантия 2 выдана на этом же приёме (102) — в подсказке только первая
  expect(hint).toHaveTextContent('Действует гарантия: Пломба световая · зуб 36 — до 12.03.2027.')
  expect(hint).not.toHaveTextContent('ещё')
  await user.click(within(hint).getByRole('button', { name: 'Гарантии ›' }))
  expect(opened).toBe(1)
  first.unmount()

  show(<WarrantyHint patientId={5} />)
  expect(await screen.findByRole('note')).toHaveTextContent('Действует гарантия: Пломба световая · зуб 36 — до 12.03.2027 и ещё 1.')
})

test('подсказки нет: гарантий нет или карточка пациента закрыта (403)', async () => {
  let asked = 0
  server.use(http.get('*/api/patients/5/warranties', () => { asked++; return HttpResponse.json({ title: 'Нет доступа', status: 403 }, { status: 403 }) }))
  show(<WarrantyHint patientId={5} />)
  await waitForSlow(() => expect(asked).toBeGreaterThan(0))
  expect(screen.queryByRole('note')).toBeNull()
})

test('талон: пациент, работы таблицей — зуб, день работы, врач, срок и «действует до», место для подписей', () => {
  render(<WarrantyTalonPaper patientName="Асель Вымышленная" warranties={[w(1), w(2, { serviceName: 'Профгигиена', tooth: undefined, months: 6, endsOn: '2026-09-12' })]} />)
  expect(screen.getByRole('heading', { name: 'Гарантийный талон' })).toBeInTheDocument()
  expect(screen.getByText('Асель Вымышленная')).toBeInTheDocument()
  const rows = screen.getAllByRole('row')
  expect(rows[0]).toHaveTextContent('РаботаЗубВыполненаВрачГарантияДействует до')
  expect(rows[1]).toHaveTextContent('Пломба световая3612.03.2026Врач Гарантийный1 год12.03.2027')
  expect(rows[2]).toHaveTextContent('Профгигиена—12.03.2026Врач Гарантийный6 мес.12.09.2026')
  expect(screen.getByText(/Условия гарантии — по договору/)).toBeInTheDocument()
  expect(screen.getByText('Пациент ______________')).toBeInTheDocument()
})

test('«Зуб крупно»: работа на этом зубе на гарантии — строкой; у других зубов и по истёкшей — ничего', async () => {
  let asked = 0
  server.use(http.get('*/api/patients/5/warranties', () => {
    asked++
    return HttpResponse.json([w(1), w(2, { serviceName: 'Коронка циркониевая', tooth: 46 }), w(3, { tooth: 16, status: 'EXPIRED', daysLeft: undefined })])
  }))
  const first = show(<ToothWarrantyLine patientId={5} tooth={36} />)
  expect(await screen.findByRole('note')).toHaveTextContent('На гарантии: Пломба световая — до 12.03.2027')
  first.unmount()

  show(<ToothWarrantyLine patientId={5} tooth={16} />)
  await waitForSlow(() => expect(asked).toBe(2))
  expect(screen.queryByRole('note')).toBeNull()
})
