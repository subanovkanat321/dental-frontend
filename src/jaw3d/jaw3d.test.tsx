import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { vi } from 'vitest'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { server } from '../test/server'
import { PatientJaw3d } from '../medical/PatientJaw3d'
import { JAW_PAINT, jawLayers, jawLegend, jawPaint, jawSlots, lookOf } from './model'

/** «Зубы в 3D»: зубы цветом по карте. Пациенты и врачи вымышленные. Сам three.js в jsdom не работает — холст подменён. */

vi.mock('../atlas/webgl', () => ({ hasWebGL: () => true }))
// Холст: вместо 3D — кнопки «нажать зуб на модели» (место челюсти)
vi.mock('./JawViewer', () => ({
  default: ({ onPick, label, paint }: { onPick: (slot: number) => void; label: { number: string; text: string } | null; paint: ReadonlyMap<number, { faded?: boolean; primary?: boolean }> }) => (
    <div>
      <span>бледных: {[...paint.values()].filter((p) => p.faded).length}</span>
      <span>молочных: {[...paint.values()].filter((p) => p.primary).length}</span>
      <button type="button" onClick={() => onPick(36)}>модель: место 36</button>
      <button type="button" onClick={() => onPick(55 - 40)}>модель: место 15</button>
      {label && <span>метка {label.number} · {label.text}</span>}
    </div>
  ),
}))

test('вид зуба по состоянию: кариес, леченые, коронка, имплант, нет зуба, под наблюдением', () => {
  expect(lookOf('CARIES', 'NONE')).toBe('caries')
  expect(lookOf('TREATING', null)).toBe('treating')
  expect(lookOf('FILLING', null)).toBe('treated')
  expect(lookOf('HEALTHY', 'CANALS_FILLED')).toBe('treated')
  expect(lookOf('CROWN', 'CANALS_FILLED')).toBe('crown')
  expect(lookOf('IMPLANT', null)).toBe('implant')
  expect(lookOf('MISSING', null)).toBe('missing')
  expect(lookOf(null, null)).toBe('healthy')
  // Наблюдение красит только здоровый зуб: у кариеса важнее кариес
  expect(lookOf('HEALTHY', 'NONE', true)).toBe('watch')
  expect(lookOf('CARIES', 'NONE', true)).toBe('caries')
})

test('32 места челюсти: цвет, спрятанный удалённый зуб, каналы у леченых', () => {
  const slots = jawSlots([
    { number: 36, state: 'CARIES' }, { number: 46, state: 'MISSING' }, { number: 26, state: 'CROWN', endo: 'CANALS_FILLED' },
    { number: 11, state: 'IMPLANT', endo: 'CANALS_FILLED' },
  ], 'PERMANENT', new Set([47]))
  expect(slots.size).toBe(32)
  expect(slots.get(36)).toEqual({ number: 36, look: 'caries', canals: false, primary: false })
  expect(slots.get(47)?.look).toBe('watch')
  expect(slots.get(26)).toEqual({ number: 26, look: 'crown', canals: true, primary: false })
  // У импланта каналов нет, даже если в карте остались
  expect(slots.get(11)?.canals).toBe(false)
  const paint = jawPaint(slots)
  expect(paint.get(46)).toMatchObject({ hidden: true })
  expect(paint.get(36)).toMatchObject({ color: JAW_PAINT.caries.color })
  expect(paint.get(26)).toMatchObject({ metal: true, canals: true })
  expect(jawLegend(slots)).toEqual([
    { look: 'caries', count: 1 }, { look: 'watch', count: 1 }, { look: 'crown', count: 1 }, { look: 'implant', count: 1 },
    { look: 'missing', count: 1 }, { look: 'healthy', count: 27 },
  ])
})

test('сменный прикус: молочный зуб стоит на месте постоянного; молочный — моляров 6–8 нет', () => {
  const mixed = jawSlots([{ number: 55, state: 'CARIES' }], 'MIXED')
  expect(mixed.get(15)).toMatchObject({ number: 55, look: 'caries' })
  expect(mixed.get(16)).toMatchObject({ number: 16, look: 'healthy' })
  const primary = jawSlots([], 'PRIMARY')
  expect(primary.get(16)).toEqual({ number: null, look: 'missing', canals: false, primary: false })
  // Пустые места молочного прикуса — не «удалённые зубы» в легенде
  expect(jawLegend(primary)).toEqual([{ look: 'healthy', count: 20 }])
})

