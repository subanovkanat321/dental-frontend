import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { server } from '../test/server'
import { visitWork, withVisitWork } from '../schedule/visitMarks'
import { BigToothPreview } from './BigTooth'
import { planStory, treatmentStory } from './bigToothText'
import { planKind, type PlanKind } from './planKinds'
import { isWisdom, whyBlocks, whyKinds } from './whyText'
import { WhyTreat } from './WhyTreat'

/**
 * «Удаление зуба» в приёме (2026-12-17, владелец: «в 3D здоровый зуб стоит; может написать объяснение, почему нужно удалить
 * зуб мудрости»): 3D показывает отмеченное в приёме и услугу приёма, «Почему удаляют этот зуб» / «Зачем …». Пациенты и врачи
 * вымышленные; в jsdom нет WebGL — плоская схема.
 */

const EMPTY_CARD: Schemas['ToothHistoryCard'] = { number: 18, events: [], files: [] }

function openBig(look: Parameters<typeof BigToothPreview>[0]['look'], plan?: PlanKind[], note?: string, number = 18) {
  server.use(http.get(`*/api/patients/5/teeth/${number}/history`, () => HttpResponse.json({ ...EMPTY_CARD, number })))
  render(
    <QueryClientProvider client={createQueryClient({ queries: { retry: false } })}>
      <BigToothPreview number={number} patientId={5} phone={null} look={look} plan={plan} note={note} />
    </QueryClientProvider>,
  )
  return userEvent.click(screen.getByRole('button', { name: `Открыть зуб ${number} крупно` }))
}

test('зуб мудрости — свои причины удаления, другой зуб — общие; сноска «точно скажет врач»', () => {
  expect(isWisdom(18)).toBe(true)
  expect(isWisdom(48)).toBe(true)
  expect(isWisdom(17)).toBe(false)
  expect(isWisdom(85)).toBe(false)
  const wisdom = whyBlocks(38, ['EXTRACTION'])
  expect(wisdom[0]!.title).toBe('Почему удаляют зуб мудрости')
  expect(wisdom[0]!.reasons.join(' ')).toMatch(/места.*криво.*седьмой.*капюшон.*Кариес.*почистить/s)
  const other = whyBlocks(36, ['EXTRACTION'])
  expect(other[0]!.title).toBe('Почему удаляют этот зуб')
  expect(other[0]!.reasons.join(' ')).toMatch(/разрушен.*Трещина.*пародонтит.*брекетами/s)
  expect(whyBlocks(18, ['EXTRACTION'], 'ky')[0]!.title).toBe('Акыл тишти эмне үчүн жулушат')
})

test('«Зачем» — по каждой работе плана, удаление первым; «другое лечение» — без блока', () => {
  expect(whyBlocks(26, ['CROWN', 'ENDO', 'EXTRACTION', 'OTHER']).map((b) => b.title))
    .toEqual(['Почему удаляют этот зуб', 'Зачем лечить каналы', 'Зачем коронка'])
  expect(whyBlocks(36, ['FILLING', 'BRIDGE', 'IMPLANT']).map((b) => b.title)).toEqual(['Зачем ставить пломбу', 'Зачем мост', 'Зачем имплант'])
  expect(whyBlocks(36, ['OTHER'])).toEqual([])
  expect(whyBlocks(36, [])).toEqual([])
})

test('о чём рассказать: удалённый зуб — «почему удаляют», если на его месте не планируют имплант или мост', () => {
  expect(whyKinds('MISSING')).toEqual(['EXTRACTION'])
  expect(whyKinds('MISSING', ['IMPLANT'])).toEqual(['IMPLANT'])
  expect(whyKinds('MISSING', ['EXTRACTION'])).toEqual(['EXTRACTION'])
  expect(whyKinds('HEALTHY')).toEqual([])
  expect(whyKinds('CARIES', ['FILLING'])).toEqual(['FILLING'])
})

