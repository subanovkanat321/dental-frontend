import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { PlanPage } from '../site/PlanPage'
import { server } from '../test/server'
import { stageCard, withSheet } from '../test/planSheet'

type Plan = Schemas['PlanOffersPatientPlan']

/** Под этапом, свёрнуто: «можно / нельзя» после его работ (лист плана) и памятки (PlanMemos бэкенда: коды с сервера, тексты ru/ky). План вымышленный. */
const PLAN: Plan = withSheet({
  id: 8, clinicName: 'Стоматология «Тест»', sentAt: '2026-12-01T05:00:00Z', validUntil: '2027-01-01', totalSom: 340000, phones: [],
  stages: [
    { stage: 1, totalSom: 3000, items: [{ title: 'Консультация хирурга и ортопеда, КТ челюсти', priceSom: 3000 }], memos: ['EXAM'] },
    { stage: 3, totalSom: 337000, items: [{ title: 'День операции: 4 импланта', priceSom: 300000 },
      { title: 'Временный несъёмный протез в день операции', priceSom: 37000 }], memos: ['PROSTHESIS'] },
    { stage: 4, totalSom: 0, items: [{ title: 'Приживление имплантов: 3–6 мес.' }], memos: ['HEALING'] },
  ],
})

const TOKEN = 'C'.repeat(43)

afterEach(() => {
  window.history.replaceState(null, '', '/')
  window.localStorage.clear()
})

/** Уход после операции — у своего этапа, на обоих языках. */
function withCare(plan: Plan): Plan {
  const add = (sheet: Schemas['PlanSheet'], care: Schemas['PlanSheetCare']) => ({ ...sheet, groups: sheet.groups.map((g) => (g.number === 3 ? { ...g, care: [care] } : g)) })
  return { ...plan, sheet: {
    ru: add(plan.sheet.ru, { title: 'После импланта', can: ['мягкая тёплая еда'], cannot: ['неделю курить'] }),
    ky: add(plan.sheet.ky, { title: 'Импланттан кийин', can: ['жумшак жылуу тамак'], cannot: ['бир жума тамеки'] }),
  } }
}

test('план по ссылке: под этапом — «После импланта» и «Памятка: …» (раскрываются), без медсовета; по-кыргызски', async () => {
  window.history.replaceState(null, '', `/plan#${TOKEN}`)
  server.use(http.get(`*/web/plan/${TOKEN}`, () => HttpResponse.json(withCare(PLAN))))
  render(<PlanPage />)
  await screen.findByRole('heading', { name: 'План лечения' })
  const surgery = stageCard('Этап 3')
  expect(within(surgery).getByText('Памятка: Протез и коронки')).toBeInTheDocument()
  // Оговорка — одна на план, а не под каждым этапом
  expect(screen.getAllByText('Памятки общие и не заменяют советов вашего врача.')).toHaveLength(1)
  expect(screen.queryByRole('link', { name: /Где купить/ })).not.toBeInTheDocument()
  await userEvent.click(within(surgery).getByText('После импланта'))
  expect(within(surgery).getByText('мягкая тёплая еда')).toBeVisible()
  // Диктору — словами, а не только значком
  expect(within(surgery).getByText('неделю курить').closest('li')).toHaveTextContent('Нельзя: неделю курить')
  expect(stageCard('Этап 4')).toHaveTextContent('Пока импланты приживаются')
  await userEvent.click(screen.getByRole('button', { name: 'Кыргызча' }))
  expect(within(stageCard('3-этап')).getByText('Импланттан кийин')).toBeInTheDocument()
  expect(within(stageCard('3-этап')).getByText('Эскертме: Протез жана коронкалар')).toBeInTheDocument()
})

test('процедуры группами срочности — памятки этапов отдельным блоком «Памятки по этапам»', async () => {
  window.history.replaceState(null, '', `/plan#${TOKEN}`)
  server.use(http.get(`*/web/plan/${TOKEN}`, () => HttpResponse.json(withSheet({
    ...PLAN, priorities: [{ priority: 'URGENT', totalSom: 340000 }],
    stages: PLAN.stages!.map((st) => ({ ...st, items: (st.items ?? []).map((i) => ({ ...i, priority: 'URGENT' as const })) })),
  }))))
  render(<PlanPage />)
  const block = await screen.findByRole('region', { name: 'Памятки по этапам' })
  expect(block).toHaveTextContent('Этап 1')
  expect(block).toHaveTextContent('Консультация и снимки')
  expect(block).toHaveTextContent('Пока импланты приживаются')
})

test('«Где купить» под памятками — только когда в каталоге есть магазины; ведёт на вкладку «Магазины»', async () => {
  window.history.replaceState(null, '', `/plan#${TOKEN}`)
  server.use(
    http.get(`*/web/plan/${TOKEN}`, () => HttpResponse.json(PLAN)),
    http.get('*/web/places', () => HttpResponse.json({ labs: [], places: [{ id: 1, kinds: ['SHOP'], name: 'Проба Щётка', city: 'Бишкек', delivery: false, spots: [] }] } satisfies Schemas['CityPlacesPlaces'])),
  )
  render(<PlanPage />)
  expect(await screen.findByRole('link', { name: 'Где купить щётку, ёршики, ирригатор' })).toHaveAttribute('href', expect.stringMatching(/\/clinics\?tab=shops$/))
})