test('молочные зубы на 3D: в молочном прикусе 20 мест 51–85 меньше и моляры 6–8 спрятаны; в сменном — только выпавших ещё нет', () => {
  const primary = jawSlots([{ number: 74, state: 'FILLING', endo: 'CANALS_FILLED' }], 'PRIMARY')
  const kids = [...primary].filter(([, s]) => s.primary)
  expect(kids.map(([, s]) => s.number).sort()).toEqual([
    51, 52, 53, 54, 55, 61, 62, 63, 64, 65, 71, 72, 73, 74, 75, 81, 82, 83, 84, 85,
  ])
  // Место → номер: 54 на месте 14 (премоляра, который придёт на смену), 85 — на месте 45
  expect(primary.get(14)?.number).toBe(54)
  expect(primary.get(45)?.number).toBe(85)
  expect(primary.get(34)).toEqual({ number: 74, look: 'treated', canals: true, primary: true })
  const paint = jawPaint(primary)
  expect([...paint.values()].filter((p) => p.primary)).toHaveLength(20)
  expect([16, 17, 18, 26, 36, 46, 48].map((s) => paint.get(s)?.hidden)).toEqual([true, true, true, true, true, true, true])
  expect(paint.get(34)).toMatchObject({ primary: true, canals: true })

  // Сменный: 11 прорезался (отмечен на карте) — постоянный; 51 рядом с ним уже не рисуем; 61 ещё стоит — молочный
  const mixed = jawSlots([{ number: 11, state: 'HEALTHY' }, { number: 51, state: 'MISSING' }, { number: 65, state: 'CARIES' }], 'MIXED')
  expect(mixed.get(11)).toMatchObject({ number: 11, primary: false })
  expect(mixed.get(21)).toMatchObject({ number: 61, primary: true })
  expect(mixed.get(25)).toMatchObject({ number: 65, look: 'caries', primary: true })
  expect(mixed.get(26)).toMatchObject({ number: 26, primary: false })
  expect(jawPaint(mixed).get(11)?.primary).toBeUndefined()
  // Постоянный прикус — ни одного молочного
  expect([...jawPaint(jawSlots([], 'PERMANENT')).values()].some((p) => p.primary)).toBe(false)
})

/** Окно читает пародонтальную карту пациента: свой клиент запросов и ответ сервера (по умолчанию — осмотров нет). */
function renderJaw(ui: React.ReactElement, perio: Schemas['PerioTooth'][] = []) {
  server.use(http.get('*/api/patients/1/perio', () => HttpResponse.json({ teeth: perio } satisfies Schemas['PerioCard'])))
  return render(<QueryClientProvider client={createQueryClient()}>{ui}</QueryClientProvider>)
}

const TEETH: Schemas['ToothView'][] = [
  { number: 36, state: 'CARIES', surfaces: ['O', 'D'], note: 'Тест: глубокая', updatedAt: '2026-12-10T05:00:00Z', doctorName: 'Иванова', endo: 'NONE' },
  { number: 26, state: 'CROWN', endo: 'CANALS_FILLED' },
]
const WATCH = {
  id: 9, title: 'Пересмотреть зуб 47: начальный кариес', status: 'OPEN', assigneeId: 1, assigneeName: 'Иванова', createdById: 1,
  createdByName: 'Иванова', createdAt: '2026-12-01T05:00:00Z', dueAt: '2027-06-01T03:00:00Z', overdue: false, mine: true, canEdit: true, tooth: 47,
} satisfies Schemas['TaskView']

