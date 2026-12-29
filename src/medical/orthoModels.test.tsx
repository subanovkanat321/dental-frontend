import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { OrthoModelsSection } from './OrthoModels'
import { anteriorRatio, LOWER, overallRatio, parseMm, spaceLeft, UPPER } from './orthoModels'

/** Расчёт моделей: Болтон и место в дуге. Числа вымышленные, посчитаны вручную. */
const width = (upper: number[], lower: number[]) => Object.fromEntries([
  ...UPPER.map((n, i) => [n, upper[i]!]), ...LOWER.map((n, i) => [n, lower[i]!])])
// Верх: передние 48, все 100; низ: передние 37, все 91,3
const EVEN = width([10, 8, 8, 8, 7.5, 8.5, 8.5, 7.5, 8, 8, 8, 10], [11.15, 8, 8, 7, 6, 5.5, 5.5, 6, 7, 8, 8, 11.15])

test('Болтон: норма — «ok»; нижние передние шире — избыток внизу в мм; без одного зуба не считается', () => {
  expect(overallRatio(EVEN)).toMatchObject({ percent: 91.3, level: 'ok' })
  expect(anteriorRatio(EVEN)).toMatchObject({ percent: 77.1, level: 'ok' })
  // 41 / 48 = 85,4 %; нужно 48 × 0,772 = 37,1 → лишние 3,9 мм внизу
  expect(anteriorRatio({ ...EVEN, 43: 9, 33: 9 })).toEqual({ percent: 85.4, excess: { jaw: 'LOWER', mm: 3.9 }, level: 'big' })
  expect(anteriorRatio({ ...EVEN, 13: undefined })).toBeNull()
})

test('место в дуге: минус — не хватает; шестёрки не в счёт; запятая и точка — одно число', () => {
  expect(spaceLeft(UPPER, EVEN, 75.5)).toBe(-4.5)
  expect(spaceLeft(UPPER, { ...EVEN, 16: undefined }, 80)).toBe(0)
  expect(spaceLeft(UPPER, EVEN, undefined)).toBeNull()
  expect(parseMm('8,5')).toBe(8.5)
  expect(parseMm('8.5')).toBe(8.5)
  expect(parseMm(' ')).toBeUndefined()
  expect(parseMm('абв')).toBeUndefined()
})

const show = (readOnly = false) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <OrthoModelsSection patientId={7} readOnly={readOnly} />
  </QueryClientProvider>)

test('новый замер: Enter ведёт к следующему зубу, итог сразу; сохранили — строка с итогом в списке', async () => {
  let items: Schemas['OrthoModelsModel'][] = []
  const sent: Schemas['OrthoModelsModelRequest'][] = []
  server.use(
    http.get('*/api/patients/7/ortho/models', () => HttpResponse.json({ items } satisfies Schemas['OrthoModelsModels'])),
    http.put('*/api/patients/7/ortho/models', async ({ request }) => {
      const b = (await request.json()) as Schemas['OrthoModelsModelRequest']
      sent.push(b)
      items = [{ id: 3, day: b.day!, widths: b.widths!, upperSpace: b.upperSpace }]
      return HttpResponse.json({ items } satisfies Schemas['OrthoModelsModels'])
    }),
  )
  const user = userEvent.setup()
  show()
  await user.click(await screen.findByRole('button', { name: '＋ Расчёт моделей' }))
  const sheet = screen.getByRole('dialog', { name: 'Расчёт моделей' })
  await user.click(within(sheet).getByLabelText('Ширина зуба 16, мм'))
  for (const n of [...UPPER, ...LOWER]) await user.keyboard(`${String(EVEN[n]).replace('.', ',')}{Enter}`)
  expect(within(sheet).getByLabelText('Место в верхней дуге, мм')).toHaveFocus()
  await user.keyboard('75,5')
  const result = within(sheet).getByRole('region', { name: 'Итог' })
  expect(result).toHaveTextContent('Все двенадцать91,3 % · в норме')
  expect(result).toHaveTextContent('Верхняя дугане хватает 4,5 мм')
  await user.click(within(sheet).getByRole('button', { name: 'Сохранить замер' }))
  expect(await screen.findByText(/Болтон 91,3 %: в норме · верх: не хватает 4,5 мм/)).toBeInTheDocument()
  expect(sent[0]).toMatchObject({ upperSpace: 75.5, widths: { 16: 10, 46: 11.15 } })
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('ассистент: замеров нет — блока нет; есть — только смотрит', async () => {
  server.use(http.get('*/api/patients/7/ortho/models', () => HttpResponse.json(
    { items: [{ id: 3, day: '2026-11-01', widths: { 11: 8.5 } }] } satisfies Schemas['OrthoModelsModels'])))
  show(true)
  await userEvent.click(await screen.findByRole('button', { name: /измерены не все зубы/ }))
  expect(screen.getByLabelText('Ширина зуба 11, мм')).toHaveAttribute('readonly')
  expect(screen.queryByRole('button', { name: 'Сохранить замер' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '＋ Расчёт моделей' })).not.toBeInTheDocument()
})
