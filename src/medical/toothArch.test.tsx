import { QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { layoutJaw } from './archLayout'
import { LOWER_ROW, UPPER_ROW } from './dentition'
import { MedicalRecord } from './MedicalRecord'
import { PlanTeethPicker } from './PlanTeethPicker'
import { resetTeethViewForTest } from './teethView'
import { server } from '../test/server'

// «Дуга» — зубная формула видом сверху вдоль челюсти. Пациенты вымышленные
type Tooth = Schemas['ToothView']
type Patient = Schemas['PatientView']

const ADULT: Patient = { id: 7, fullName: 'Вымышленный Эмир', birthDate: '1990-04-12', telegram: false }

function backend(teeth: Tooth[] = [], plan: Schemas['TreatmentStepView'][] = []) {
  const batches: unknown[] = []
  server.use(
    http.get('*/api/patients/7/teeth', () => HttpResponse.json(teeth)),
    http.post('*/api/patients/7/teeth/batch', async ({ request }) => {
      batches.push(await request.json())
      return HttpResponse.json(teeth)
    }),
    http.get('*/api/patients/7/plan', () => HttpResponse.json(plan)),
    http.get('*/api/patients/7/teeth/history', () => HttpResponse.json([])),
    http.get('*/api/patients/7/notes', () => HttpResponse.json([])),
    http.get('*/api/patients/7/files', () => HttpResponse.json([])),
    http.get('*/api/patients/7/anamnesis', () => HttpResponse.json({})),
    http.get('*/api/anamnesis/questions', () => HttpResponse.json([])),
    http.get('*/api/service-types', () => HttpResponse.json([])),
  )
  return batches
}

/** Как будто на этом устройстве уже выбрали «Дугу». */
function archView() {
  resetTeethViewForTest()
  localStorage.setItem('tish.teethView', 'arch')
}

function open(patient: Patient = ADULT, readOnly = false) {
  const client = createQueryClient({ queries: { retry: false } })
  return render(<QueryClientProvider client={client}>
    <MedicalRecord patient={patient} onBack={() => {}} readOnly={readOnly} />
  </QueryClientProvider>)
}

const tooth = (n: number) => screen.getByRole('button', { name: new RegExp(`^Зуб ${n}:`) })

test('раскладка: зубы по дуге — резцы спереди, моляры сзади, щёчной стороной наружу, чётные четверти зеркально', () => {
  const upper = layoutJaw(UPPER_ROW, true)
  const lower = layoutJaw(LOWER_ROW, false)
  const at = (j: typeof upper, n: number) => j.teeth.find((t) => t.n === n)!
  // Верхняя «∩»: 11 и 21 выше всех, 18 и 28 ниже; правая сторона пациента — слева на экране
  expect(at(upper, 11).y).toBeLessThan(at(upper, 16).y)
  expect(at(upper, 16).y).toBeLessThan(at(upper, 18).y)
  expect(at(upper, 18).x).toBeLessThan(0)
  expect(at(upper, 28).x).toBeGreaterThan(0)
  // Нижняя «U»: резцы внизу
  expect(at(lower, 41).y).toBeGreaterThan(at(lower, 46).y)
  // Поворот: передние почти прямо, моляры — поперёк (около ±90°)
  expect(Math.abs(at(upper, 11).angle)).toBeLessThan(15)
  expect(Math.abs(Math.abs(at(upper, 16).angle) - 90)).toBeLessThan(30)
  // Номер — снаружи дуги: дальше от середины, чем сам зуб
  for (const t of upper.teeth) expect(Math.hypot(t.lx, t.ly)).toBeGreaterThan(Math.hypot(t.x, t.y))
  // Размер по анатомии: верхний центральный резец шире бокового, моляр шире премоляра; нижний резец — самый узкий
  expect(at(upper, 11).w).toBeGreaterThan(at(upper, 12).w)
  expect(at(upper, 16).w).toBeGreaterThan(at(upper, 15).w)
  expect(at(lower, 41).w).toBeLessThan(at(lower, 46).w)
  expect(at(upper, 21).mirror).toBe(true)
  expect(at(upper, 11).mirror).toBe(false)
  // Соседи не наезжают: расстояние между центрами не меньше полусуммы ширин
  for (let i = 1; i < 8; i++) {
    const a = at(upper, 10 + i), b = at(upper, 11 + i)
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan((a.w + b.w) / 2 - 0.3)
  }
})

test('«Ряды / Дуга»: у врача по умолчанию ряды (2026-12-06); «Дуга» запоминается на устройстве', async () => {
  resetTeethViewForTest()
  backend()
  const first = open()
  expect(await screen.findByRole('button', { name: /^Зуб 16:/ })).toHaveClass('tooth')
  expect(screen.getByRole('button', { name: 'Ряды' })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(screen.getByRole('button', { name: 'Дуга' }))
  expect(localStorage.getItem('tish.teethView')).toBe('arch')
  expect(tooth(16)).toHaveClass('arch-tooth')
  first.unmount()
  // Снова открыли медкарту — выбранная вручную «Дуга» осталась
  resetTeethViewForTest()
  localStorage.setItem('tish.teethView', 'arch')
  open()
  expect(await screen.findByRole('button', { name: /^Зуб 16:/ })).toHaveClass('arch-tooth')
  expect(screen.getByRole('button', { name: 'Дуга' })).toHaveAttribute('aria-pressed', 'true')
})

test('дуга: состояние на рисунке и в подписи — как у рядов; нижняя челюсть — переключателем', async () => {
  archView()
  backend([
    { number: 16, state: 'TREATING', surfaces: [], endo: 'PULP_REMOVED' },
    { number: 15, state: 'CARIES', surfaces: ['M', 'O'] },
    { number: 21, state: 'FILLING', surfaces: [] },
    { number: 17, state: 'CROWN', surfaces: [] },
    { number: 46, state: 'IMPLANT', surfaces: [] },
    { number: 38, state: 'MISSING', surfaces: [] },
  ])
  open()
  const t16 = await screen.findByRole('button', { name: 'Зуб 16: Лечится, пульпа удалена' })
  expect(t16.querySelector('[data-part=treating]')).not.toBeNull()
  expect(t16.querySelector('[data-part=pulp-removed]')).not.toBeNull()
  const t15 = tooth(15)
  expect(t15).toHaveAccessibleName('Зуб 15: Кариес (МО)')
  expect(t15.querySelector('[data-surface=M]')).not.toBeNull()
  expect(t15.querySelector('[data-surface=O]')).not.toBeNull()
  expect(t15.querySelector('[data-surface=D]')).toBeNull()
  expect(tooth(21).querySelector('[data-part=filling]')).not.toBeNull()
  expect(tooth(17).querySelector('[data-part=crown]')).not.toBeNull()
  // Телефон (узкий экран) — одна челюсть: верхняя
  expect(screen.queryByRole('button', { name: /^Зуб 46:/ })).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: /^Нижняя$/ }))
  expect(tooth(46).querySelector('[data-part=implant]')).not.toBeNull()
  expect(tooth(38)).toHaveAccessibleName('Зуб 38: Удалён')
  expect(tooth(38).querySelector('[data-part=missing]')).not.toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Обе' }))
  expect(within(screen.getByRole('group', { name: 'Верхняя челюсть' })).getAllByRole('button', { name: /^Зуб/ })).toHaveLength(16)
  expect(within(screen.getByRole('group', { name: 'Нижняя челюсть' })).getAllByRole('button', { name: /^Зуб/ })).toHaveLength(16)
})

