import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { StepFiles, StepPdfAttach } from './PlanStepFiles'

type StepFile = Schemas['PlanStepFilesStepFile']

/** PDF планировщика у этапа плана (V389 бэкенда): прикрепить только PDF, «Показать пациенту», удалить. Данные вымышленные. */
const STEP = { id: 9, title: 'All-on-4: 4 импланта', stage: 1 } as Schemas['TreatmentStepView']
const FILE: StepFile = { id: 41, stepId: 9, sizeBytes: 1_258_291, createdAt: '2026-12-09T05:00:00Z', createdBy: 'Айгерим Садыкова',
  shownToPatient: false, canDelete: true }

function wrap(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

test('«Прикрепить PDF»: .bsp не берём, PDF уходит без имени файла и с «показать пациенту»', async () => {
  const sent: FormData[] = []
  server.use(http.post('*/api/patients/2/plan/9/files', async ({ request }) => {
    sent.push(await request.formData())
    return HttpResponse.json({ ...FILE, shownToPatient: true } satisfies StepFile, { status: 201 })
  }))
  const done = vi.fn()
  wrap(<StepPdfAttach patientId={2} step={STEP} onDone={done} />)
  const form = screen.getByRole('form', { name: 'PDF к этапу: All-on-4: 4 импланта' })
  const input = within(form).getByLabelText('PDF-файл')
  await userEvent.upload(input, new File(['BSP'], 'case.bsp', { type: 'application/octet-stream' }), { applyAccept: false })
  expect(within(form).getByRole('alert')).toHaveTextContent('.bsp')
  expect(within(form).getByRole('button', { name: 'Прикрепить' })).toBeDisabled()

  await userEvent.upload(input, new File(['%PDF-1.7'], 'Familiya_report.pdf', { type: 'application/pdf' }))
  await userEvent.click(within(form).getByRole('checkbox', { name: 'Показать пациенту в плане' }))
  await userEvent.click(within(form).getByRole('button', { name: 'Прикрепить' }))
  await waitFor(() => expect(done).toHaveBeenCalled())
  expect(sent[0]!.get('shownToPatient')).toBe('true')
  expect((sent[0]!.get('file') as File).name).not.toContain('Familiya')
})

test('под этапом: размер, «Показать пациенту» и «Удалить» после подтверждения; ассистенту — только открыть', async () => {
  const calls: unknown[] = []
  server.use(
    http.put('*/api/patients/2/plan/files/41', async ({ request }) => {
      const body = (await request.json()) as Schemas['PlanStepFilesVisibility']
      calls.push(body)
      return HttpResponse.json({ ...FILE, shownToPatient: body.shownToPatient } satisfies StepFile)
    }),
    http.delete('*/api/patients/2/plan/files/41', () => {
      calls.push('delete')
      return new HttpResponse(null, { status: 204 })
    }),
  )
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  const { unmount } = wrap(<StepFiles patientId={2} files={[FILE]} readOnly={false} />)
  const list = screen.getByRole('list', { name: 'PDF к этапу' })
  expect(list).toHaveTextContent('1,2 МБ · Айгерим Садыкова')
  await userEvent.click(within(list).getByRole('checkbox', { name: 'Показать пациенту' }))
  await userEvent.click(within(list).getByRole('button', { name: 'Удалить' }))
  await waitFor(() => expect(calls).toEqual([{ shownToPatient: true }, 'delete']))
  unmount()

  wrap(<StepFiles patientId={2} files={[FILE]} readOnly />)
  expect(screen.getByRole('button', { name: 'Открыть PDF' })).toBeInTheDocument()
  expect(screen.getByRole('checkbox', { name: 'Показать пациенту' })).toBeDisabled()
  expect(screen.queryByRole('button', { name: 'Удалить' })).not.toBeInTheDocument()
})
