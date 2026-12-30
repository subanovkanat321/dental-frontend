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
import { VisitXray } from './VisitXray'
import { XrayJournal, XrayPaper } from './XrayJournal'
import { XrayPrompt } from './XrayPrompt'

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

/** Журнал пациента 5 на «сервере»: новые записи — в начало списка; возвращает отправленное. */
function journal(...exams: Exam[]) {
  const sent: { how: string; body: unknown }[] = []
  let next = 100
  const reply = () => HttpResponse.json(log({ exams }))
  server.use(
    http.get('*/api/patients/5/xrays', reply),
    http.post('*/api/patients/5/xrays', async ({ request }) => {
      const body = await request.json() as Schemas['XrayLogNewExam']
      sent.push({ how: 'add', body })
      const dose = body.doseUsv ?? 30
      exams.unshift(exam(next++, { kind: body.kind!, area: body.area ?? '', shots: body.shots ?? 1, doneOn: body.doneOn!, doseUsv: dose, totalUsv: dose * (body.shots ?? 1),
        fileIds: body.fileIds ?? [], outside: body.outside ?? false, canEdit: true }))
      return reply()
    }),
    http.put('*/api/patients/5/xrays/:id', async ({ request, params }) => {
      const body = await request.json() as Schemas['XrayLogNewExam']
      sent.push({ how: `put ${String(params.id)}`, body })
      const e = exams.find((x) => x.id === Number(params.id))!
      Object.assign(e, { kind: body.kind, shots: body.shots, doseUsv: body.doseUsv, totalUsv: body.doseUsv! * body.shots!, estimated: false })
      return reply()
    }),
    http.post('*/api/patients/5/xrays/:id/files', async ({ request, params }) => {
      const body = await request.json() as Schemas['XrayLogExamFiles']
      sent.push({ how: `files ${String(params.id)}`, body })
      exams.find((x) => x.id === Number(params.id))!.fileIds.push(...body.fileIds!)
      return reply()
    }),
  )
  return sent
}

