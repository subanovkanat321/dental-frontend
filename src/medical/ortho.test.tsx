import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import type { ReactNode } from 'react'

import type { Schemas } from '../api/client'
import { todayIn } from '../lib/time'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { ago, itemText, nextSize, orthoFromServices, type OrthoItem } from './ortho'
import { OrthoBlock } from './Ortho'

// Вымышленный пациент 7: брекеты (V446)

function wrap(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

const wire = (o: Partial<OrthoItem>): OrthoItem => ({
  id: 1, kind: 'WIRE', placedOn: '2026-11-12', jaw: 'UPPER', shape: 'ROUND', size: '0.016', label: '16', material: 'NITI',
  createdAt: '2026-11-12T05:00:00Z', doctorName: 'Врач Ортодонт', ...o,
})

const SIZES: Schemas['OrthoItemsWireSize'][] = [
  { size: '0.014', label: '14', shape: 'ROUND' }, { size: '0.016', label: '16', shape: 'ROUND' },
  { size: '0.018', label: '18', shape: 'ROUND' }, { size: '0.016x0.022', label: '16×22', shape: 'RECT' },
]

test('подписи: дуга, лигатуры, пружина, резинки; следующая дуга по порядку; сколько стоит', () => {
  expect(itemText(wire({}))).toBe('16 круглая NiTi')
  expect(itemText(wire({ shape: 'RECT', size: '0.019x0.025', label: '19×25', material: 'SS' }))).toBe('19×25 прямоугольная сталь')
  expect(itemText(wire({ kind: 'LIGATURE', variant: 'ELASTIC', detail: 'синие', shape: undefined, size: undefined, label: undefined, material: undefined })))
    .toBe('Эластичные лигатуры, синие')
  expect(itemText(wire({ kind: 'SPRING', variant: 'OPEN', detail: '13–15', shape: undefined, size: undefined, label: undefined })))
    .toBe('Открывающая пружина NiTi, 13–15')
  expect(itemText(wire({ kind: 'ELASTIC', jaw: undefined, variant: 'CLASS_II', size: '3/16', label: '3/16', force: 'MEDIUM', side: 'BOTH',
    detail: 'круглосуточно', shape: undefined, material: undefined }))).toBe('Резинки II класс 3/16″, средние, с двух сторон · круглосуточно')
  expect(nextSize(SIZES, '0.016')?.label).toBe('18')
  expect(nextSize(SIZES, '0.018')?.label).toBe('16×22')
  expect(nextSize(SIZES, undefined)?.label).toBe('14')
  expect(ago('2026-11-12', '2026-12-10')).toBe('4 нед. назад')
  expect(orthoFromServices(['Замена дуги'])).toBe(true)
  expect(orthoFromServices(['Установка брекет-системы'])).toBe(true)
  expect(orthoFromServices(['Пломба'])).toBe(false)
})

test('без записей — кнопка; открыли — «Дуга»: следующая подсвечена, обе челюсти одним сохранением', async () => {
  const user = userEvent.setup()
  let body: unknown
  server.use(
    http.get('*/api/ortho/wire-sizes', () => HttpResponse.json(SIZES)),
    http.post('*/api/patients/:id/ortho/items', async ({ request }) => {
      body = await request.json()
      const item = wire({ id: 9, placedOn: todayIn(), size: '0.014', label: '14' })
      return HttpResponse.json({ items: [item, { ...item, id: 10, jaw: 'LOWER' }], active: [item, { ...item, id: 10, jaw: 'LOWER' }] } satisfies Schemas['OrthoItemsLog'])
    }),
  )
  wrap(<OrthoBlock patientId={7} readOnly={false} hint={false} appointmentId={44} />)
  await user.click(await screen.findByRole('button', { name: /Брекеты: дуги/ }))
  await user.click(screen.getByRole('button', { name: '＋ Дуга' }))
  const sizes = await screen.findByRole('group', { name: 'Размер дуги' })
  // Ещё не ставили — подсвечена первая по порядку, она же выбрана
  expect(await within(sizes).findByRole('button', { name: "14 — следующая", pressed: true })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(body).toMatchObject({ kind: 'WIRE', jaws: ['UPPER', 'LOWER'], size: '0.014', appointmentId: 44 })
  const now = await screen.findByLabelText('Сейчас стоит')
  expect(within(now).getAllByText('14 круглая NiTi')).toHaveLength(2)
})

test('«Сейчас»: дуга на каждой челюсти и резинки; следующая — после последней; «Как в прошлый раз»; снять', async () => {
  const user = userEvent.setup()
  const upper = wire({ id: 3 })
  const lower = wire({ id: 2, jaw: 'LOWER', size: '0.014', label: '14' })
  const elastic = wire({ id: 4, kind: 'ELASTIC', jaw: undefined, variant: 'CLASS_II', size: '3/16', label: '3/16', shape: undefined, material: undefined })
  let removed: string | undefined
  server.use(
    http.get('*/api/ortho/wire-sizes', () => HttpResponse.json(SIZES)),
    http.get('*/api/patients/:id/ortho', () => HttpResponse.json({ items: [elastic, upper, lower], active: [elastic, upper, lower] } satisfies Schemas['OrthoItemsLog'])),
    http.post('*/api/patients/:id/ortho/items/:item/remove', ({ params }) => {
      removed = params.item as string
      return HttpResponse.json({ items: [elastic, upper, lower], active: [upper, lower] } satisfies Schemas['OrthoItemsLog'])
    }),
  )
  wrap(<OrthoBlock patientId={7} readOnly={false} hint={false} />)
  const now = await screen.findByLabelText('Сейчас стоит')
  expect(within(now).getByText('Дуга · верх')).toBeInTheDocument()
  expect(within(now).getByText('16 круглая NiTi')).toBeInTheDocument()
  expect(within(now).getByText('14 круглая NiTi')).toBeInTheDocument()
  expect(within(now).getByText('Резинки II класс 3/16″')).toBeInTheDocument()
  expect(screen.getByRole('list', { name: 'История брекетов' }).children).toHaveLength(3)

  await user.click(screen.getByRole('button', { name: '＋ Дуга' }))
  await user.click(screen.getByRole('button', { name: 'Верхняя' }))
  expect(await screen.findByRole('button', { name: "18 — следующая", pressed: true })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /Как в прошлый раз: 16 круглая/ }))
  expect(screen.getByRole('button', { name: '16', pressed: true })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Отмена' }))

  vi.spyOn(window, 'confirm').mockReturnValue(true)
  await user.click(within(screen.getByLabelText('Сейчас стоит')).getAllByRole('button', { name: 'Снять' }).at(-1)!)
  await waitForSlow(() => expect(removed).toBe('4'))
})

test('пусто — одна строка-подсказка; пружина — только одна челюсть; лигатуры — «Эластичные» сразу; резинки — с двух сторон', async () => {
  const user = userEvent.setup()
  let body: unknown
  server.use(
    http.post('*/api/patients/:id/ortho/items', async ({ request }) => {
      body = await request.json()
      return HttpResponse.json({ items: [], active: [] } satisfies Schemas['OrthoItemsLog'])
    }),
  )
  wrap(<OrthoBlock patientId={7} readOnly={false} hint />)
  expect(await screen.findByText(/Пока ничего не стоит/)).toBeInTheDocument()
  expect(screen.queryByLabelText('Сейчас стоит')).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: '＋ Пружина' }))
  const jaw = screen.getByRole('group', { name: 'Челюсть' })
  expect(within(jaw).queryByRole('button', { name: 'Обе' })).not.toBeInTheDocument()
  expect(within(jaw).getByRole('button', { name: 'Верхняя', pressed: true })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled()
  expect(screen.getByText('Выберите, какая')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Лигатуры' }))
  expect(within(screen.getByRole('group', { name: 'Лигатуры' })).getByRole('button', { name: 'Эластичные', pressed: true })).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Резинки' }))
  expect(within(screen.getByRole('group', { name: 'Сторона' })).getByRole('button', { name: 'С двух сторон', pressed: true })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'II класс' }))
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(body).toMatchObject({ kind: 'ELASTIC', variant: 'CLASS_II', side: 'BOTH' }))
})

