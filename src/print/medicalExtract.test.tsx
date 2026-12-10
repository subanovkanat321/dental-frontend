import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { addDays, todayIn } from '../lib/time'
import { me } from '../test/fixtures'
import { server } from '../test/server'
import { MedicalRecord } from '../medical/MedicalRecord'
import { hasDiagnosis } from './hasDiagnosis'
import { MedicalExtractButton } from './MedicalExtract'

/** «🖨 Выписка» из медкарты: период → лист с аллергией, диагнозами, приёмами, услугами с зубами и назначениями. Пациент вымышленный. */

const extract: Schemas['MedicalExtractsExtract'] = {
  from: '2025-12-09', to: '2026-12-09', patientName: 'Асель Вымышленная', birthDate: '1990-05-04', doctorName: 'Врач Выписок',
  alerts: ['⚠️ Аллергия: лидокаин'],
  diagnoses: [{ on: '2026-11-30', code: 'K02.1', title: 'Кариес дентина', tooth: 36 }, { on: '2026-11-30', text: 'глубокий' }],
  visits: [{
    appointmentId: 5, startAt: '2026-11-30T05:00:00Z', doctorName: 'Врач Выписок', treatment: 'пломба, полировка',
    diagnoses: [{ on: '2026-11-30', code: 'K02.1', title: 'Кариес дентина', tooth: 36 }, { on: '2026-11-30', code: 'K04.0', title: 'Пульпит', preliminary: true }, { on: '2026-11-30', text: 'глубокий' }],
    services: [{ name: 'Пломба', teeth: [36], qty: 1 }], prescriptions: [{ drug: 'Тестомицин', dose: '500 мг', how: 'после еды', days: 5 }],
  }],
  visitCount: 3,
  createdAt: '2026-12-09T06:00:00Z',
}

test('«🖨 Выписка»: период по умолчанию — год, «Распечатать» — лист с разделами и подписью врача', async () => {
  const asked: unknown[] = []
  server.use(http.post('*/api/patients/7/medical-extract', async ({ request }) => {
    asked.push(await request.json())
    return HttpResponse.json(extract)
  }))
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  client.setQueryData(['me'], me)
  render(<QueryClientProvider client={client}><MedicalExtractButton patientId={7} /></QueryClientProvider>)
  // Без нажатия — ни запроса, ни записи в журнал
  await userEvent.click(screen.getByRole('button', { name: '🖨 Выписка' }))
  await userEvent.click(within(screen.getByRole('form', { name: 'Выписка из медкарты' })).getByRole('button', { name: '🖨 Распечатать' }))
  const sheet = await screen.findByRole('dialog', { name: 'Печать: Выписка из медкарты' })
  expect(asked).toEqual([{ from: addDays(todayIn(), -365), to: todayIn() }])
  expect(sheet).toHaveTextContent('Асель Вымышленная')
  expect(sheet).toHaveTextContent('04.05.1990')
  expect(sheet).toHaveTextContent('⚠️ Аллергия: лидокаин')
  // У приёма — диагноз и лечение; пустые приёмы не печатаются, но посчитаны
  expect(sheet).toHaveTextContent('Диагноз: K02.1 Кариес дентина, зуб 36; K04.0 Пульпит (предв.); глубокий')
  expect(sheet).toHaveTextContent('Лечение: пломба, полировка')
  expect(sheet).toHaveTextContent('Приёмов за период3')
  expect(sheet).toHaveTextContent('Пломба (зуб 36)')
  expect(sheet).toHaveTextContent('Тестомицин 500 мг — после еды · 5 дн.')
  expect(sheet).toHaveTextContent('Врач ______________ Врач Выписок')
})

