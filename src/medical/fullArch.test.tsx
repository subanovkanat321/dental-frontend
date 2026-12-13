import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import type { ReactNode } from 'react'

import type { Schemas } from '../api/client'
import { choose } from '../test/select'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { ImplantFields, ProsthesesList, ProsthesisForm } from './FullArch'
import { applyPreset, implantStepTitle, implantText, presetFromServices, PRESETS, prosthesisText, siteFor, span } from './implants'
import { ToothArch } from './ToothArch'

// Вымышленный пациент 2: All-on-4 и протез на дугу (V442)

function wrap(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

const PERMANENT: Schemas['ProsthesesView'] = {
  id: 5, kind: 'FIXED_PERMANENT', bar: true, teeth: [16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26], supports: [14, 12, 22, 24],
  pontics: [16, 15, 13, 11, 21, 23, 25, 26], material: 'Титан + композит', updatedAt: '2026-12-12T05:00:00Z',
}

test('кость по номеру зуба и схемы All-on: 12/22 прямые, 14/24 наклонные; низ — межподбородочная зона', () => {
  expect(siteFor(34)).toBe('MANDIBLE_FRONT')
  expect(siteFor(46)).toBe('MANDIBLE_SIDE')
  expect(siteFor(17)).toBe('TUBEROSITY')
  expect(siteFor(15, 'ZYGOMATIC')).toBe('ZYGOMA')
  const four = applyPreset(PRESETS.find((p) => p.key === 'all-on-4')!, 'upper')
  expect(four.teeth).toEqual([16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26])
  expect(four.supports.map((s) => `${s.number}${s.axis === 'TILTED' ? '∠' : ''}`)).toEqual(['14∠', '12', '22', '24∠'])
  expect(four.supports.every((s) => s.top === 'MULTI_UNIT')).toBe(true)
  const lower = applyPreset(PRESETS.find((p) => p.key === 'all-on-4')!, 'lower')
  expect(lower.supports.map((s) => s.site)).toEqual(['MANDIBLE_FRONT', 'MANDIBLE_FRONT', 'MANDIBLE_FRONT', 'MANDIBLE_FRONT'])
  expect(span('lower', [33, 43])).toEqual([43, 42, 41, 31, 32, 33])
  expect(implantText(34, { axis: 'TILTED', top: 'MULTI_UNIT' })).toBe('наклонный, мультиюнит · нижняя челюсть, межподбородочная зона')
  expect(implantStepTitle({ number: 15, kind: 'ZYGOMATIC', axis: 'TILTED', top: 'MULTI_UNIT', site: 'ZYGOMA' }))
    .toBe('Скуловой имплант: скуловой, наклонный, мультиюнит · скуловая кость')
  expect(prosthesisText(PERMANENT)).toBe('Постоянный несъёмный протез на имплантах, на балке, 16–26, Титан + композит · опоры 14, 12, 22, 24')
})

test('«Протез на имплантах»: схема All-on-4 — один запрос с рядом, опорами, наклоном и костью', async () => {
  let sent: Schemas['ProsthesesCreate'] | null = null
  server.use(http.post('*/api/patients/2/prostheses', async ({ request }) => {
    sent = (await request.json()) as Schemas['ProsthesesCreate']
    return HttpResponse.json({ teeth: [], prostheses: [] } satisfies Schemas['ProsthesesPlaced'])
  }))
  const done = vi.fn()
  wrap(<ProsthesisForm patientId={2} picked={[16, 26]} onDone={done} onCancel={() => {}} />)
  await userEvent.click(screen.getByRole('button', { name: 'All-on-4' }))
  // Временный по умолчанию; меняем на постоянный и вписываем материал
  await userEvent.click(within(screen.getByRole('group', { name: 'Вид протеза' })).getByRole('button', { name: 'Постоянный несъёмный' }))
  await userEvent.type(screen.getByLabelText('Материал'), 'Цирконий')
  expect(screen.getByRole('button', { name: 'Зуб 14: имплант, наклонный' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: 'Зуб 13: понтик' })).toHaveAttribute('aria-pressed', 'false')
  expect(screen.getByRole('button', { name: 'Зуб 17: пусто' })).toHaveAttribute('aria-pressed', 'false')
  await userEvent.click(screen.getByRole('button', { name: 'Поставить на карту' }))
  await waitForSlow(() => expect(done).toHaveBeenCalled())
  expect(sent!.kind).toBe('FIXED_PERMANENT')
  expect(sent!.material).toBe('Цирконий')
  expect(sent!.teeth).toEqual([16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26])
  expect(sent!.implants).toEqual([
    { number: 14, implant: { kind: 'REGULAR', axis: 'TILTED', top: 'MULTI_UNIT', site: 'MAXILLA_SIDE' } },
    { number: 12, implant: { kind: 'REGULAR', axis: 'STRAIGHT', top: 'MULTI_UNIT', site: 'MAXILLA_FRONT' } },
    { number: 22, implant: { kind: 'REGULAR', axis: 'STRAIGHT', top: 'MULTI_UNIT', site: 'MAXILLA_FRONT' } },
    { number: 24, implant: { kind: 'REGULAR', axis: 'TILTED', top: 'MULTI_UNIT', site: 'MAXILLA_SIDE' } },
  ])
})

test('услуга приёма → схема: «All-on-4 под ключ» — All-on-4, верх/низ из названия, скуловые — верх', () => {
  expect(presetFromServices(['All-on-4 под ключ (одна челюсть)'])).toEqual({ preset: 'all-on-4', jaw: null })
  expect(presetFromServices(['Профчистка', 'All-on-6, нижняя челюсть'])).toEqual({ preset: 'all-on-6', jaw: 'lower' })
  expect(presetFromServices(['Скуловой имплант'])).toEqual({ preset: 'zygoma', jaw: 'upper' })
  expect(presetFromServices(['Съёмный протез на балке'])).toEqual({ preset: 'overdenture', jaw: null })
  expect(presetFromServices(['Установка импланта', ''])).toBeNull()
})

test('открыли кнопкой под картой с услугой All-on-4: схема уже выбрана, челюсть — переключателем, схема едет за ней', async () => {
  wrap(<ProsthesisForm patientId={2} picked={[]} initialPreset="all-on-4" onDone={() => {}} onCancel={() => {}} />)
  expect(screen.getByRole('button', { name: 'All-on-4' })).toHaveAttribute('aria-pressed', 'true')
  // Нижняя по умолчанию (чаще всего): опоры 42/32 прямые, 44/34 наклонные
  expect(within(screen.getByRole('group', { name: 'Челюсть' })).getByRole('button', { name: 'Нижняя' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: 'Зуб 44: имплант, наклонный' })).toBeInTheDocument()
  await userEvent.click(within(screen.getByRole('group', { name: 'Челюсть' })).getByRole('button', { name: 'Верхняя' }))
  expect(screen.getByRole('button', { name: 'All-on-4' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: 'Зуб 14: имплант, наклонный' })).toBeInTheDocument()
})

test('свои опоры: меньше двух — «Поставить» неактивна; «В план» — этап на каждый имплант и этап протеза', async () => {
  const titles: string[] = []
  server.use(http.post('*/api/patients/2/plan', async ({ request }) => {
    const body = (await request.json()) as Schemas['ChartControllerStep']
    titles.push(`${body.tooth ?? '—'}: ${body.title}`)
    return HttpResponse.json([] satisfies Schemas['TreatmentStepView'][])
  }))
  wrap(<ProsthesisForm patientId={2} picked={[33, 34, 43, 44]} onDone={() => {}} onCancel={() => {}} />)
  await userEvent.click(within(screen.getByRole('group', { name: 'Вид протеза' })).getByRole('button', { name: 'Съёмный на имплантах' }))
  await userEvent.click(screen.getByRole('button', { name: 'Зуб 43: понтик' }))
  expect(screen.getByRole('button', { name: 'Поставить на карту' })).toBeDisabled()
  await userEvent.click(screen.getByRole('button', { name: 'Зуб 33: понтик' }))
  expect(screen.getByRole('button', { name: 'Поставить на карту' })).toBeEnabled()
  await userEvent.click(screen.getByRole('button', { name: 'В план лечения' }))
  await waitForSlow(() => expect(titles).toHaveLength(3))
  expect(titles).toEqual([
    '43: Установка импланта: прямой, локатор · нижняя челюсть, межподбородочная зона',
    '33: Установка импланта: прямой, локатор · нижняя челюсть, межподбородочная зона',
    '—: Съёмный протез на имплантах: 44–34',
  ])
})

test('схема: пусто → имплант (ряд дотягивается), имплант → понтик, понтик с краю → пусто; «Списком» — клетки', async () => {
  let sent: Schemas['ProsthesesCreate'] | null = null
  server.use(http.post('*/api/patients/2/prostheses', async ({ request }) => {
    sent = (await request.json()) as Schemas['ProsthesesCreate']
    return HttpResponse.json({ teeth: [], prostheses: [] } satisfies Schemas['ProsthesesPlaced'])
  }))
  wrap(<ProsthesisForm patientId={2} picked={[]} initialJaw="lower" onDone={() => {}} onCancel={() => {}} />)
  await userEvent.click(screen.getByRole('button', { name: 'Зуб 43: пусто' }))
  await userEvent.click(screen.getByRole('button', { name: 'Зуб 33: пусто' }))
  // Между опорами — понтики
  expect(screen.getByRole('button', { name: 'Зуб 41: понтик' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Зуб 34: пусто' }))
  await userEvent.click(screen.getByRole('button', { name: 'Зуб 34: имплант, прямой' }))
  expect(screen.getByRole('button', { name: 'Зуб 34: понтик' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Зуб 34: понтик' }))
  expect(screen.getByRole('button', { name: 'Зуб 34: пусто' })).toBeInTheDocument()
  // Тот же выбор — клетками
  await userEvent.click(within(screen.getByRole('group', { name: 'Как отмечать' })).getByRole('button', { name: 'Списком' }))
  expect(screen.getByRole('button', { name: 'Зуб 43: опора — имплант' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: 'Зуб 42: промежуточная часть' })).toBeInTheDocument()
  await userEvent.click(within(screen.getByRole('group', { name: 'Как отмечать' })).getByRole('button', { name: 'Схема' }))
  await userEvent.click(screen.getByRole('button', { name: 'Поставить на карту' }))
  await waitForSlow(() => expect(sent).not.toBeNull())
  expect(sent!.teeth).toEqual([43, 42, 41, 31, 32, 33])
  expect(sent!.implants!.map((i) => i.number)).toEqual([43, 33])
})

test('опоры строкой: «▸» раскрывает одну опору; «Для всех: сверху» — всем сразу', async () => {
  let sent: Schemas['ProsthesesCreate'] | null = null
  server.use(http.post('*/api/patients/2/prostheses', async ({ request }) => {
    sent = (await request.json()) as Schemas['ProsthesesCreate']
    return HttpResponse.json({ teeth: [], prostheses: [] } satisfies Schemas['ProsthesesPlaced'])
  }))
  wrap(<ProsthesisForm patientId={2} picked={[]} initialPreset="all-on-4" initialJaw="lower" onDone={() => {}} onCancel={() => {}} />)
  const list = screen.getByRole('list', { name: 'Импланты-опоры' })
  expect(within(list).getAllByRole('listitem')).toHaveLength(4)
  // Подробности свёрнуты: селектов нет, пока не раскрыли
  expect(screen.queryByLabelText('Вид импланта 44')).toBeNull()
  const head = within(list).getByRole('button', { name: /^Имплант 44: наклонный, мультиюнит — изменить$/ })
  await userEvent.click(head)
  expect(head).toHaveAttribute('aria-expanded', 'true')
  await userEvent.click(within(screen.getByRole('group', { name: 'Наклон импланта 44' })).getByRole('button', { name: 'Прямой' }))
  await choose(screen.getByLabelText('Что на всех имплантах'), 'Абатмент')
  await userEvent.click(screen.getByRole('button', { name: 'Поставить на карту' }))
  await waitForSlow(() => expect(sent).not.toBeNull())
  expect(sent!.implants!.find((i) => i.number === 44)!.implant!.axis).toBe('STRAIGHT')
  expect(sent!.implants!.every((i) => i.implant?.top === 'ABUTMENT')).toBe(true)
})

test('окно зуба: наклон, вид и кость импланта; скуловой — кость «скуловая» по умолчанию', async () => {
  const changes: Schemas['ToothImplant'][] = []
  const { rerender } = render(<ImplantFields number={15} value={{}} onChange={(v) => changes.push(v)} />)
  await userEvent.click(screen.getByRole('button', { name: 'Наклонный' }))
  expect(changes.at(-1)).toEqual({ axis: 'TILTED' })
  rerender(<ImplantFields number={15} value={{ kind: 'ZYGOMATIC' }} onChange={(v) => changes.push(v)} />)
  expect(screen.getByLabelText('Кость')).toHaveTextContent('По номеру зуба: скуловая кость')
})

test('список протезов: вид, ряд, опоры и понтики; «Убрать» — отметку протеза', async () => {
  let deleted = false
  server.use(http.delete('*/api/patients/2/prostheses/5', () => {
    deleted = true
    return HttpResponse.json([] satisfies Schemas['ProsthesesView'][])
  }))
  wrap(<ProsthesesList patientId={2} list={[PERMANENT]} readOnly={false} />)
  expect(screen.getByText(/Постоянный несъёмный протез на имплантах, на балке, 16–26/)).toBeInTheDocument()
  expect(screen.getByText(/понтики 16, 15, 13/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Убрать' }))
  await waitForSlow(() => expect(deleted).toBe(true))
})

test('дуга: полоса протеза, наклонный винт и кольцо мультиюнита, пунктир понтика', () => {
  const { container } = render(
    <ToothArch initialJaw="upper" schematic picked={[]} multi={false} onTap={() => {}}
      teeth={[{ number: 14, state: 'IMPLANT' }, { number: 13, state: 'MISSING' }]}
      info={(n) => ({
        label: `Зуб ${n}`,
        state: n === 14 ? 'IMPLANT' : n === 13 ? 'MISSING' : 'HEALTHY',
        implant: n === 14 ? { axis: 'TILTED', top: 'MULTI_UNIT' } : null,
        prosthesis: PERMANENT.teeth.includes(n) ? { id: 5, kind: 'FIXED_PERMANENT' } : null,
        pontic: n === 13,
      })} />,
  )
  expect(container.querySelectorAll('[data-part=prosthesis]')).toHaveLength(1)
  const screw = container.querySelector('[data-tooth="14"] [data-part=implant]')!
  expect(screw.getAttribute('data-axis')).toBe('TILTED')
  expect(screw.querySelector('[data-part=multi-unit]')).not.toBeNull()
  expect(container.querySelector('[data-tooth="13"] [data-part=pontic]')).not.toBeNull()
})