test('ход лечения: плана нет — врач задаёт исходное положение, потом отмечает осмотр; ассистент не правит', async () => {
  let plan: Schemas['OrthoPlansPlan'] | undefined
  let put: Schemas['OrthoPlansPlanRequest'] | undefined
  server.use(
    http.get('*/api/patients/:id/ortho', () => HttpResponse.json({ items: [wire({})], active: [wire({})] } satisfies Schemas['OrthoItemsLog'])),
    http.get('*/api/patients/:id/ortho/plan', () => HttpResponse.json({ plan } satisfies Schemas['OrthoPlansView'])),
    http.put('*/api/patients/:id/ortho/plan', async ({ request }) => {
      put = (await request.json()) as Schemas['OrthoPlansPlanRequest']
      plan = { startedOn: put.startedOn!, plannedMonths: put.plannedMonths!, template: put.template!, poses: put.poses ?? {}, stages: [] }
      return HttpResponse.json({ plan } satisfies Schemas['OrthoPlansView'])
    }),
    http.post('*/api/patients/:id/ortho/stages', async ({ request }) => {
      const b = (await request.json()) as Schemas['OrthoPlansStageRequest']
      plan = { ...plan!, stages: [{ id: 5, day: b.day!, percent: b.percent! }] }
      return HttpResponse.json({ plan } satisfies Schemas['OrthoPlansView'])
    }),
  )
  const user = userEvent.setup()
  wrap(<OrthoBlock patientId={7} readOnly={false} hint />)
  await user.click(await screen.findByRole('button', { name: /Задать исходное положение/ }))
  expect(put?.template).toBe('CROWDED')
  expect(Object.keys(put?.poses ?? {}).length).toBeGreaterThan(5)
  // Первый осмотр — сразу 10 % (следующий шаг), без ползунка
  await user.click(await screen.findByRole('button', { name: 'Отметить осмотр: 10 %' }))
  const list = await screen.findByRole('list', { name: 'Осмотры' })
  expect(within(list).getByText(/выровнено 10 %/)).toBeTruthy()
  // Второй — уже на 10 % больше прежнего
  expect(await screen.findByRole('button', { name: 'Отметить осмотр: 20 %' })).toBeTruthy()
})

