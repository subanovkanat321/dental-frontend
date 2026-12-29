import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import type { JawLook } from '../../atlas/engine/engine'
import type { JawPaint } from '../../atlas/engine/realJawScene'
import { fakeLab, labClient, labFile, labOrder, labStep, openLab, warmLab } from '../../test/lab'
import { server } from '../../test/server'
import { shadeColor } from './labShades'
import { drawnWorks, jawOf, layout, lookOf, segments, sideOf, WORK_COLOR } from './labTeethModel'

/** Зубы заказа в разном виде и скан в браузере. three.js в jsdom не работает — холст челюсти подменён, у скана проверяем ошибки. */
const gl = vi.hoisted(() => ({ on: true }))
vi.mock('../../atlas/webgl', () => ({ hasWebGL: () => gl.on }))
vi.mock('../../jaw3d/JawViewer', () => ({
  default: ({ paint, look, label, alt, onPick, onFail }: { paint: ReadonlyMap<number, JawPaint>; look: JawLook; label: { number: string; text: string } | null; alt: string; onPick: (n: number) => void; onFail: () => void }) => (
    <div role="img" aria-label={alt}>
      <p>{`вид ${look.from} ${look.jaw}`}</p>
      <p>{`цветом ${[...paint].filter(([, p]) => !p.hidden && !p.faded).map(([n, p]) => `${n}${p.color}`).join(' ')}`}</p>
      <p>{`спрятано ${[...paint.values()].filter((p) => p.hidden).length}`}</p>
      {label && <p>{`${label.number}: ${label.text}`}</p>}
      <button type="button" onClick={() => onPick(36)}>зуб 36</button>
      <button type="button" onClick={() => onPick(11)}>зуб 11</button>
      <button type="button" onClick={onFail}>сбой</button>
    </div>
  ),
}))

beforeAll(warmLab, 60_000)
beforeEach(() => { localStorage.clear(); gl.on = true })
afterEach(() => window.history.replaceState(null, '', '/'))

const views = async () => within(await screen.findByRole('group', { name: 'Как показать зубы' }))
const work = (name: string, teeth?: string, shade?: string) => ({ work: name, teeth, shade, units: 1 })

test('Вид работы — по названию из заказа или прайса', () => {
  expect(['Коронка E-max', 'Мост циркониевый', 'Винир', 'Керамическая накладка', 'Коронка на имплант', 'Протез съёмный', 'Капа ночная', 'Пластинка с винтом', 'Ретейнер', 'Починка'].map(lookOf))
    .toEqual(['crown', 'bridge', 'veneer', 'inlay', 'implant', 'denture', 'tray', 'ortho', 'ortho', 'other'])
})

