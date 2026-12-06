import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { server } from '../test/server'
import { canalDepth, canalRoot, layoutCanals, typicalLength } from './canals'
import { MedicalRecord } from './MedicalRecord'
import { resetTeethViewForTest } from './teethView'
import { ToothGlyph, ToothPreview } from './ToothGlyph'
import { withCanals } from './toothStates'

// Каналы с РДЗ на карте «в ряд» (2026-12-06): линии в корнях, длина по РДЗ. Пациенты вымышленные
type Canal = Schemas['ToothCanal']

const UPPER_MOLAR: Canal[] = [{ name: 'МВ', lengthMm: 20.5 }, { name: 'ДВ', lengthMm: 20 }, { name: 'Н', lengthMm: 22 }]
const LOWER_MOLAR: Canal[] = [{ name: 'МВ', lengthMm: 21 }, { name: 'МЛ', lengthMm: 20.5 }, { name: 'Д' }]

test('канал → корень по названию: верхний моляр МВ/МВ2 — мезиальный щёчный, ДВ — дистальный, Н — нёбный; нижний МВ/МЛ — мезиальный', () => {
  expect(canalRoot(26, 'МВ2')).toBe('mb')
  expect(canalRoot(26, 'дв')).toBe('db')
  expect(canalRoot(16, 'Н')).toBe('p')
  expect(canalRoot(36, 'МЛ')).toBe('m')
  expect(canalRoot(46, 'МС')).toBe('m')
  expect(canalRoot(46, 'Д2')).toBe('d')
  expect(canalRoot(44, 'Я')).toBe('l')
  expect(canalRoot(14, 'Щ')).toBe('b')
  expect(canalRoot(11, 'К')).toBe('c')
  expect(canalRoot(11, 'добавочный')).toBeNull()
})

test('раскладка по корням рисунка: несколько каналов в одном корне — рядом; «К» у двухкорневого — посередине; своё — по порядку', () => {
  // Корни картинки верхнего моляра: нёбный, дистальный щёчный, мезиальный щёчный
  expect(layoutCanals(26, [...UPPER_MOLAR, { name: 'МВ2' }], ['p', 'db', 'mb'])).toEqual([
    { root: 2, slot: 0, of: 2 }, { root: 1, slot: 0, of: 1 }, { root: 0, slot: 0, of: 1 }, { root: 2, slot: 1, of: 2 },
  ])
  // Нижний моляр: мезиальный, дистальный
  expect(layoutCanals(36, LOWER_MOLAR, ['m', 'd'])).toEqual([{ root: 0, slot: 0, of: 2 }, { root: 0, slot: 1, of: 2 }, { root: 1, slot: 0, of: 1 }])
  expect(layoutCanals(14, [{ name: 'Щ' }, { name: 'Н' }], ['b', 'l']).map((p) => p.root)).toEqual([0, 1])
  expect(layoutCanals(15, [{ name: 'К' }], ['b', 'l'])).toEqual([{ root: -1, slot: 0, of: 1 }])
  // Однокорневой рисунок: всё в один корень рядом
  expect(layoutCanals(45, [{ name: 'Щ' }, { name: 'Я' }], ['c'])).toEqual([{ root: 0, slot: 0, of: 2 }, { root: 0, slot: 1, of: 2 }])
  // Свои названия — в наименее занятый корень
  expect(layoutCanals(36, [{ name: 'МВ' }, { name: 'X' }, { name: 'Y' }], ['m', 'd']).map((p) => p.root)).toEqual([0, 1, 0])
})

test('длина: РДЗ к типичной длине зуба, не дальше верхушки и не короче половины; без РДЗ — не измерена', () => {
  expect(typicalLength(13)).toBe(27)
  expect(canalDepth(26, 21)).toBe(1)
  expect(canalDepth(26, 35)).toBe(1)
  expect(canalDepth(26, 10.5)).toBe(0.5)
  expect(canalDepth(26, 8)).toBe(0.5)
  expect(canalDepth(11, 18.8)).toBeCloseTo(0.8)
  expect(canalDepth(36, undefined)).toBeNull()
})

const lines = (c: ParentNode) => [...c.querySelectorAll<SVGGElement>('[data-part=canal-lines] [data-canal]')]

