import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { useState } from 'react'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { appointment, me, openMedicalTab, openVisitTeeth, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { canalCount, canalPresets, canalsDetail, canalsText, doneByEndo, endoByDone, fromDrafts, parseMm, toDrafts, type CanalDraft } from './canals'
import { CanalsEditor } from './CanalsEditor'
import { TeethHistory } from './TeethHistory'
import type { ToothEndo } from './toothStates'

// Каналы с рабочей длиной (РДЗ, V332) — идея врача клиники. Пациенты вымышленные

const THREE: Schemas['ToothCanal'][] = [{ name: 'МВ', lengthMm: 20.5, fileSize: 25, reference: 'щёчный бугор' }, { name: 'ДВ', lengthMm: 20 },
  { name: 'Н', lengthMm: 22 }]

test('готовые названия по типу зуба (FDI) и с чего начинать', () => {
  expect(canalPresets(26)).toEqual({ names: ['MB', 'MB2', 'DB', 'P'], start: ['MB', 'DB', 'P'] })
  expect(canalPresets(17).start).toEqual(['MB', 'DB', 'P'])
  expect(canalPresets(36)).toEqual({ names: ['MB', 'ML', 'D', 'D2'], start: ['MB', 'ML', 'D'] })
  expect(canalPresets(14).start).toEqual(['B', 'P'])
  expect(canalPresets(24).start).toEqual(['B', 'P'])
  expect(canalPresets(44)).toEqual({ names: ['C', 'B', 'L'], start: ['C'] })
  expect(canalPresets(15).start).toEqual(['C'])
  expect(canalPresets(11).start).toEqual(['C'])
  expect(canalPresets(33).start).toEqual(['C'])
  // Молочные моляры — как постоянные
  expect(canalPresets(75).start).toEqual(['MB', 'ML', 'D'])
})

test('число и текст: «3 канала · МВ 20,5 · ДВ 20 · Н 22 мм»; запятая в РДЗ', () => {
  expect([1, 2, 4, 5, 11, 21, 22].map(canalCount).map((t) => t.replace('\u00a0', ' '))).toEqual(['1 канал', '2 канала', '4 канала', '5 каналов', '11 каналов', '21 канал', '22 канала'])
  expect(parseMm('20,5')).toBe(20.5)
  expect(parseMm(' 21.0 ')).toBe(21)
  expect(parseMm('')).toBeUndefined()
  expect(parseMm('2,0,5')).toBeNaN()
  expect(canalsText(THREE).replaceAll('\u00a0', ' ')).toBe('3 канала · МВ 20,5 · ДВ 20 · Н 22 мм')
  expect(canalsText([{ name: 'Щ' }, { name: 'Н' }])).toBe('2\u00a0канала · Щ, Н')
  expect(canalsText([])).toBe('')
  expect(canalsDetail(THREE).replaceAll('\u00a0', ' ')).toBe('3 канала: МВ 20,5 мм #25 (щёчный бугор) · ДВ 20 мм · Н 22 мм')
  expect(fromDrafts([{ name: ' МВ ', mm: '20,5', file: '25', ref: '' }, { name: '', mm: '', file: '', ref: '' }]))
    .toEqual([{ name: 'МВ', lengthMm: 20.5, fileSize: 25 }])
})

test('медкарта из приёма: зуб 26 → «＋ Каналы» — MB, DB, P; РДЗ с запятой; в зубах приёма «3 канала · …»', async () => {
  let teeth: Schemas['VisitToothView'][] = []
  const puts: Schemas['VisitTeethControllerMark'][] = []
  const visit = appointment(10, 1, '00:05', 'Бакыт М.', { status: 'DONE', version: 1 })
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(
      Number(new URL(request.url).searchParams.get('doctorId')) === visit.doctorId ? [visit] : [])),
    http.get('*/api/appointments/to-pay', () => HttpResponse.json([])),
    http.get('*/api/appointments/by-patient/:id', () => HttpResponse.json([])),
    http.get('*/api/appointments/:id/teeth', () => HttpResponse.json(teeth)),
    http.put('*/api/appointments/:id/teeth/:number', async ({ request, params }) => {
      const body = await request.json() as Schemas['VisitTeethControllerMark']
      puts.push(body)
      teeth = [{ number: Number(params.number), state: body.state, endo: body.endo, canals: body.canals ?? [] }]
      return HttpResponse.json(teeth)
    }),
  )
  renderApp()
  // «Зубы и медкарта ›» в карточке приёма — «Зубы» медкарты, правки — в этот приём (2026-12-12)
  const block = await openVisitTeeth(/Бакыт М\./)
  await userEvent.click(within(block).getByRole('button', { name: /^Зуб 26:/ }))
  const editor = within(block).getByRole('form', { name: 'Зуб 26' })
  await userEvent.click(within(editor).getByRole('button', { name: /Лечится/ }))
  await userEvent.click(within(editor).getByRole('button', { name: 'Пульпа удалена' }))
  await userEvent.click(within(editor).getByRole('button', { name: '＋ MB, DB, P' }))
  expect(within(editor).getByRole('group', { name: 'Канал MB' })).toBeInTheDocument()
  expect(within(editor).getByRole('group', { name: 'Канал P' })).toBeInTheDocument()
  expect(within(editor).getByText('· 3 канала')).toBeInTheDocument()
  // MB2 — чипом, ещё не добавлен
  expect(within(editor).getByRole('button', { name: 'Добавить канал MB2' })).toBeInTheDocument()

  const mm = (name: string) => within(editor).getByRole('textbox', { name: `РДЗ ${name}, мм` })
  expect(mm('MB')).toHaveAttribute('inputmode', 'decimal')
  await userEvent.type(mm('MB'), '20,3')
  // Шаг 0,5 — подсказка сразу, сохранить нельзя
  expect(within(editor).getByRole('alert')).toHaveTextContent('шагом 0,5')
  expect(within(editor).getByRole('button', { name: 'Сохранить' })).toBeDisabled()
  await userEvent.clear(mm('MB'))
  await userEvent.type(mm('MB'), '20,5')
  await userEvent.type(mm('DB'), '20')
  await userEvent.type(mm('P'), '22')
  await userEvent.type(within(editor).getByRole('textbox', { name: 'Мастер-файл MB, ISO' }), '25')
  await userEvent.click(within(editor).getByRole('button', { name: 'Сохранить' }))

  const line = within(block).getByRole('group', { name: 'Зубы этого приёма' })
  const mark = await within(line).findByRole('button', { name: /^Зуб 26 этого приёма: / })
  expect(mark.getAttribute('aria-label')?.replaceAll('\u00a0', ' ')).toBe('Зуб 26 этого приёма: Лечится, пульпа удалена · 3 канала · MB 20,5 · DB 20 · P 22 мм')
  expect(puts[0]!.canals).toEqual([{ name: 'MB', lengthMm: 20.5, fileSize: 25 }, { name: 'DB', lengthMm: 20 }, { name: 'P', lengthMm: 22 }])

  // Изменить без правки каналов — их не отправляем: на карте и в приёме останутся как были
  await userEvent.click(mark)
  const again = within(block).getByRole('form', { name: 'Зуб 26' })
  expect(within(again).getByRole('textbox', { name: 'РДЗ DB, мм' })).toHaveValue('20')
  await userEvent.click(within(again).getByRole('button', { name: 'Сохранить' }))
  await waitFor(() => expect(puts).toHaveLength(2))
  expect(puts[1]!.canals).toBeUndefined()
})