test('заметка врача — первой, перед частыми причинами; объяснять нечего — ничего нет', () => {
  const { container, rerender } = render(<WhyTreat number={18} kinds={['EXTRACTION']} note="  Ретинирован, давит на 17  " />)
  const block = screen.getByRole('region', { name: 'Почему удаляют зуб мудрости' })
  expect(block.firstElementChild).toHaveTextContent('Заметка врача: Ретинирован, давит на 17')
  expect(block).toHaveTextContent('Это частые причины — точно о вашем зубе скажет врач.')
  rerender(<WhyTreat number={18} kinds={['OTHER']} note="Ретинирован" />)
  expect(container).toBeEmptyDOMElement()
})

test('отмечен «Удалён» в приёме — 3D-рассказ «зуб удалили», а не целый зуб; и «Почему удаляют зуб мудрости»', async () => {
  expect(treatmentStory({ state: 'MISSING' }).map((s) => s.step)).toEqual(['extract'])
  await openBig({ state: 'MISSING' }, undefined, 'Перикоронит')
  const dialog = screen.getByRole('dialog', { name: 'Зуб 18 крупно' })
  expect(within(dialog).getByText('Зуб удалили — на его месте остался только контур')).toBeInTheDocument()
  const why = within(dialog).getByRole('region', { name: 'Почему удаляют зуб мудрости' })
  expect(within(why).getByText(/Перикоронит/)).toBeInTheDocument()
  expect(within(why).getByText(/давит на соседний, седьмой зуб/i)).toBeInTheDocument()
})

test('удаление запланировано (план или услуга приёма) — сразу «Как будем лечить» с шагом удаления и «почему»', async () => {
  expect(planStory({ state: 'HEALTHY' }, ['EXTRACTION'])).toEqual({ steps: ['extract'], look: { state: 'MISSING', surfaces: null, endo: null } })
  await openBig({ state: 'HEALTHY' }, ['EXTRACTION'])
  const dialog = screen.getByRole('dialog', { name: 'Зуб 18 крупно' })
  expect(within(dialog).getByRole('button', { name: 'Как будем лечить' })).toHaveAttribute('aria-pressed', 'true')
  expect(within(dialog).getByText('Удалим зуб, который уже не спасти')).toBeInTheDocument()
  expect(within(dialog).getByRole('region', { name: 'Почему удаляют зуб мудрости' })).toBeInTheDocument()
})

test('каналы и коронка по плану — «Зачем лечить каналы», «Зачем коронка»; здоровый зуб без плана — без блока', async () => {
  await openBig({ state: 'CARIES', surfaces: ['O'] }, ['ENDO', 'CROWN'], undefined, 36)
  const dialog = screen.getByRole('dialog', { name: 'Зуб 36 крупно' })
  // Не удаление — начинаем с «Сейчас», как раньше
  expect(within(dialog).getByRole('button', { name: 'Сейчас' })).toHaveAttribute('aria-pressed', 'true')
  expect(within(dialog).getByRole('heading', { name: 'Зачем лечить каналы' })).toBeInTheDocument()
  expect(within(dialog).getByRole('heading', { name: 'Зачем коронка' })).toBeInTheDocument()
})

test('здоровый зуб без плана — ни «почему», ни «зачем»', async () => {
  await openBig({ state: 'HEALTHY' }, undefined, undefined, 21)
  expect(within(screen.getByRole('dialog')).queryByText(/Почему удаляют|Зачем/)).not.toBeInTheDocument()
})

test('работы приёма по зубу — из услуг с этим зубом; «удаление зубного камня» — не удаление зуба', () => {
  const line = (name: string, teeth: number[]) => ({ id: teeth[0] ?? 0, name, qty: 1, teeth })
  const a = { services: [line('Удаление зуба мудрости', [18]), line('Лечение кариеса', [26]), line('Удаление зубного камня', [18, 26]), line('Осмотр', [])] }
  expect(visitWork(a, 18)).toEqual(['EXTRACTION'])
  expect(visitWork(a, 26)).toEqual(['FILLING'])
  expect(visitWork(a, 11)).toEqual([])
  expect(visitWork(undefined, 18)).toEqual([])
  expect(planKind({ title: 'Удаление зубного камня и налёта' })).toBe('OTHER')
  expect(planKind({ title: 'Удаление зуба' })).toBe('EXTRACTION')
  expect(withVisitWork(['ENDO'], ['EXTRACTION', 'ENDO'])).toEqual(['ENDO', 'EXTRACTION'])
  expect(withVisitWork(undefined, [])).toBeUndefined()
})