test('дуга: нажали зуб — тот же редактор зуба, что у рядов', async () => {
  archView()
  backend([{ number: 26, state: 'CARIES', surfaces: [] }])
  open()
  await userEvent.click(await screen.findByRole('button', { name: /^Зуб 26:/ }))
  const editor = screen.getByRole('form', { name: 'Зуб 26' })
  expect(within(editor).getByRole('button', { name: /Кариес/ })).toHaveAttribute('aria-pressed', 'true')
  expect(tooth(26)).toHaveAttribute('aria-pressed', 'true')
  expect(tooth(26)).toHaveClass('active')
})

test('дуга: нажали зуб и провели пальцем по соседним — выбраны они, общее действие одним запросом', async () => {
  archView()
  const batches = backend()
  open()
  const start = await screen.findByRole('button', { name: /^Зуб 24:/ })
  // Пока ничего не выбрано, палец на дуге листает страницу — проведение не выбирает
  fireEvent.pointerDown(tooth(22), { pointerId: 9, pointerType: 'touch' })
  fireEvent.pointerMove(tooth(23), { pointerId: 9, pointerType: 'touch' })
  fireEvent.pointerUp(tooth(23), { pointerId: 9, pointerType: 'touch' })
  expect(tooth(23)).not.toHaveClass('picked')
  // Нажали первый зуб — выбор начат, от него ведём пальцем (2026-12-10: без кнопки «Несколько зубов»)
  await userEvent.click(start)
  expect(screen.getByRole('form', { name: 'Зуб 24' })).toBeInTheDocument()
  fireEvent.pointerDown(start, { pointerId: 1, pointerType: 'touch' })
  fireEvent.pointerMove(tooth(25), { pointerId: 1, pointerType: 'touch' })
  fireEvent.pointerMove(tooth(26), { pointerId: 1, pointerType: 'touch' })
  // Пока палец на экране — уже видно, что выделится
  expect(tooth(26)).toHaveClass('picked')
  fireEvent.pointerUp(tooth(26), { pointerId: 1, pointerType: 'touch' })
  fireEvent.click(tooth(26)) // «нажатие» после отпускания пальца — не снимает выбор
  for (const n of [24, 25, 26]) expect(tooth(n)).toHaveAttribute('aria-pressed', 'true')
  expect(tooth(27)).toHaveAttribute('aria-pressed', 'false')
  expect(screen.getByText('Отмечено ·').parentElement).toHaveTextContent('Отмечено · 3')
  const panel = screen.getByRole('region', { name: 'Действия с выбранными зубами' })
  expect(within(screen.getByRole('list', { name: 'Выбранные зубы' })).getAllByRole('listitem').map((li) => li.textContent?.replace('✕', '')).join(', ')).toBe('24, 25, 26')
  await userEvent.click(within(panel).getByRole('button', { name: /Пломба/ }))
  await userEvent.click(within(panel).getByRole('button', { name: /Поставить всем/ }))
  await waitFor(() => expect(batches).toEqual([{ numbers: [24, 25, 26], state: 'FILLING', surfaces: [] }]))
})