test('нет прав (регистратура) — текст сервера под кнопкой', async () => {
  server.use(http.post('*/api/patients/7/medical-extract', () => HttpResponse.json(
    { status: 403, title: 'Forbidden', detail: 'Карту зубов видят врачи, у которых был приём с этим пациентом, и руководитель' }, { status: 403 })))
  const client = new QueryClient()
  render(<QueryClientProvider client={client}><MedicalExtractButton patientId={7} /></QueryClientProvider>)
  await userEvent.click(screen.getByRole('button', { name: '🖨 Выписка' }))
  await userEvent.click(screen.getByRole('button', { name: '🖨 Распечатать' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Карту зубов видят врачи')
})

test('период чипом: «3 года» — без календаря', async () => {
  const asked: unknown[] = []
  server.use(http.post('*/api/patients/5/medical-extract', async ({ request }) => {
    asked.push(await request.json())
    return HttpResponse.json(extract)
  }))
  render(<QueryClientProvider client={new QueryClient()}><MedicalExtractButton patientId={5} /></QueryClientProvider>)
  await userEvent.click(screen.getByRole('button', { name: '🖨 Выписка' }))
  await userEvent.click(screen.getByRole('button', { name: '3 года' }))
  await userEvent.click(screen.getByRole('button', { name: '🖨 Распечатать' }))
  expect(asked).toEqual([{ from: addDays(todayIn(), -365 * 3), to: todayIn() }])
})

test('приём без диагноза остаётся (заметка без «Лечения» — как есть); без имени врача — место под имя', async () => {
  server.use(http.post('*/api/patients/7/medical-extract', () => HttpResponse.json({
    ...extract, doctorName: undefined, alerts: [],
    visits: [...extract.visits, { appointmentId: 6, startAt: '2026-12-01T05:00:00Z', diagnoses: [], note: 'Жалобы: болит', services: [], prescriptions: [] }],
  } satisfies Schemas['MedicalExtractsExtract'])))
  render(<QueryClientProvider client={new QueryClient()}><MedicalExtractButton patientId={7} /></QueryClientProvider>)
  await userEvent.click(screen.getByRole('button', { name: '🖨 Выписка' }))
  await userEvent.click(screen.getByRole('button', { name: '🖨 Распечатать' }))
  const sheet = await screen.findByRole('dialog', { name: 'Печать: Выписка из медкарты' })
  expect(sheet).toHaveTextContent('Не отмечено')
  expect(sheet).toHaveTextContent('01.12.2026')
  expect(sheet).toHaveTextContent('Жалобы: болит')
  expect(sheet).toHaveTextContent('Врач ______________ ________')
})

test('за период нет диагнозов — не лист, а подсказка; «Распечатать» — после смены срока', async () => {
  const asked: unknown[] = []
  server.use(http.post('*/api/patients/7/medical-extract', async ({ request }) => {
    asked.push(await request.json())
    return HttpResponse.json({ ...extract, diagnoses: [], visits: [{ ...extract.visits[0]!, diagnoses: [] }] } satisfies Schemas['MedicalExtractsExtract'])
  }))
  render(<QueryClientProvider client={new QueryClient()}><MedicalExtractButton patientId={7} /></QueryClientProvider>)
  await userEvent.click(screen.getByRole('button', { name: '🖨 Выписка' }))
  await userEvent.click(screen.getByRole('button', { name: 'Полгода' }))
  const print = screen.getByRole('button', { name: '🖨 Распечатать' })
  await userEvent.click(print)
  expect(await screen.findByRole('status')).toHaveTextContent('За этот период нет диагнозов — выберите больший срок или поставьте диагноз в заметке о приёме')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(print).toBeDisabled()
  await userEvent.click(screen.getByRole('button', { name: '3 года' }))
  expect(print).toBeEnabled()
  expect(asked).toHaveLength(1)
})

test('кнопка «🖨 Выписка» — только когда у пациента есть диагноз', () => {
  const note = (sections: Schemas['NoteSections'] | undefined) => ({ appointmentId: 1, note: 'x', sections, editable: true }) as Schemas['VisitNoteView']
  expect(hasDiagnosis(undefined)).toBe(false)
  expect(hasDiagnosis([note(undefined), note({ treatment: 'пломба' }), note({ diagnosis: '  ' })])).toBe(false)
  expect(hasDiagnosis([note({ diagnosisCodes: [{ code: 'K02.1', title: 'Кариес дентина' }] })])).toBe(true)
  expect(hasDiagnosis([note({ diagnosis: 'кариес' })])).toBe(true)
})

test('медкарта: нет диагнозов — кнопки «🖨 Выписка» нет; диагноз в заметке — кнопка есть', async () => {
  let served = 0
  let notes: Schemas['VisitNoteView'][] = [{ appointmentId: 1, note: 'Лечение: пломба', sections: { treatment: 'пломба' }, editable: true }]
  server.use(
    http.get('*/api/patients/7/teeth', () => HttpResponse.json([])),
    http.get('*/api/patients/7/plan', () => HttpResponse.json([])),
    http.get('*/api/patients/7/teeth/history', () => HttpResponse.json([])),
    http.get('*/api/patients/7/notes', () => { served++; return HttpResponse.json(notes) }),
    http.get('*/api/patients/7/anamnesis', () => HttpResponse.json({})),
    http.get('*/api/anamnesis/questions', () => HttpResponse.json([])),
    http.get('*/api/service-types', () => HttpResponse.json([])),
  )
  const patient: Schemas['PatientView'] = { id: 7, fullName: 'Асель Вымышленная', telegram: false }
  const first = render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MedicalRecord patient={patient} onBack={() => {}} /></QueryClientProvider>)
  await screen.findByRole('tablist', { name: 'Разделы медкарты' })
  await waitFor(() => expect(served).toBe(1))
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.queryByRole('button', { name: '🖨 Выписка' })).not.toBeInTheDocument()
  first.unmount()
  notes = [{ appointmentId: 1, note: 'Диагноз: K02.1 Кариес дентина', sections: { diagnosisCodes: [{ code: 'K02.1', title: 'Кариес дентина' }] }, editable: true }]
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MedicalRecord patient={patient} onBack={() => {}} /></QueryClientProvider>)
  expect(await screen.findByRole('button', { name: '🖨 Выписка' })).toBeInTheDocument()
})