test('ход лечения: ассистент видит отметки, но не правит', async () => {
  server.use(
    http.get('*/api/patients/:id/ortho', () => HttpResponse.json({ items: [wire({})], active: [wire({})] } satisfies Schemas['OrthoItemsLog'])),
    http.get('*/api/patients/:id/ortho/plan', () => HttpResponse.json({ plan: { startedOn: '2026-06-01', plannedMonths: 18, template: 'CROWDED', poses: {},
      stages: [{ id: 1, day: '2026-09-01', percent: 40 }] } } satisfies Schemas['OrthoPlansView'])),
  )
  // Время зафиксировано: начало 2026-06-01, срок 18 мес.; к 2026-12-20 прошло ~34 % срока, сделано 40 % — идём по плану
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-20T09:00:00Z') })
  try {
    wrap(<OrthoBlock patientId={7} readOnly hint />)
    expect((await screen.findAllByText(/выровнено 40 %/)).length).toBeGreaterThan(0)
    expect(await screen.findByText(/Идём по плану/)).toBeTruthy()
  } finally {
    vi.useRealTimers()
  }
  expect(screen.queryByRole('button', { name: /Отметить осмотр/ })).toBeNull()
})

test('ход лечения капами: врач задаёт число кап и отмечает «капа N из M»', async () => {
  let plan: Schemas['OrthoPlansPlan'] | undefined
  let stage: Schemas['OrthoPlansStageRequest'] | undefined
  server.use(
    http.get('*/api/patients/:id/ortho', () => HttpResponse.json({ items: [wire({})], active: [wire({})] } satisfies Schemas['OrthoItemsLog'])),
    http.get('*/api/patients/:id/ortho/plan', () => HttpResponse.json({ plan } satisfies Schemas['OrthoPlansView'])),
    http.put('*/api/patients/:id/ortho/plan', async ({ request }) => {
      const b = (await request.json()) as Schemas['OrthoPlansPlanRequest']
      plan = { startedOn: b.startedOn!, plannedMonths: b.plannedMonths!, template: b.template!, poses: b.poses ?? {}, stages: [], alignerTrays: b.alignerTrays }
      return HttpResponse.json({ plan } satisfies Schemas['OrthoPlansView'])
    }),
    http.post('*/api/patients/:id/ortho/stages', async ({ request }) => {
      stage = (await request.json()) as Schemas['OrthoPlansStageRequest']
      plan = { ...plan!, stages: [{ id: 9, day: stage.day!, percent: stage.percent! }] }
      return HttpResponse.json({ plan } satisfies Schemas['OrthoPlansView'])
    }),
  )
  const user = userEvent.setup()
  wrap(<OrthoBlock patientId={7} readOnly={false} hint />)
  await user.click(await screen.findByRole('button', { name: /Лечение капами/ }))
  expect(await screen.findByText(/Сейчас капа 1 из 24/)).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Отметить осмотр: капа 1' }))
  const list = await screen.findByRole('list', { name: 'Осмотры' })
  expect(within(list).getByText(/капа 1 из 24/)).toBeTruthy()
  expect(stage?.percent).toBe(4)
  // Следующий осмотр предлагает следующую капу
  expect(await screen.findByRole('button', { name: 'Отметить осмотр: капа 2' })).toBeTruthy()
})
