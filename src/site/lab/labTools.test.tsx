import { screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { fakeLab, openLab, warmLab } from '../../test/lab'
import { server } from '../../test/server'
import { fireMinutes, needed, numberOf, numeric, type Recipe } from './labToolTexts'

/** «Инструменты» лаборатории (V601 бэкенда). «Сейчас» — 11 ноября 2026, полдень. */
beforeAll(warmLab, 60_000)
beforeEach(() => localStorage.clear())
afterEach(() => window.history.replaceState(null, '', '/'))

const gypsum: Recipe = { id: 1, kind: 'MIX', name: 'Гипс 4 класса', ratio: 22, vacuum: false }
const alloy: Recipe = { id: 2, kind: 'METAL', name: 'Сплав пробный', ratio: 8.76, spareG: 5, vacuum: false }
const glaze: Recipe = { id: 3, kind: 'FIRE', name: 'Глазурь', startC: 450, dryMin: 4, rateC: 55, endC: 890, holdMin: 1.5, vacuum: true, note: 'Подносить медленно' }
const card = (name: string) => screen.findByRole('region', { name })

/** Ответы — из списка: записали — он и вырос. */
function recipeServer(list: Recipe[], sent: { what: string; body?: unknown }[] = []) {
  const answer = () => HttpResponse.json({ recipes: list })
  server.use(
    http.get('*/web/l/recipes', answer),
    http.post('*/web/l/recipes', async ({ request }) => {
      const body = await request.json() as Schemas['LabRecipeViewsDraft']
      sent.push({ what: 'POST', body })
      list = [...list, { ...body, id: 9, vacuum: body.vacuum ?? false } as Recipe]
      return answer()
    }),
    http.put('*/web/l/recipes/:id', async ({ request, params }) => { sent.push({ what: `PUT ${params.id as string}`, body: await request.json() }); return answer() }),
    http.delete('*/web/l/recipes/:id', ({ params }) => { sent.push({ what: `DELETE ${params.id as string}` }); list = list.filter((r) => r.id !== Number(params.id)); return answer() }),
  )
}

test('Взвесили порошок или воск — сразу видно, сколько жидкости и металла; печь — по шагам и ко скольки готово', async () => {
  fakeLab()
  recipeServer([gypsum, alloy, glaze])
  const { user } = openLab('#/tools')
  await user.type(await screen.findByRole('textbox', { name: 'Гипс 4 класса: порошок, г' }), '150')
  expect(screen.getByText('33 мл')).toBeVisible()
  await user.type(screen.getByRole('textbox', { name: 'Сплав пробный: воск, г' }), '1,4')
  expect(screen.getByText('17,3 г')).toBeVisible()
  expect(screen.getByText('8,76 г на 1 г воска + 5 г на литник')).toBeVisible()
  const fire = within(await card('Программы печи'))
  expect(within(fire.getByText('450°').closest('ol')!).getAllByRole('listitem').map((s) => s.textContent))
    .toEqual(['450°', 'сушка 4 мин', '55°/мин', 'вакуум', '890°', 'держать 1,5 мин'])
  expect(fire.getByText('≈ 14 мин · поставить сейчас — готово к 12:14')).toBeVisible()
})

test('Пусто: цифры вписывает лаборатория; сохранили — можно считать, изменить и удалить', async () => {
  fakeLab()
  const sent: { what: string; body?: unknown }[] = []
  recipeServer([], sent)
  const { user } = openLab('#/tools')
  await user.click(await screen.findByRole('button', { name: 'Добавить: Порошок и жидкость' }))
  await user.type(screen.getByLabelText('Название'), 'Паковка')
  expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled()
  await user.type(screen.getByLabelText('Мл жидкости на 100 г'), '24,5')
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  await user.type(await screen.findByRole('textbox', { name: 'Паковка: порошок, г' }), '160')
  expect(screen.getByText('39,2 мл')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Изменить: Паковка' }))
  expect(screen.getByLabelText('Мл жидкости на 100 г')).toHaveValue('24,5')
  await user.click(screen.getByRole('button', { name: 'Удалить' }))
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Удалить' }))
  expect(await screen.findByText(/взвесили порошок/)).toBeVisible()
  expect(sent).toEqual([{ what: 'POST', body: { kind: 'MIX', name: 'Паковка', ratio: 24.5 } }, { what: 'DELETE 9' }])
})

test('Техник видит записи своей лаборатории, но не правит их', async () => {
  fakeLab({ cabinet: { technician: true, team: false }, own: { labName: undefined }, mine: { name: 'Азамат' } })
  recipeServer([{ ...glaze, lab: 'Проба-Лаб' }])
  openLab('#/tools')
  const fire = within(await card('Программы печи'))
  expect(await fire.findByText('от «Проба-Лаб»')).toBeVisible()
  expect(fire.queryByRole('button', { name: /^Изменить/ })).toBeNull()
  expect(fire.getByRole('button', { name: /^Добавить/ })).toBeVisible()
})

test('Числа: запятая и точка, лишнее не вводится; время программы', () => {
  expect([numberOf('1,4'), numberOf('1.4'), numberOf(''), numberOf('.'), numberOf('7,')]).toEqual([1.4, 1.4, null, null, 7])
  expect([numeric('1,4,5г'), numeric('12abc')]).toEqual(['1,45', '12'])
  expect(needed(gypsum, 100)).toBe(22)
  expect(fireMinutes({ ...glaze, dryMin: undefined, holdMin: undefined })).toBe(8)
})