test('медкарта: зуб 36 → «＋ Каналы» — MB, ML, D, добавить D2; в списке зубов — подробно', async () => {
  window.location.hash = '/patients'
  let teeth: Schemas['ToothView'][] = []
  const puts: Schemas['ChartControllerUpdate'][] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', () => HttpResponse.json([])),
    http.get('*/api/patients/recent', () => HttpResponse.json([{ id: 2, fullName: 'Айгуль Т.', phone: '996700333444' }])),
    http.get('*/api/appointments/by-patient/2', () => HttpResponse.json({
      patient: { id: 2, fullName: 'Айгуль Т.', phone: '996700333444' }, done: 1, noShow: 0, cancelled: 0, upcoming: [], past: [],
    })),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/patients/2/teeth', () => HttpResponse.json(teeth)),
    http.put('*/api/patients/2/teeth/:n', async ({ request, params }) => {
      const body = (await request.json()) as Schemas['ChartControllerUpdate']
      puts.push(body)
      teeth = [{ number: Number(params.n), state: body.state, endo: body.endo, canals: body.canals ?? [] }]
      return HttpResponse.json(teeth)
    }),
    http.get('*/api/patients/2/plan', () => HttpResponse.json([])),
    http.get('*/api/patients/2/notes', () => HttpResponse.json([])),
    http.get('*/api/patients/2/files', () => HttpResponse.json([])),
  )
  try {
    renderApp()
    await userEvent.click(await screen.findByRole('button', { name: 'Айгуль Т.' }))
    await openMedicalTab()
    await userEvent.click(await screen.findByRole('button', { name: 'Зуб 36: Здоров' }))
    const editor = screen.getByRole('form', { name: 'Зуб 36' })
    await userEvent.click(within(editor).getByRole('button', { name: /Лечится/ }))
    await userEvent.click(within(editor).getByRole('button', { name: '＋ Каналы' }))
    for (const name of ['MB', 'ML', 'D']) expect(within(editor).getByRole('group', { name: `Канал ${name}` })).toBeInTheDocument()
    await userEvent.click(within(editor).getByRole('button', { name: 'Добавить канал D2' }))
    expect(within(editor).getByText('· 4 канала')).toBeInTheDocument()
    await userEvent.click(within(editor).getByRole('button', { name: 'Убрать канал D2' }))
    await userEvent.type(within(editor).getByRole('textbox', { name: 'РДЗ MB, мм' }), '21.5')
    await userEvent.type(within(editor).getByRole('textbox', { name: 'РДЗ ML, мм' }), '21,5')
    await userEvent.type(within(editor).getByRole('textbox', { name: 'РДЗ D, мм' }), '22')
    await userEvent.type(within(editor).getByRole('textbox', { name: 'Ориентир D' }), 'дистальный бугор')
    await userEvent.click(within(editor).getByRole('button', { name: 'Сохранить' }))

    const list = await screen.findByRole('list', { name: 'Отмеченные зубы' })
    expect(within(list).getByText(/3 канала: MB 21,5 мм · ML 21,5 мм · D 22 мм \(дистальный бугор\)/)).toBeInTheDocument()
    expect(puts[0]!.canals).toEqual([{ name: 'MB', lengthMm: 21.5 }, { name: 'ML', lengthMm: 21.5 }, { name: 'D', lengthMm: 22, reference: 'дистальный бугор' }])
  } finally {
    window.location.hash = ''
  }
})