test('рисунок: линия на канал в своём корне вместо общих каналов; без РДЗ — пунктир; запломбированы — сплошные', () => {
  const { container } = render(<>
    <div id="a"><ToothGlyph number={26} state="FILLING" endo="CANALS_FILLED" canals={UPPER_MOLAR} /></div>
    <div id="b"><ToothGlyph number={36} state="TREATING" endo="PULP_REMOVED" canals={LOWER_MOLAR} /></div>
    <div id="c"><ToothGlyph number={16} endo="CANALS_FILLED" /></div>
    <div id="d"><ToothGlyph number={46} state="MISSING" canals={LOWER_MOLAR} /></div>
  </>)
  const el = (id: string) => container.querySelector<HTMLElement>(`#${id}`)!
  expect(lines(el('a')).map((g) => g.dataset.canal)).toEqual(['МВ', 'ДВ', 'Н'])
  expect(el('a').querySelector('.tg-endo')).toBeNull()
  expect(el('a').querySelector('[data-part=canal-lines]')).toHaveAttribute('data-endo', 'CANALS_FILLED')
  expect(el('a').querySelectorAll('.tg-cl-in')).toHaveLength(0)
  // Пульпа удалена, один канал в корне — пустой канал контуром
  const { container: open } = render(<ToothGlyph number={11} endo="PULP_REMOVED" canals={[{ name: 'К', lengthMm: 22 }]} />)
  expect(open.querySelector('.tg-cl-in')).not.toBeNull()
  const b = lines(el('b'))
  expect(b.map((g) => g.dataset.measured)).toEqual(['true', 'true', 'false'])
  // МВ и МЛ — в одном мезиальном корне: рядом тонкими линиями (контур там сливается), «Д» без РДЗ — пунктир
  expect(b[0]).toHaveClass('shared')
  expect(b[0]!.querySelector('.tg-cl-in')).toBeNull()
  expect(b[2]!.querySelector('.tg-cl-in')).toBeNull()
  expect(el('b').querySelector('svg')).toHaveAttribute('data-canals', '3')
  // Без каналов с названиями — прежние общие каналы по корням; у удалённого — ничего
  expect(lines(el('c'))).toHaveLength(0)
  expect(el('c').querySelector('.tg-endo')).not.toBeNull()
  expect(el('d').querySelector('[data-part=canal-lines]')).toBeNull()
})

test('длина линии: короткая РДЗ — канал кончается раньше длинной', () => {
  const end = (mm?: number) => {
    const { container, unmount } = render(<ToothGlyph number={11} endo="CANALS_FILLED" canals={[{ name: 'К', ...(mm ? { lengthMm: mm } : {}) }]} />)
    const d = container.querySelector('.tg-cl')!.getAttribute('d')!
    unmount()
    return Number(d.trim().split(/[ LQM]/).filter(Boolean).at(-1)) // y последней точки
  }
  // Верхний зуб — корни вверх: чем глубже канал, тем меньше y
  expect(end(23.5)).toBeLessThan(end(15))
  // Без РДЗ — пунктир до ~60 % корня: не до верхушки
  expect(end(23.5)).toBeLessThan(end())
})

test('окно зуба: крупно с подписями «МВ 20,5»; без РДЗ — только имя канала, без прочерка', () => {
  const { container } = render(<ToothPreview number={36} state="TREATING" endo="PULP_REMOVED" canals={LOWER_MOLAR} />)
  expect(container.querySelector('.tooth-preview')).toHaveClass('with-canals')
  const labels = [...container.querySelectorAll('[data-part=canal-labels] text')].map((t) => t.textContent)
  expect(labels.sort()).toEqual(['Д', 'МВ21', 'МЛ20,5'])
})

test('подпись для диктора: «…, 3 канала»; у удалённого — без каналов', () => {
  expect(withCanals('Пломба', 'FILLING', UPPER_MOLAR)).toBe('Пломба, 3 канала')
  expect(withCanals('Удалён', 'MISSING', UPPER_MOLAR)).toBe('Удалён')
  expect(withCanals('Здоров', 'HEALTHY', [])).toBe('Здоров')
})

test('медкарта: по умолчанию ряды, у зуба с каналами — линии и «3 канала» в подписи; в легенде — «Каналы»', async () => {
  resetTeethViewForTest()
  server.use(
    http.get('*/api/patients/7/teeth', () => HttpResponse.json([
      { number: 26, state: 'FILLING', surfaces: [], endo: 'CANALS_FILLED', canals: UPPER_MOLAR },
      { number: 11, state: 'HEALTHY', surfaces: [], endo: 'PULP_REMOVED', canals: [{ name: 'К', lengthMm: 22 }] },
    ] satisfies Schemas['ToothView'][])),
    http.get('*/api/patients/7/teeth/history', () => HttpResponse.json([])),
    http.get('*/api/patients/7/plan', () => HttpResponse.json([])),
    http.get('*/api/patients/7/notes', () => HttpResponse.json([])),
    http.get('*/api/patients/7/files', () => HttpResponse.json([])),
    http.get('*/api/patients/7/anamnesis', () => HttpResponse.json({})),
    http.get('*/api/anamnesis/questions', () => HttpResponse.json([])),
    http.get('*/api/service-types', () => HttpResponse.json([])),
  )
  const client = createQueryClient({ queries: { retry: false } })
  render(<QueryClientProvider client={client}>
    <MedicalRecord patient={{ id: 7, fullName: 'Вымышленная Айпери', birthDate: '1991-02-03', telegram: false }} onBack={() => {}} />
  </QueryClientProvider>)
  const t26 = await screen.findByRole('button', { name: /^Зуб 26: Пломба/ })
  expect(t26).toHaveClass('tooth')
  expect(t26.getAttribute('aria-label')).toContain('3 канала')
  expect(lines(t26)).toHaveLength(3)
  expect(screen.getByRole('button', { name: /^Зуб 11:/ }).getAttribute('aria-label')).toContain('1 канал')
  expect(screen.getByText(/Каналы по РДЗ/)).toHaveTextContent('· 2')
  // Окно зуба — крупный зуб с подписями
  await userEvent.click(t26)
  expect(document.querySelectorAll('.tooth-preview [data-part=canal-labels] text')).toHaveLength(3)
})
