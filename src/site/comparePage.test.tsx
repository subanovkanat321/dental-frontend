import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'

import { Compare } from './Compare'
import { Crm } from './Crm'
import { COMPARE, COMPARE_COLUMNS, NOT_YET } from './crmCompare'
import { LOSS_DEFAULTS, monthlyLoss } from './lossCalc'

const FILE = resolve(import.meta.dirname, '../../site/compare.html')
const ROOT = /<div id="root">[\s\S]*?<\/div>\n {4}<script type="module"/

const markup = () => renderToStaticMarkup(<Compare />)

// UPDATE_COMPARE_HTML=1 — переписать статичный HTML в site/compare.html по компоненту
if (process.env.UPDATE_COMPARE_HTML) {
  writeFileSync(FILE, readFileSync(FILE, 'utf8').replace(ROOT, `<div id="root">${markup()}</div>\n    <script type="module"`))
}

const html = readFileSync(FILE, 'utf8')

test('site/compare.html: робот без JS видит ту же страницу, что рисует Compare.tsx', () => {
  expect(html.match(ROOT)?.[0]).toBe(`<div id="root">${markup()}</div>\n    <script type="module"`)
  expect(html).toContain('<title>Сравнение программ для стоматологии в Кыргызстане | Tish</title>')
  expect(html).toContain('<link rel="canonical" href="https://tish.kg/compare" />')
  expect(html).toContain('src="/src/site/entry/compare.tsx"')
  for (const href of ['/crm', '/about', '/tour', '/start', '/join#form', '#calculator']) expect(markup()).toContain(`href="${href}"`)
})

test('/compare: та же таблица и «Чего нет», что на /crm — одна правда из crmCompare.ts', () => {
  render(<Compare />)
  const table = screen.getByRole('table')
  expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual([...COMPARE_COLUMNS])
  expect(within(table).getAllByRole('rowheader').map((h) => h.textContent)).toEqual(COMPARE.map(([title]) => title))
  const notYet = screen.getByRole('region', { name: 'Чего в Tish пока нет' })
  expect(within(notYet).getAllByRole('listitem')).toHaveLength(NOT_YET.length)
  // Таблица на /crm — та же разметка
  const crmTable = renderToStaticMarkup(<Crm />).match(/<table[\s\S]*?<\/table>/)?.[0]
  expect(markup()).toContain(crmTable)
})

test('/compare: без цен Tish, тарифов и названий программ', () => {
  const text = markup().replace(/<section id="calculator"[\s\S]*?<\/section>/, '')
  expect(text).not.toMatch(/\d\s?сом|\$|тариф|бесплатн/i)
  // В калькуляторе — только деньги клиники, и тоже без «бесплатно» и тарифов
  expect(markup()).not.toMatch(/тариф|бесплатн/i)
})

test('калькулятор: (неявки + без ответа) × чек × 52/12, округлено до сотни; пустое и минус — ноль', () => {
  expect(monthlyLoss(3, 5, 2500)).toBe(86_700)
  expect(monthlyLoss(1, 0, 1000)).toBe(4_300)
  expect(monthlyLoss(-2, Number.NaN, 1000)).toBe(0)
  expect(monthlyLoss(2, 2, -500)).toBe(0)
})

test('калькулятор: считает по вводу клиники, итог за месяц и за год', () => {
  render(<Compare />)
  const calc = screen.getByRole('region', { name: 'Сколько стоят пустые кресла?' })
  const sum = (n: number) => new Intl.NumberFormat('ru-RU').format(n)
  const first = monthlyLoss(LOSS_DEFAULTS.noShows, LOSS_DEFAULTS.missed, LOSS_DEFAULTS.check)
  expect(calc.textContent).toContain(`${sum(first)} сом`)
  fireEvent.change(within(calc).getByLabelText(/Неявок в неделю/), { target: { value: '4' } })
  fireEvent.change(within(calc).getByLabelText(/Обращений без ответа/), { target: { value: '6' } })
  fireEvent.change(within(calc).getByLabelText(/Средний чек/), { target: { value: '3000' } })
  expect(calc.textContent).toContain(`${sum(130_000)} сом`)
  expect(calc.textContent).toContain(`${sum(1_560_000)} сом`)
})

test('/crm#compare ведёт на /compare', () => {
  expect(renderToStaticMarkup(<Crm />)).toContain('href="/compare"')
})
