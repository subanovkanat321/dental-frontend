import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { appointment, expand, me, openMedicalTab, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { canalCount, canalPresets, canalsDetail, canalsText, fromDrafts, parseMm } from './canals'
import { TeethHistory } from './TeethHistory'

// Каналы с рабочей длиной (РДЗ, V332) — идея врача клиники. Пациенты вымышленные

const THREE: Schemas['ToothCanal'][] = [{ name: 'МВ', lengthMm: 20.5, fileSize: 25, reference: 'щёчный бугор' }, { name: 'ДВ', lengthMm: 20 },
  { name: 'Н', lengthMm: 22 }]

test('готовые названия по типу зуба (FDI) и с чего начинать', () => {
  expect(canalPresets(26)).toEqual({ names: ['МВ', 'МВ2', 'ДВ', 'Н'], start: ['МВ', 'ДВ', 'Н'] })
  expect(canalPresets(17).start).toEqual(['МВ', 'ДВ', 'Н'])
  expect(canalPresets(36)).toEqual({ names: ['МВ', 'МЛ', 'Д', 'Д2'], start: ['МВ', 'МЛ', 'Д'] })
  expect(canalPresets(14).start).toEqual(['Щ', 'Н'])
  expect(canalPresets(24).start).toEqual(['Щ', 'Н'])
  expect(canalPresets(44)).toEqual({ names: ['К', 'Щ', 'Я'], start: ['К'] })
  expect(canalPresets(15).start).toEqual(['К'])
  expect(canalPresets(11).start).toEqual(['К'])
  expect(canalPresets(33).start).toEqual(['К'])
  // Молочные моляры — как постоянные
  expect(canalPresets(75).start).toEqual(['МВ', 'МЛ', 'Д'])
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

test('приём: зуб 26 → «＋ Каналы» — МВ, ДВ, Н; РДЗ с запятой; в списке приёма «3 канала · …»', async () => {
  let teeth: Schemas['VisitToothView'][] = []
  const puts: Schemas['VisitTeethControllerMark'][] = []
  const visit = appointment(10, 1, '00:05', 'Бакыт М.', { status: 'DONE', version: 1 })
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(
      Number(new URL(request.url).searchParams.get('doctorId')) === visit.doctorId ? [visit] : [])),
    http.get('*/api/appointments/to-pay', () => HttpResponse.json([])),
    http.get('*/api/appointments/:id/teeth', () => HttpResponse.json(teeth)),
    http.put('*/api/appointments/:id/teeth/:number', async ({ request, params }) => {
      const body = await request.json() as Schemas['VisitTeethControllerMark']
      puts.push(body)
      teeth = [{ number: Number(params.number), state: body.state, endo: body.endo, canals: body.canals ?? [] }]
      return HttpResponse.json(teeth)
    }),
  )
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  const panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
  const block = await expand(await within(panel).findByRole('region', { name: 'Зубы этого приёма' }))
  await userEvent.click(within(block).getByRole('button', { name: 'Зуб 26: не отмечен' }))
  const editor = within(block).getByRole('form', { name: 'Зуб 26' })
  await userEvent.click(within(editor).getByRole('button', { name: /Лечится/ }))
  await userEvent.click(within(editor).getByRole('button', { name: 'Пульпа удалена' }))
  await userEvent.click(within(editor).getByRole('button', { name: '＋ МВ, ДВ, Н' }))
  expect(within(editor).getByRole('group', { name: 'Канал МВ' })).toBeInTheDocument()
  expect(within(editor).getByRole('group', { name: 'Канал Н' })).toBeInTheDocument()
  expect(within(editor).getByText('· 3 канала')).toBeInTheDocument()
  // МВ2 — чипом, ещё не добавлен
  expect(within(editor).getByRole('button', { name: 'Добавить канал МВ2' })).toBeInTheDocument()

  const mm = (name: string) => within(editor).getByRole('textbox', { name: `РДЗ ${name}, мм` })
  expect(mm('МВ')).toHaveAttribute('inputmode', 'decimal')
  await userEvent.type(mm('МВ'), '20,3')
  // Шаг 0,5 — подсказка сразу, сохранить нельзя
  expect(within(editor).getByRole('alert')).toHaveTextContent('шагом 0,5')
  expect(within(editor).getByRole('button', { name: 'Сохранить' })).toBeDisabled()
  await userEvent.clear(mm('МВ'))
  await userEvent.type(mm('МВ'), '20,5')
  await userEvent.type(mm('ДВ'), '20')
  await userEvent.type(mm('Н'), '22')
  await userEvent.type(within(editor).getByRole('textbox', { name: 'Мастер-файл МВ, ISO' }), '25')
  await userEvent.click(within(editor).getByRole('button', { name: 'Сохранить' }))

  const list = await within(block).findByRole('list', { name: 'Отмеченные зубы приёма' })
  expect(within(list).getByText('26 · Лечится, пульпа удалена · 3 канала · МВ 20,5 · ДВ 20 · Н 22 мм')).toBeInTheDocument()
  expect(puts[0]!.canals).toEqual([{ name: 'МВ', lengthMm: 20.5, fileSize: 25 }, { name: 'ДВ', lengthMm: 20 }, { name: 'Н', lengthMm: 22 }])

  // Изменить без правки каналов — их не отправляем: на карте и в приёме останутся как были
  await userEvent.click(within(block).getByRole('button', { name: 'Изменить зуб 26' }))
  const again = within(block).getByRole('form', { name: 'Зуб 26' })
  expect(within(again).getByRole('textbox', { name: 'РДЗ ДВ, мм' })).toHaveValue('20')
  await userEvent.click(within(again).getByRole('button', { name: 'Сохранить' }))
  await within(block).findByRole('list', { name: 'Отмеченные зубы приёма' })
  expect(puts[1]!.canals).toBeUndefined()
})

test('медкарта: зуб 36 → «＋ Каналы» — МВ, МЛ, Д, добавить Д2; в списке зубов — подробно', async () => {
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
    for (const name of ['МВ', 'МЛ', 'Д']) expect(within(editor).getByRole('group', { name: `Канал ${name}` })).toBeInTheDocument()
    await userEvent.click(within(editor).getByRole('button', { name: 'Добавить канал Д2' }))
    expect(within(editor).getByText('· 4 канала')).toBeInTheDocument()
    await userEvent.click(within(editor).getByRole('button', { name: 'Убрать канал Д2' }))
    await userEvent.type(within(editor).getByRole('textbox', { name: 'РДЗ МВ, мм' }), '21.5')
    await userEvent.type(within(editor).getByRole('textbox', { name: 'РДЗ МЛ, мм' }), '21,5')
    await userEvent.type(within(editor).getByRole('textbox', { name: 'РДЗ Д, мм' }), '22')
    await userEvent.type(within(editor).getByRole('textbox', { name: 'Ориентир Д' }), 'дистальный бугор')
    await userEvent.click(within(editor).getByRole('button', { name: 'Сохранить' }))

    const list = await screen.findByRole('list', { name: 'Отмеченные зубы' })
    expect(within(list).getByText(/3 канала: МВ 21,5 мм · МЛ 21,5 мм · Д 22 мм \(дистальный бугор\)/)).toBeInTheDocument()
    expect(puts[0]!.canals).toEqual([{ name: 'МВ', lengthMm: 21.5 }, { name: 'МЛ', lengthMm: 21.5 }, { name: 'Д', lengthMm: 22, reference: 'дистальный бугор' }])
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
  const block = await screen.findByRole('region', { name: 'История по визитам' })
  const items = within(block).getAllByRole('listitem')
  expect(items[0]).toHaveTextContent(/26 · Коронка$/)
  expect(items[1]).toHaveTextContent('26 · Лечится, пульпа удалена · 3 канала · МВ 20,5 · ДВ 20 · Н 22 мм')
})
