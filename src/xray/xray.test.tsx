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
import { FileXray } from './FileXray'
import { PatientXrays } from './PatientXrays'
import { doseText, examTitle, parseDose } from './text'
import { XrayJournal, XrayPaper } from './XrayJournal'

type Log = Schemas['XrayLogPatientLog']
type Exam = Schemas['XrayLogExam']

// Пациенты и сотрудники вымышленные. «Сейчас» в тестах — 2026-11-11 по Бишкеку (test/now.ts)
const exam = (id: number, extra: Partial<Exam> = {}): Exam => ({
  id, kind: 'INTRAORAL', doneOn: '2026-11-10', area: 'зуб 36', shots: 1, doseUsv: 8, totalUsv: 8, estimated: true, device: '', note: '',
  createdName: 'Асель Ассистент', canDelete: false, ...extra,
})
const presets: Log['presets'] = [
  { kind: 'INTRAORAL', title: 'Прицельный снимок', doseUsv: 8, estimated: true, device: '' },
  { kind: 'PANORAMIC', title: 'Панорамный (ОПТГ)', doseUsv: 21.5, estimated: false, device: 'Ортопантомограф' },
  { kind: 'OTHER', title: 'Другой снимок', estimated: true, device: '' },
]
const log = (extra: Partial<Log> = {}): Log => ({ exams: [], yearUsv: 0, yearShots: 0, yearEstimated: false, presets, ...extra })

function show(ui: ReactNode) {
  return render(<QueryClientProvider client={createQueryClient()}><ConfirmHost />{ui}</QueryClientProvider>)
}

test('доза и снимок словами', () => {
  expect(doseText(24, true)).toBe('≈ 24 мкЗв')
  expect(doseText(7.25, false)).toMatch(/^7,[23] мкЗв$/)
  expect(examTitle({ kind: 'CBCT', area: 'верхняя челюсть', shots: 2 })).toBe('КТ (КЛКТ) · верхняя челюсть · 2 сн.')
  expect(['2,4', '2.4', '', 'много', '-1'].map(parseDose)).toEqual([2.4, 2.4, undefined, undefined, undefined])
})

test('медкарта: сумма за 12 месяцев, список, удалить — только где можно', async () => {
  let deleted = ''
  server.use(
    http.get('*/api/patients/5/xrays', () => HttpResponse.json(log({
      exams: [exam(1, { shots: 3, totalUsv: 24, canDelete: true }), exam(2, { kind: 'PANORAMIC', area: '', doseUsv: 21.5, totalUsv: 21.5, estimated: false })],
      yearUsv: 45.5, yearShots: 4, yearEstimated: true,
    }))),
    http.delete('*/api/patients/5/xrays/:id', ({ params }) => { deleted = String(params.id); return new HttpResponse(null, { status: 204 }) }),
  )
  const user = userEvent.setup()
  show(<PatientXrays patientId={5} />)
  const block = await screen.findByRole('region', { name: 'Журнал рентгена' })
  expect(block).toHaveTextContent('За 12 месяцев: ≈ 45,5 мкЗв · 4 снимка')
  const rows = within(block).getAllByRole('listitem')
  expect(rows[0]).toHaveTextContent('Прицельный · зуб 36 · 3 сн.')
  expect(rows[1]).toHaveTextContent('21,5 мкЗв')
  expect(within(rows[1]!).queryByRole('button')).toBeNull()
  await user.click(within(rows[0]!).getByRole('button', { name: /Действия/ }))
  await user.click(await screen.findByRole('menuitem', { name: 'Удалить запись' }))
  await user.click(await screen.findByRole('button', { name: /^(Удалить|Да)/ }))
  await waitForSlow(() => expect(deleted).toBe('1'))
})

