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
import { XrayLogged } from './XrayLogged'

type Log = Schemas['XrayLogPatientLog']
type Exam = Schemas['XrayLogExam']

// Пациенты и сотрудники вымышленные. «Сейчас» в тестах — 2026-11-11 по Бишкеку (test/now.ts)
const exam = (id: number, extra: Partial<Exam> = {}): Exam => ({
  id, kind: 'INTRAORAL', doneOn: '2026-11-10', area: 'зуб 36', shots: 1, doseUsv: 8, totalUsv: 8, estimated: true, device: '', note: '',
  createdName: 'Асель Ассистент', fileIds: [], outside: false, canEdit: false, ...extra,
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
      exams: [exam(1, { shots: 3, totalUsv: 24, canEdit: true, outside: true }), exam(2, { kind: 'PANORAMIC', area: '', doseUsv: 21.5, totalUsv: 21.5, estimated: false })],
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
  expect(rows[0]).toHaveTextContent('не у нас')
  expect(rows[1]).toHaveTextContent('21,5 мкЗв')
  expect(within(rows[1]!).queryByRole('button')).toBeNull()
  await user.click(within(rows[0]!).getByRole('button', { name: /Действия/ }))
  await user.click(await screen.findByRole('menuitem', { name: 'Удалить запись' }))
  await user.click(await screen.findByRole('button', { name: /^(Удалить|Да)/ }))
  await waitForSlow(() => expect(deleted).toBe('1'))
})

test('пустой журнал: кнопки «Записать» нет — сказано, откуда берутся записи', async () => {
  server.use(http.get('*/api/patients/5/xrays', () => HttpResponse.json(log())))
  show(<PatientXrays patientId={5} />)
  const block = await screen.findByRole('region', { name: 'Журнал рентгена' })
  expect(block).toHaveTextContent('Загрузите рентген или отметьте снимок в услугах приёма — запись появится сама.')
  expect(within(block).queryByRole('button')).toBeNull()
})

/** Журнал пациента 5 на «сервере»; возвращает отправленное. Вид не назван — «сервер» решает, что это прицельный. */
function journal(...exams: Exam[]) {
  const sent: { how: string; body: unknown }[] = []
  const reply = () => HttpResponse.json(log({ exams }))
  server.use(
    http.get('*/api/patients/5/xrays', reply),
    http.put('*/api/patients/5/xrays/files', async ({ request }) => {
      const body = await request.json() as Schemas['XrayControllerXrayShots']
      sent.push({ how: 'files', body })
      const kind = body.kind ?? 'INTRAORAL', dose = kind === 'PANORAMIC' ? 30 : 8, shots = kind === 'INTRAORAL' ? body.fileIds!.length : 1
      const was = exams.findIndex((e) => e.fileIds.some((id) => body.fileIds!.includes(id)))
      if (was >= 0) exams.splice(was, 1)
      exams.unshift(exam(100 + sent.length, { kind, area: '', shots, doseUsv: dose, totalUsv: dose * shots, fileIds: body.fileIds!, outside: body.outside ?? false, canEdit: true }))
      return reply()
    }),
    http.put('*/api/patients/5/xrays/:id', async ({ request, params }) => {
      const body = await request.json() as Schemas['XrayLogNewExam']
      sent.push({ how: `put ${String(params.id)}`, body })
      const e = exams.find((x) => x.id === Number(params.id))!
      Object.assign(e, { kind: body.kind, shots: body.shots, doseUsv: body.doseUsv, totalUsv: body.doseUsv! * body.shots!, estimated: false })
      return reply()
    }),
  )
  return sent
}

test('под старым рентгеном — «В журнал рентгена» одним нажатием, без вопросов; под записанным — доза', async () => {
  const sent = journal(exam(1, { fileIds: [70] }))
  const user = userEvent.setup()
  show(<><FileXray patientId={5} fileId={70} /><FileXray patientId={5} fileId={71} /></>)
  expect(await screen.findByText(/В журнале: Прицельный · зуб 36 · ≈ 8 мкЗв/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Изменить' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'В журнал рентгена' }))
  await waitForSlow(() => expect(screen.getAllByText(/В журнале: Прицельный/)).toHaveLength(2))
  expect(sent).toEqual([{ how: 'files', body: { fileIds: [71], outside: false } }])
})

test('загрузили — запись уже есть; вид и «не у нас» поправляют одним нажатием', async () => {
  const sent = journal(exam(1, { area: '', shots: 2, totalUsv: 16, fileIds: [4, 5], canEdit: true }))
  const user = userEvent.setup()
  show(<XrayLogged patientId={5} fileIds={[4, 5]} />)
  const status = await screen.findByRole('status')
  expect(status).toHaveTextContent('В журнале: Прицельный · 2 сн. · ≈ 16 мкЗв')
  expect(screen.queryByRole('button', { name: 'Прицельный' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Панорамный (ОПТГ)' }))
  await waitForSlow(() => expect(status).toHaveTextContent('В журнале: Панорамный (ОПТГ) · ≈ 30 мкЗв'))
  await user.click(screen.getByRole('button', { name: 'Сделан не у нас' }))
  await waitForSlow(() => expect(status).toHaveTextContent('не у нас'))
  expect(screen.getByRole('button', { name: 'Сделан не у нас' })).toHaveAttribute('aria-pressed', 'true')
  expect(sent.map((s) => s.body)).toEqual([
    { fileIds: [4, 5], kind: 'PANORAMIC', outside: false }, { fileIds: [4, 5], kind: 'PANORAMIC', outside: true },
  ])
})

test('старый снимок сам в журнал не попал — после загрузки ничего не говорим', async () => {
  journal(exam(1, { fileIds: [70] }))
  const { container } = show(<><FileXray patientId={5} fileId={70} /><div data-testid="new"><XrayLogged patientId={5} fileIds={[71]} /></div></>)
  await screen.findByText(/В журнале/)
  expect(container.querySelector('[data-testid=new]')).toBeEmptyDOMElement()
})

test('«Изменить»: доза и аппарат подставляются по виду, пустую дозу не отправляем', async () => {
  const sent = journal(exam(1, { fileIds: [70], canEdit: true }))
  const user = userEvent.setup()
  show(<FileXray patientId={5} fileId={70} />)
  await user.click(await screen.findByRole('button', { name: 'Изменить' }))
  const form = await screen.findByRole('dialog', { name: 'Исправить запись журнала' })
  expect(within(form).getByLabelText('Доза одного, мкЗв')).toHaveValue('8')
  await choose(within(form).getByLabelText('Вид снимка'), 'Другой снимок')
  await user.click(within(form).getByRole('button', { name: 'Сохранить' }))
  expect(form).toHaveTextContent('Впишите дозу')
  expect(sent).toEqual([])
  await choose(within(form).getByLabelText('Вид снимка'), 'Панорамный (ОПТГ)')
  expect(within(form).getByLabelText('Аппарат')).toHaveValue('Ортопантомограф')
  await user.clear(within(form).getByLabelText('Сколько снимков'))
  await user.type(within(form).getByLabelText('Сколько снимков'), '2')
  expect(form).toHaveTextContent('Всего за 2 сн.: 43 мкЗв')
  await user.click(within(form).getByRole('button', { name: 'Сохранить' }))
  expect(await screen.findByText(/· 43 мкЗв/)).toBeInTheDocument()
  expect(sent[0]).toMatchObject({ how: 'put 1', body: { kind: 'PANORAMIC', doneOn: '2026-11-10', shots: 2, doseUsv: 21.5, device: 'Ортопантомограф' } })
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