test('Цвет — по шкале, как бы его ни написали; незнакомый не выдумываем', () => {
  const a2 = shadeColor('A2')
  expect(a2).toMatch(/^#/)
  expect([shadeColor('а2'), shadeColor('А2 (Vita)'), shadeColor('A2/A3'), shadeColor('цвет A 2')]).toEqual([a2, a2, a2, a2])
  expect(shadeColor('А3,5')).toBe(shadeColor('A3.5'))
  expect(shadeColor('A3,5')).not.toBe(shadeColor('A3'))
  expect([shadeColor('по образцу'), shadeColor('A9'), shadeColor('A22'), shadeColor(undefined)]).toEqual([null, null, null, null])
})

test('Мост: крайние зубы — опоры, средние — промежуточные; каждый ряд сам по себе', () => {
  const [bridge, crown] = drawnWorks([work('Мост', '14, 15, 16, 35, 36, 37'), work('Коронка', '11'), work('Модель')])
  expect(bridge!.pontics).toEqual([15, 36])
  expect(crown!.pontics).toEqual([])
  expect(segments([11, 21, 13], 'upper')).toEqual([[13], [11, 21]])
  const { spans } = layout([[13], [11, 21]])
  expect(spans[1]!.from).toBeGreaterThan(spans[0]!.to)
  expect([jawOf([11, 21]), jawOf([36]), jawOf([16, 46])]).toEqual(['upper', 'lower', 'both'])
  expect([sideOf([16, 46]), sideOf([26, 36, 11])]).toEqual(['left', 'right'])
})

test('Руководитель: «Вблизи» — каждая работа со своими зубами и цветом, «3D» — цвет, ракурс, скрыть остальные', async () => {
  fakeLab({ own: { clients: [labClient()], orders: [labOrder({ works: [work('Мост', '35, 36, 37', 'A2'), work('Винир', '11')] })] } })
  const { user } = openLab('#/orders/own/9')
  const group = await views()
  await user.click(group.getByRole('button', { name: 'Вблизи' }))
  expect(screen.getByRole('img', { name: /^Мост: зубы/ })).toBeInTheDocument()
  expect(screen.getByRole('img', { name: 'Винир: зубы 11' })).toBeInTheDocument()
  expect(screen.getByText('цвет A2')).toBeInTheDocument()
  expect(screen.getByText('цвет не указан')).toBeInTheDocument()
  expect(screen.getByText(/опоры — крайние зубы/)).toBeInTheDocument()

  await user.click(group.getByRole('button', { name: '3D' }))
  const model = within(await screen.findByRole('img', { name: /^Челюсть в 3D/ }))
  expect(model.getByText('вид front both')).toBeInTheDocument()
  expect(model.getByText(/^цветом/)).toHaveTextContent(`36${shadeColor('A2')}`)
  expect(model.getByText(/^цветом/)).toHaveTextContent(`11${WORK_COLOR}`)
  await user.click(model.getByText('зуб 36'))
  expect(model.getByText('36: Мост · A2')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Нижняя' }))
  expect(model.getByText('вид top lower')).toBeInTheDocument()
  await user.click(screen.getByRole('checkbox', { name: 'Только зубы заказа' }))
  expect(model.getByText('спрятано 28')).toBeInTheDocument()
  await user.click(model.getByText('сбой'))
  expect(await screen.findByText(/3D не открывается/)).toBeInTheDocument()
})

test('Технику — только зубы его работы; без WebGL — объяснение, а не пустой экран', async () => {
  gl.on = false
  const task = labStep(0, 'Керамика', { id: 31, line: 1, clinicName: 'Улыбка', number: 4, work: 'Винир, 11, A1' })
  fakeLab({ cabinet: { technician: true, team: false }, own: { labName: undefined }, mine: { name: 'Азамат', tasks: [task] } })
  server.use(http.get('*/web/l/tasks/31', () => HttpResponse.json({
    task, stages: [], own: { work: 'Коронка', teeth: '36, 46', shade: 'A2', dueOn: '2026-11-11', rework: false, works: [work('Коронка', '36, 46', 'A2'), work('Винир', '11', 'A1')] },
  })))
  const { user } = openLab('#/mine/31')
  const group = await views()
  await user.click(group.getByRole('button', { name: 'Вблизи' }))
  expect(screen.getByRole('img', { name: 'Винир: зубы 11' })).toBeInTheDocument()
  expect(screen.queryByRole('img', { name: /^Коронка: зубы/ })).not.toBeInTheDocument()
  await user.click(group.getByRole('button', { name: '3D' }))
  expect(screen.getByText(/3D не открывается/)).toBeInTheDocument()
})

test('Скан: кнопка только у 3D-файлов; битый файл и нет сети — словами, «Повторить», Esc закрывает', async () => {
  fakeLab({ own: { clients: [labClient()], orders: [labOrder()] }, files: [labFile(1, { name: 'битый.stl', photo: false }), labFile(2, { name: 'наряд.pdf', photo: false })] })
  let ok = false
  server.use(http.get('*/web/l/files/1', () => (ok ? HttpResponse.arrayBuffer(new Uint8Array(200).buffer) : new HttpResponse(null, { status: 503 }))))
  const { user } = openLab('#/orders/own/9')
  await user.click(await screen.findByRole('button', { name: 'Посмотреть в 3D: битый.stl' }))
  expect(screen.queryByRole('button', { name: 'Посмотреть в 3D: наряд.pdf' })).not.toBeInTheDocument()
  const box = within(await screen.findByRole('dialog', { name: 'битый.stl' }, { timeout: 20_000 }))
  expect(await box.findByRole('alert')).toHaveTextContent('Не удалось загрузить файл')
  ok = true
  await user.click(box.getByRole('button', { name: 'Повторить' }))
  await waitFor(() => expect(box.getByRole('alert')).toHaveTextContent('Файл не открылся'))
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'битый.stl' })).not.toBeInTheDocument())
}, 30_000)