test('дуга: «Быстро: …» — сторона, передние, жевательные; повторное нажатие снимает', async () => {
  archView()
  backend()
  open()
  await screen.findByRole('button', { name: /^Зуб 11:/ })
  await userEvent.click(screen.getByRole('button', { name: 'Левая сторона' }))
  for (const n of [21, 24, 28]) expect(tooth(n)).toHaveAttribute('aria-pressed', 'true')
  expect(tooth(11)).toHaveAttribute('aria-pressed', 'false')
  expect(screen.getByRole('button', { name: 'Левая сторона' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByText('Отмечено ·').parentElement).toHaveTextContent('Отмечено · 8')
  await userEvent.click(screen.getByRole('button', { name: 'Левая сторона' }))
  expect(screen.getByText('Отмечено ·').parentElement).toHaveTextContent('Отмечено · 0')
  await userEvent.click(screen.getByRole('button', { name: 'Передние' }))
  expect(within(screen.getByRole('list', { name: 'Выбранные зубы' })).getAllByRole('listitem').map((li) => li.textContent?.replace('✕', '')).join(', ')).toBe('11, 12, 13, 21, 22, 23')
  await userEvent.click(screen.getByRole('button', { name: 'Жевательные' }))
  // Передние + жевательные — вся челюсть: «Вся челюсть» нажата, повторное нажатие снимает всё
  expect(screen.getByText('Отмечено ·').parentElement).toHaveTextContent('Отмечено · 16')
  expect(screen.getByRole('button', { name: 'Вся челюсть' })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(screen.getByRole('button', { name: 'Вся челюсть' }))
  expect(screen.getByText('Отмечено ·').parentElement).toHaveTextContent('Отмечено · 0')
})

test('дуга: клавиатура — Tab на дугу, стрелки по дуге, Пробел открывает зуб; второй зуб — к выбору, ещё раз — снять', async () => {
  archView()
  backend()
  open()
  await screen.findByRole('button', { name: /^Зуб 18:/ })
  // На дуге одна точка Tab — у первого зуба
  expect(tooth(18)).toHaveAttribute('tabindex', '0')
  expect(tooth(17)).toHaveAttribute('tabindex', '-1')
  tooth(18).focus()
  await userEvent.keyboard('{ArrowRight}{ArrowRight}')
  expect(tooth(16)).toHaveFocus()
  await userEvent.keyboard('{ArrowLeft}')
  expect(tooth(17)).toHaveFocus()
  await userEvent.keyboard('{End}')
  expect(tooth(28)).toHaveFocus()
  await userEvent.keyboard(' ')
  expect(screen.getByRole('form', { name: 'Зуб 28' })).toBeInTheDocument()
  tooth(28).focus()
  await userEvent.keyboard('{ArrowLeft} ')
  expect(tooth(27)).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('region', { name: 'Действия с выбранными зубами' })).toBeInTheDocument()
  await userEvent.keyboard(' ')
  expect(tooth(27)).toHaveAttribute('aria-pressed', 'false')
  expect(screen.getByRole('form', { name: 'Зуб 28' })).toBeInTheDocument()
})

test('дуга: ассистент — нажать можно, выделять пальцем и «Быстро» нельзя', async () => {
  archView()
  backend()
  open(ADULT, true)
  await screen.findByRole('button', { name: /^Зуб 18:/ })
  expect(screen.queryByRole('group', { name: 'Быстрый выбор' })).toBeNull()
  fireEvent.pointerDown(tooth(24), { pointerId: 1 })
  fireEvent.pointerMove(tooth(25), { pointerId: 1 })
  fireEvent.pointerUp(tooth(25), { pointerId: 1 })
  expect(tooth(25)).not.toHaveClass('picked')
})

test('дуга: молочный прикус — по 5 зубов в четверти, мельче постоянных', async () => {
  archView()
  backend([{ number: 54, state: 'CARIES', surfaces: ['O'] }])
  open({ id: 7, fullName: 'Вымышленная Аружан', birthDate: `${new Date().getFullYear() - 5}-12-31`, telegram: false })
  const t54 = await screen.findByRole('button', { name: 'Зуб 54: Кариес (О)' })
  expect(t54.querySelector('[data-primary]')).not.toBeNull()
  expect(t54.querySelector('[data-surface=O]')).not.toBeNull()
  const upper = screen.getByRole('group', { name: 'Верхняя челюсть' })
  expect(within(upper).getAllByRole('button', { name: /^Зуб/ }).map((b) => b.getAttribute('data-tooth')))
    .toEqual(['55', '54', '53', '52', '51', '61', '62', '63', '64', '65'])
  // Молочная дуга короче постоянной
  const primary = layoutJaw([55, 54, 53, 52, 51, 61, 62, 63, 64, 65], true)
  const permanent = layoutJaw(UPPER_ROW, true)
  expect(primary.box.w).toBeLessThan(permanent.box.w)
  expect(primary.teeth.find((t) => t.n === 51)!.w).toBeLessThan(permanent.teeth.find((t) => t.n === 11)!.w)
})

test('план лечения: дуга живыми зубами, как в медкарте (2026-12-03) — нажатие выбирает зубы, проведение пальцем — по кнопке', async () => {
  archView()
  backend()
  const picks: number[][] = []
  const client = createQueryClient({ queries: { retry: false } })
  render(<QueryClientProvider client={client}>
    <PlanTeethPicker patient={ADULT} steps={[{ id: 1, stage: 1, tooth: 36, title: 'Пломба', priceSom: 3000 }]} picked={[16]}
      onPick={(p) => picks.push(p)} onWhat={() => {}} onGeneral={() => {}} onTemplate={() => {}} readOnly={false} />
  </QueryClientProvider>)
  const t16 = await screen.findByRole('button', { name: /^Зуб 16:/ })
  expect(t16.querySelector('.arch-schema')).toBeNull()
  expect(t16).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(tooth(15))
  expect(picks.at(-1)).toEqual([16, 15])
  // Без кнопки палец листает страницу: проведение по зубам ничего не выбирает (как в медкарте, 2026-12-03)
  const before = picks.length
  fireEvent.pointerDown(tooth(24), { pointerId: 2 })
  fireEvent.pointerMove(tooth(25), { pointerId: 2 })
  fireEvent.pointerUp(tooth(25), { pointerId: 2 })
  expect(picks.length).toBe(before)
  await userEvent.click(screen.getByRole('button', { name: /Провести по нескольким/ }))
  fireEvent.pointerDown(tooth(24), { pointerId: 3 })
  fireEvent.pointerMove(tooth(25), { pointerId: 3 })
  fireEvent.pointerUp(tooth(25), { pointerId: 3 })
  expect(picks.at(-1)).toEqual([16, 24, 25])
  await userEvent.click(screen.getByRole('button', { name: /^Нижняя$/ }))
  expect(tooth(36)).toHaveAccessibleName('Зуб 36: Здоров, в плане: 1')
})
