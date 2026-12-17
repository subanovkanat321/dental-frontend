import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { modelOf } from '../tooth3d/scene'
import { server } from '../test/server'
import { BigToothPreview } from './BigTooth'
import { legendOf, toothName, treatmentStory } from './bigToothText'

/** «Зуб крупно»: окно из рисунка зуба, подписи цветов, история зуба внутри. Врачи вымышленные. В jsdom нет WebGL — плоская схема. */
const CARD: Schemas['ToothHistoryCard'] = {
  number: 36,
  events: [{
    kind: 'VISIT', at: '2026-01-12T04:00:00Z', appointmentId: 8, firstVisit: true, doctorName: 'Иванова', authorName: 'Иванова',
    state: 'FILLING', surfaces: ['O'], endo: 'NONE', canals: [], services: ['Лечение кариеса'], files: [],
  }],
  files: [],
}

function renderPreview(patientId: number | null = 5) {
  server.use(http.get('*/api/patients/5/teeth/36/history', () => HttpResponse.json(CARD)))
  render(
    <QueryClientProvider client={createQueryClient({ queries: { retry: false } })}>
      <BigToothPreview number={36} patientId={patientId} phone={null}
        look={{ state: 'FILLING', surfaces: ['M', 'O'], endo: 'CANALS_FILLED', canals: [{ name: 'МЩ', lengthMm: 20.5 }] }} />
    </QueryClientProvider>,
  )
}

test('название зуба: постоянный и молочный', () => {
  expect(toothName(36)).toBe('первый моляр, низ слева')
  expect(toothName(11)).toBe('центральный резец, верх справа')
  expect(toothName(54)).toBe('молочный первый моляр, верх справа')
  expect(toothName(83)).toBe('молочный клык, низ справа')
  expect(toothName(73)).toBe('молочный клык, низ слева')
})

test('подписи цветов — только то, что есть на зубе, поверхности словами', () => {
  expect(legendOf(36, { state: 'CARIES', surfaces: ['O', 'M'] }).map((l) => l.text)).toEqual(['Кариес: мезиальная, окклюзионная', 'Живой нерв (пульпа)'])
  expect(legendOf(16, { state: 'CROWN', endo: 'CANALS_FILLED' }).map((l) => l.text)).toEqual(['Коронка', 'Каналы запломбированы'])
  expect(legendOf(46, { state: 'IMPLANT', endo: 'CANALS_FILLED' }).map((l) => l.text)).toEqual(['Имплант с коронкой'])
  expect(legendOf(26, { state: 'MISSING' }).map((l) => l.text)).toEqual(['Зуба нет — заштрихован только контур'])
  expect(legendOf(21, { state: 'HEALTHY', endo: 'PULP_REMOVED' }).map((l) => l.text)).toEqual(['Нерв удалён, каналы пустые'])
})

test('модель зуба: постоянный — своя, молочный — того же места поменьше, чужой номер — нет', () => {
  expect(modelOf(36)).toEqual({ fdi: 36, scale: 1 })
  expect(modelOf(55)).toEqual({ fdi: 16, scale: 0.78 })
  expect(modelOf(73)).toEqual({ fdi: 33, scale: 0.78 })
  expect(modelOf(19)).toBeNull()
  expect(modelOf(56)).toBeNull()
})

test('нажали рисунок зуба — зуб крупно: название, цвета, «сейчас», история; Escape закрывает', async () => {
  renderPreview()
  await userEvent.click(screen.getByRole('button', { name: 'Открыть зуб 36 крупно' }))
  const dialog = screen.getByRole('dialog', { name: 'Зуб 36 крупно' })
  expect(within(dialog).getByRole('heading', { name: 'Зуб 36' })).toBeInTheDocument()
  expect(within(dialog).getByText('первый моляр, низ слева')).toBeInTheDocument()
  const legend = within(dialog).getByRole('list', { name: 'Что на зубе' })
  expect(within(legend).getByText('Пломба: мезиальная, окклюзионная')).toBeInTheDocument()
  expect(within(legend).getByText('Каналы запломбированы')).toBeInTheDocument()
  const now = within(dialog).getByRole('region', { name: 'Сейчас на карте' })
  expect(now).toHaveTextContent('Пломба (МО), каналы запломбированы')
  expect(now).toHaveTextContent('Каналы: 1 канал · МЩ 20,5 мм')
  expect(await within(dialog).findByRole('region', { name: 'История зуба 36' })).toHaveTextContent('Иванова')
  // В jsdom нет WebGL: вместо 3D — тот же зуб схемой, без подсказки «поверните»
  expect(within(dialog).queryByText(/Поверните пальцем/)).not.toBeInTheDocument()
  // «Как лечили» без 3D — списком в «Сейчас»
  expect(within(now).getByRole('list')).toHaveTextContent('Был кариес')
  expect(within(now).getAllByRole('listitem')).toHaveLength(6)
  await userEvent.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('без пациента (приём без карты) — зуб крупно без истории', async () => {
  renderPreview(null)
  await userEvent.click(screen.getByRole('button', { name: 'Открыть зуб 36 крупно' }))
  const dialog = screen.getByRole('dialog', { name: 'Зуб 36 крупно' })
  expect(within(dialog).queryByRole('region', { name: 'История зуба 36' })).not.toBeInTheDocument()
  await userEvent.click(within(dialog).getByRole('button', { name: 'Закрыть' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('«Как лечили»: шаги по карте в порядке лечения, лечить нечего — пусто', () => {
  const steps = (look: Parameters<typeof treatmentStory>[0]) => treatmentStory(look).map((s) => s.step)
  expect(steps({ state: 'FILLING', endo: 'CANALS_FILLED' })).toEqual(['caries', 'clean', 'pulpitis', 'nerve', 'canals', 'fill'])
  expect(steps({ state: 'FILLING' })).toEqual(['caries', 'clean', 'fill'])
  expect(steps({ state: 'CROWN', endo: 'CANALS_FILLED' })).toEqual(['pulpitis', 'nerve', 'canals', 'prep', 'crown'])
  expect(steps({ state: 'TREATING', endo: 'PULP_REMOVED' })).toEqual(['pulpitis', 'nerve'])
  expect(steps({ state: 'IMPLANT' })).toEqual(['socket', 'implant', 'implantCrown'])
  expect(steps({ state: 'CARIES' })).toEqual([])
  expect(steps({ state: 'HEALTHY' })).toEqual([])
  expect(steps({ state: 'MISSING', endo: 'CANALS_FILLED' })).toEqual(['extract'])
  expect(treatmentStory({ state: 'CROWN' })[1]!.text).toMatch(/коронку/)
})

test('без плана по зубу — переключателя «Как будем лечить» нет', async () => {
  renderPreview()
  await userEvent.click(screen.getByRole('button', { name: 'Открыть зуб 36 крупно' }))
  expect(within(screen.getByRole('dialog')).queryByRole('button', { name: 'Как будем лечить' })).not.toBeInTheDocument()
})