test('под рентгеном: вид — одним нажатием, дата и подпись снимка подставятся; уже записан — доза и «Изменить»', async () => {
  const sent = journal(exam(1, { fileIds: [70], canEdit: false }))
  const user = userEvent.setup()
  show(<><FileXray patientId={5} file={{ id: 70 }} /><FileXray patientId={5} file={{ id: 71, takenOn: '2026-10-02', caption: 'Прицельный 46' }} /></>)
  expect(await screen.findByText(/В журнале: Прицельный · зуб 36 · ≈ 8 мкЗв/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Изменить' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'В журнал рентгена' }))
  await user.click(screen.getByRole('button', { name: 'Панорамный (ОПТГ)' }))
  expect(await screen.findByText(/В журнале: Панорамный \(ОПТГ\) · Прицельный 46/)).toBeInTheDocument()
  expect(sent).toEqual([{ how: 'add', body: { kind: 'PANORAMIC', doneOn: '2026-10-02', area: 'Прицельный 46', shots: 1, fileIds: [71], outside: false,
    doseUsv: 21.5, device: 'Ортопантомограф' } }])

  // Ошиблись числом — правим запись, а не удаляем
  await user.click(screen.getByRole('button', { name: 'Изменить' }))
  const form = await screen.findByRole('dialog', { name: 'Исправить запись журнала' })
  expect(within(form).getByLabelText('Доза одного, мкЗв')).toHaveValue('21,5')
  await user.clear(within(form).getByLabelText('Доза одного, мкЗв'))
  await user.type(within(form).getByLabelText('Доза одного, мкЗв'), '14')
  await user.click(within(form).getByRole('button', { name: 'Сохранить' }))
  expect(await screen.findByText(/· 14 мкЗв/)).toBeInTheDocument()
  expect(sent[1]).toMatchObject({ how: 'put 100', body: { kind: 'PANORAMIC', doseUsv: 14, shots: 1 } })
})

test('несколько файлов: прицельных — по числу файлов, у КТ и панорамы — один снимок', async () => {
  const sent = journal()
  const user = userEvent.setup()
  const { unmount } = show(<XrayPrompt patientId={5} fileIds={[1, 2, 3]} />)
  expect(await screen.findByText(/что на 3 файлах\?/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Прицельный' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Прицельный · 3 сн. · ≈ 24 мкЗв')
  unmount()
  show(<XrayPrompt patientId={5} fileIds={[4, 5]} />)
  await user.click(await screen.findByRole('button', { name: 'Панорамный (ОПТГ)' }))
  await waitForSlow(() => expect(sent.map((s) => (s.body as { shots: number }).shots)).toEqual([3, 1]))
})

test('запись за этот день уже есть — файл привязываем к ней, дозу не удваиваем', async () => {
  const sent = journal(exam(1, { doneOn: '2026-11-11' }), exam(2, { doneOn: '2026-11-10', kind: 'CBCT' }))
  const user = userEvent.setup()
  show(<XrayPrompt patientId={5} fileIds={[9]} />)
  const same = await screen.findAllByRole('button', { name: /Уже записан/ })
  expect(same).toHaveLength(1)
  await user.click(same[0]!)
  expect(await screen.findByRole('status')).toHaveTextContent('В журнале: Прицельный · зуб 36')
  expect(sent).toEqual([{ how: 'files 1', body: { fileIds: [9] } }])
})

test('«Сделан не у нас»: доза и аппарат нашей клиники не подставляются', async () => {
  const sent = journal()
  const user = userEvent.setup()
  show(<XrayPrompt patientId={5} fileIds={[9]} />)
  await user.click(await screen.findByRole('checkbox', { name: 'Сделан не у нас' }))
  await user.click(screen.getByRole('button', { name: 'Панорамный (ОПТГ)' }))
  expect(await screen.findByRole('status')).toHaveTextContent('не у нас')
  expect(sent[0]!.body).toEqual({ kind: 'PANORAMIC', doneOn: '2026-11-11', area: '', shots: 1, fileIds: [9], outside: true })
})

test('«Другой снимок»: справочной дозы нет — форма с уже известным', async () => {
  const sent = journal()
  const user = userEvent.setup()
  show(<XrayPrompt patientId={5} fileIds={[9]} caption="ВНЧС" />)
  await user.click(await screen.findByRole('button', { name: 'Другой снимок' }))
  const form = await screen.findByRole('dialog', { name: 'Записать в журнал рентгена' })
  expect(within(form).getByLabelText('Что снимали')).toHaveValue('ВНЧС')
  await user.type(within(form).getByLabelText('Доза одного, мкЗв'), '5')
  await user.click(within(form).getByRole('button', { name: 'Записать' }))
  await waitForSlow(() => expect(sent[0]?.body).toMatchObject({ kind: 'OTHER', doseUsv: 5, fileIds: [9] }))
  expect(await screen.findByRole('status')).toHaveTextContent('Другой снимок · ВНЧС')
})

test('приём: снимок в услугах, в журнале нет — «Записать» с зубом и числом; услуги без снимка — строки нет', async () => {
  const sent = journal()
  server.use(http.get('*/api/service-types', () => HttpResponse.json([
    { id: 3, name: 'Прицельный снимок', group: 'XRAY', durationMinutes: 10, active: true }, { id: 4, name: 'Пломба', group: 'THERAPY', durationMinutes: 30, active: true },
  ] satisfies Schemas['ServiceTypeView'][])))
  const visit = (serviceTypeId: number) => ({ id: 1, startAt: '2026-11-11T04:00:00Z', patient: { id: 5 },
    services: [{ id: 1, serviceTypeId, name: 'Услуга', qty: 2, teeth: [36] }] }) as unknown as Schemas['AppointmentView']
  const user = userEvent.setup()
  const { unmount } = show(<VisitXray appointment={visit(3)} />)
  await user.click(await screen.findByRole('button', { name: 'Записать' }))
  await user.click(screen.getByRole('button', { name: 'Прицельный' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Прицельный · зуб 36 · 2 сн.')
  expect(sent[0]!.body).toMatchObject({ doneOn: '2026-11-11', shots: 2, fileIds: [] })
  unmount()
  const { container } = show(<VisitXray appointment={visit(4)} />)
  await new Promise((r) => setTimeout(r, 50))
  expect(container).not.toHaveTextContent('журнале')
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