test('врач: окно «Зубы в 3D» — легенда с числом зубов, нажал зуб — что на нём, «Открыть на карте»', async () => {
  const user = userEvent.setup()
  const onTooth = vi.fn()
  const onClose = vi.fn()
  renderJaw(<PatientJaw3d patientId={1} teeth={TEETH} dentition="PERMANENT" watches={new Map([[47, WATCH]])} onTooth={onTooth} onClose={onClose} />)
  const dialog = screen.getByRole('dialog', { name: 'Зубы в 3D' })
  const legend = within(dialog).getByRole('list', { name: 'Цвета зубов' })
  expect(legend).toHaveTextContent('Кариес · 1')
  expect(legend).toHaveTextContent('Под наблюдением · 1')
  expect(legend).toHaveTextContent('Коронка · 1')
  expect(legend).toHaveTextContent('Здоров · 29')
  expect(dialog).toHaveTextContent('Нажмите зуб на модели')

  await user.click(await screen.findByRole('button', { name: 'модель: место 36' }))
  const card = screen.getByRole('region', { name: 'Зуб 36' })
  expect(card).toHaveTextContent('Кариес (ОД)')
  expect(card).toHaveTextContent('Заметка: Тест: глубокая')
  expect(card).toHaveTextContent('Иванова')
  expect(screen.getByText('метка 36 · Кариес')).toBeInTheDocument()
  await user.click(within(card).getByRole('button', { name: 'Открыть на карте' }))
  expect(onTooth).toHaveBeenCalledWith(36)

  await user.click(screen.getByRole('button', { name: 'Корни и каналы' }))
  expect(screen.getByRole('button', { name: 'Корни и каналы' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(screen.getByRole('button', { name: 'Закрыть' }))
  expect(onClose).toHaveBeenCalled()
})

test('ребёнок: модель получает 20 молочных зубов, у зуба — табличка «55 · Здоров»', async () => {
  const user = userEvent.setup()
  renderJaw(<PatientJaw3d patientId={1} teeth={[]} dentition="PRIMARY" watches={new Map()} onTooth={vi.fn()} onClose={vi.fn()} />)
  expect(await screen.findByText('молочных: 20')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'модель: место 15' }))
  expect(screen.getByText('метка 55 · Здоров')).toBeInTheDocument()
})

test('слои: «Проблемы», «Пломбы и коронки», «Каналы», «Импланты» — только те, что есть; остальные зубы бледные', () => {
  const slots = jawSlots([
    { number: 36, state: 'CARIES' }, { number: 46, state: 'MISSING' }, { number: 26, state: 'CROWN', endo: 'CANALS_FILLED' },
    { number: 25, state: 'FILLING' },
  ], 'PERMANENT', new Set([47]))
  expect(jawLayers(slots)).toEqual([
    { layer: 'problems', count: 2 }, { layer: 'restorations', count: 2 }, { layer: 'canals', count: 1 },
  ])
  const problems = jawPaint(slots, 'problems')
  expect(problems.get(36)?.faded).toBeUndefined()
  expect(problems.get(47)?.faded).toBeUndefined()
  expect(problems.get(11)?.faded).toBe(true)
  // Удалённый зуб и так спрятан — не «бледный»
  expect(problems.get(46)).toMatchObject({ hidden: true })
  expect(problems.get(46)?.faded).toBeUndefined()
  expect([...jawPaint(slots, 'canals').values()].filter((p) => !p.faded && !p.hidden)).toHaveLength(1)
  expect([...jawPaint(slots).values()].some((p) => p.faded)).toBe(false)
})

test('врач: фишка «Проблемы» гасит остальные зубы, «Всё» — снова все цветом', async () => {
  const user = userEvent.setup()
  renderJaw(<PatientJaw3d patientId={1} teeth={TEETH} dentition="PERMANENT" watches={new Map([[47, WATCH]])} onTooth={vi.fn()} onClose={vi.fn()} />)
  const chips = screen.getByRole('group', { name: 'Что показать на модели' })
  expect(within(chips).getAllByRole('button').map((b) => b.textContent)).toEqual(['Всё', 'Проблемы · 2', 'Пломбы и коронки · 1', 'Каналы · 1'])
  expect(await screen.findByText('бледных: 0')).toBeInTheDocument()
  await user.click(within(chips).getByRole('button', { name: /Проблемы/ }))
  expect(within(chips).getByRole('button', { name: /Проблемы/ })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByText('бледных: 30')).toBeInTheDocument()
  await user.click(within(chips).getByRole('button', { name: 'Всё' }))
  expect(screen.getByText('бледных: 0')).toBeInTheDocument()
})

test('зуб здоров на карте, но в плане лечения — «В плане»; больной зуб остаётся больным; в легенде и слое «Проблемы» считаются', () => {
  const slots = jawSlots([{ number: 36, state: 'HEALTHY' }, { number: 46, state: 'CARIES' }, { number: 11, state: 'HEALTHY' }], 'PERMANENT', new Set(), new Set([36, 46]))
  expect(slots.get(36)?.look).toBe('planned')
  expect(slots.get(46)?.look).toBe('caries')
  expect(slots.get(11)?.look).toBe('healthy')
  const legend = jawLegend(slots)
  expect(legend.find((l) => l.look === 'planned')?.count).toBe(1)
  expect(jawLayers(slots).find((l) => l.layer === 'problems')?.count).toBe(2)
})

test('пародонт: слой «Пародонт» только у зубов с карманом от 4 мм, у зуба — таблица глубин и кнопка внести', async () => {
  const user = userEvent.setup()
  renderJaw(<PatientJaw3d patientId={1} teeth={TEETH} dentition="PERMANENT" watches={new Map()} onTooth={vi.fn()} onClose={vi.fn()} />, [
    { number: 36, depths: [3, 5, 4, 2, 6, 3], bleeding: true, mobility: 1, examinedAt: '2026-12-22T05:00:00Z' },
    { number: 11, depths: [2, 2, 2, 2, 2, 2], bleeding: false, mobility: 0, examinedAt: '2026-12-22T05:00:00Z' },
  ])
  const dialog = screen.getByRole('dialog', { name: 'Зубы в 3D' })
  // Слой есть, потому что у одного зуба (36) карман; зуб 11 с нормой в слой не входит
  expect(await within(dialog).findByRole('button', { name: /Пародонт/ })).toHaveTextContent('Пародонт · 1')
  await user.click(await screen.findByRole('button', { name: 'модель: место 36' }))
  const card = screen.getByRole('region', { name: 'Зуб 36' })
  expect(await within(card).findByLabelText('Пародонт, зуб 36')).toHaveTextContent('до 6 мм — глубокий карман, кровоточит, подвижность 1')
  expect(within(card).getByRole('button', { name: 'Пародонт: изменить' })).toBeInTheDocument()
})