test('история по визитам: что намерили на каком визите', async () => {
  server.use(http.get('*/api/patients/5/teeth/history', () => HttpResponse.json([
    { appointmentId: 2, startAt: '2026-11-10T05:00:00Z', doctorName: 'Айгерим', teeth: [{ number: 26, state: 'CROWN', canals: [] }] },
    { appointmentId: 1, startAt: '2026-11-03T05:00:00Z', doctorName: 'Айгерим', teeth: [{ number: 26, state: 'TREATING', endo: 'PULP_REMOVED', canals: THREE }] },
  ] satisfies Schemas['VisitTeethView'][])))
  render(<QueryClientProvider client={createQueryClient({ queries: { retry: false } })}><TeethHistory patientId={5} /></QueryClientProvider>)
  const block = await screen.findByRole('region', { name: 'Лечение зубов по визитам' })
  const items = within(block).getAllByRole('listitem')
  expect(items[0]).toHaveTextContent(/26 · Коронка$/)
  expect(items[1]).toHaveTextContent('26 · Лечится, пульпа удалена · 3 канала · МВ 20,5 · ДВ 20 · Н 22 мм')
})

test('каналы готовы не все: «2 из 3 (осталось D)» — в тексте и длинах; готовы все — как обычно', () => {
  const two = [{ name: 'MB', lengthMm: 20.5, done: true }, { name: 'ML', done: true }, { name: 'D' }]
  expect(canalsText(two).replaceAll('\u00a0', ' ')).toBe('каналы 2 из 3 (осталось D) · MB 20,5 мм')
  expect(canalsText(two.map(({ name, done }) => ({ name, done })))).toBe('каналы 2 из 3 (осталось D)')
  expect(canalsText(two.map((c) => ({ ...c, done: true }))).replaceAll('\u00a0', ' ')).toMatch(/^3 канала/)
  const drafts = toDrafts(two)
  expect(fromDrafts(drafts)[2]).toEqual({ name: 'D' })
  expect(endoByDone(drafts, 'NONE')).toBe('PULP_REMOVED')
  expect(endoByDone(doneByEndo(drafts, 'CANALS_FILLED'), 'NONE')).toBe('CANALS_FILLED')
  // Уже начатое лечение: нажали «Пульпа удалена» ещё раз — галочки не пропали
  expect(doneByEndo(drafts, 'PULP_REMOVED')).toBe(drafts)
})

test('чипы «готовы»: последний канал — «Каналы запломбированы» само, сняли — снова не закончен', async () => {
  function Editor() {
    const [endo, setEndo] = useState<ToothEndo>('PULP_REMOVED')
    const [value, setValue] = useState<CanalDraft[]>(() => toDrafts([{ name: 'MB' }, { name: 'ML' }, { name: 'D' }]))
    return <><output>{endo}</output><CanalsEditor number={36} value={value} onChange={setValue} endo={endo} onEndo={setEndo} expanded /></>
  }
  render(<Editor />)
  const ready = screen.getByRole('group', { name: 'Какие каналы готовы' })
  const chip = (name: string) => within(ready).getByRole('button', { name })
  await userEvent.click(chip('MB'))
  await userEvent.click(chip('ML'))
  expect(ready).toHaveTextContent('Готовы 2 из 3')
  expect(screen.getByRole('status')).toHaveTextContent('PULP_REMOVED')
  await userEvent.click(chip('D'))
  expect(screen.getByRole('status')).toHaveTextContent('CANALS_FILLED')
  await userEvent.click(chip('ML'))
  expect(chip('ML')).toHaveAttribute('aria-pressed', 'false')
  expect(screen.getByRole('status')).toHaveTextContent('PULP_REMOVED')
})
