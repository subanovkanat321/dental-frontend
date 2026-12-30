import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { PlanPage } from '../site/PlanPage'
import { server } from '../test/server'

type Plan = Schemas['PlanOffersPatientPlan']

/** Памятки пациенту по этапам (PlanMemos бэкенда): коды с сервера, тексты ru/ky, свёрнуты под этапом. План вымышленный. */
const PLAN: Plan = {
  id: 8, clinicName: 'Стоматология «Тест»', sentAt: '2026-12-01T05:00:00Z', validUntil: '2027-01-01', totalSom: 340000, phones: [],
  stages: [
    { stage: 1, totalSom: 3000, items: [{ title: 'Консультация хирурга и ортопеда, КТ челюсти', priceSom: 3000 }], memos: ['EXAM'] },
    { stage: 3, totalSom: 337000, items: [{ title: 'День операции: 4 импланта', priceSom: 300000 },
      { title: 'Временный несъёмный протез в день операции', priceSom: 37000 }], memos: ['SURGERY', 'PROSTHESIS'] },
    { stage: 4, totalSom: 0, items: [{ title: 'Приживление имплантов: 3–6 мес.' }], memos: ['HEALING'] },
  ],
}

const TOKEN = 'C'.repeat(43)

afterEach(() => {
  window.history.replaceState(null, '', '/')
  window.localStorage.clear()
})

test('план по ссылке: под этапом — «Памятка: …» (раскрывается), без медсовета; по-кыргызски', async () => {
  window.history.replaceState(null, '', `/plan#${TOKEN}`)
  server.use(http.get(`*/web/plan/${TOKEN}`, () => HttpResponse.json(PLAN)))
  render(<PlanPage />)
  const surgery = await screen.findByRole('region', { name: 'Этап 3' })
  expect(within(surgery).getByText('Памятка: После операции')).toBeInTheDocument()
  expect(within(surgery).getByText('Памятка: Протез и коронки')).toBeInTheDocument()
  // Оговорка — одна на план, а не под каждым этапом
  expect(screen.getAllByText('Памятки общие и не заменяют советов вашего врача.')).toHaveLength(1)
  expect(screen.queryByRole('link', { name: /Где купить/ })).not.toBeInTheDocument()
  await userEvent.click(within(surgery).getByText('Памятка: После операции'))
  expect(within(surgery).getByText(/Первые дни возможны отёк/)).toBeVisible()
  expect(screen.getByRole('region', { name: 'Этап 4' })).toHaveTextContent('Пока импланты приживаются')
  await userEvent.click(screen.getByRole('button', { name: 'Кыргызча' }))
  expect(await screen.findByText('Эскертме: Операциядан кийин')).toBeInTheDocument()
})

test('процедуры группами срочности — памятки этапов отдельным блоком «Памятки по этапам»', async () => {
  window.history.replaceState(null, '', `/plan#${TOKEN}`)
  server.use(http.get(`*/web/plan/${TOKEN}`, () => HttpResponse.json({
    ...PLAN, priorities: [{ priority: 'URGENT', totalSom: 340000 }],
    stages: PLAN.stages!.map((st) => ({ ...st, items: (st.items ?? []).map((i) => ({ ...i, priority: 'URGENT' as const })) })),
  } satisfies Plan)))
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