test('форма: доза и аппарат подставляются по виду, пустую дозу не отправляем', async () => {
  let body: Schemas['XrayLogNewExam'] | undefined
  server.use(
    http.get('*/api/patients/5/xrays', () => HttpResponse.json(log())),
    http.post('*/api/patients/5/xrays', async ({ request }) => { body = await request.json() as typeof body; return HttpResponse.json(log(), { status: 201 }) }),
  )
  const user = userEvent.setup()
  show(<PatientXrays patientId={5} />)
  await user.click(await screen.findByRole('button', { name: 'Записать в журнал' }))
  const form = await screen.findByRole('dialog', { name: 'Записать в журнал рентгена' })
  expect(within(form).getByLabelText('Доза одного, мкЗв')).toHaveValue('8')
  expect(form).toHaveTextContent('Доза примерная')

  await choose(within(form).getByLabelText('Вид снимка'), 'Другой снимок')
  await user.click(within(form).getByRole('button', { name: 'Записать' }))
  expect(form).toHaveTextContent('Впишите дозу')
  expect(body).toBeUndefined()

  await choose(within(form).getByLabelText('Вид снимка'), 'Панорамный (ОПТГ)')
  expect(within(form).getByLabelText('Аппарат')).toHaveValue('Ортопантомограф')
  await user.clear(within(form).getByLabelText('Сколько снимков'))
  await user.type(within(form).getByLabelText('Сколько снимков'), '2')
  expect(form).toHaveTextContent('Всего за 2 сн.: 43 мкЗв')
  await user.click(within(form).getByRole('button', { name: 'Записать' }))
  await waitForSlow(() => expect(body).toMatchObject({ kind: 'PANORAMIC', doneOn: '2026-11-11', shots: 2, doseUsv: 21.5, device: 'Ортопантомограф' }))
  await waitForSlow(() => expect(screen.queryByRole('dialog')).toBeNull())
})

test('под рентгеном: «В журнал» с датой и подписью снимка; уже записан — его доза', async () => {
  server.use(http.get('*/api/patients/5/xrays', () => HttpResponse.json(log({ exams: [exam(1, { fileId: 70 })] }))))
  const user = userEvent.setup()
  show(<><FileXray patientId={5} file={{ id: 70 }} /><FileXray patientId={5} file={{ id: 71, takenOn: '2026-10-02', caption: 'Прицельный 46' }} /></>)
  expect(await screen.findByText('В журнале · ≈ 8 мкЗв')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'В журнал рентгена' }))
  const form = await screen.findByRole('dialog', { name: 'Записать в журнал рентгена' })
  expect(within(form).getByLabelText('Что снимали')).toHaveValue('Прицельный 46')
  expect(within(form).getByRole('button', { name: 'Когда' })).toHaveTextContent('2 окт')
})

test('медкарта закрыта (403) — блока нет', async () => {
  let asked = false
  server.use(http.get('*/api/patients/5/xrays', () => { asked = true; return HttpResponse.json({ status: 403, detail: 'Нет доступа' }, { status: 403 }) }))
  show(<PatientXrays patientId={5} />)
  await waitForSlow(() => expect(asked).toBe(true))
  expect(screen.queryByRole('region', { name: 'Журнал рентгена' })).toBeNull()
})

test('журнал клиники: месяц и с начала года, строка открывает пациента', async () => {
  const asked: string[] = []
  server.use(http.get('*/api/xrays', ({ request }) => {
    const q = new URL(request.url).searchParams
    asked.push(`${q.get('from')}..${q.get('to')}`)
    return HttpResponse.json([{ patientId: 5, patientName: 'Бакыт Вымышленный', exam: exam(1, { shots: 2, totalUsv: 16 }) }] satisfies Schemas['XrayLogJournalRow'][])
  }))
  const open = vi.fn()
  const user = userEvent.setup()
  show(<XrayJournal onOpen={open} />)
  await user.click(await screen.findByRole('button', { name: 'Бакыт Вымышленный' }))
  expect(open).toHaveBeenCalledWith(5)
  expect(screen.getByText('2 снимка · 1 пациент')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'С начала года' }))
  await waitForSlow(() => expect(asked).toEqual(['2026-11-01..2026-11-30', '2026-01-01..2026-11-11']))
})

test('лист для проверки: графы журнала и пояснение к «≈»', () => {
  render(<XrayPaper from="2026-11-01" to="2026-11-30"
    rows={[{ patientId: 5, patientName: 'Бакыт Вымышленный', birthDate: '1990-05-01', exam: exam(1, { device: 'Визиограф' }) }]} />)
  const row = screen.getAllByRole('row')[1]!
  expect(row).toHaveTextContent('110.11.2026Бакыт Вымышленный, 01.05.1990Прицельный, зуб 361≈ 8ВизиографАсель Ассистент')
  expect(screen.getByText(/доза примерная/)).toBeInTheDocument()
})
