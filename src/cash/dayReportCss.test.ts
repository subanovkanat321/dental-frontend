/// <reference types="node" />
import { readFileSync } from 'node:fs'

// Раскладку jsdom не считает, а .css в тестах пустой — правила читаем файлом
const css = readFileSync('src/cash/dayReport.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ')
const tsx = readFileSync('src/cash/DayReport.tsx', 'utf8')

test('плитки «Кассы дня»: сколько в ряд — по ширине отчёта, сумма уходит под подпись, а не за край (2026-12-25)', () => {
  expect(css).toContain('.day-report-box { container-type: inline-size; }')
  expect(css).toMatch(/@container \(max-width: 1080px\) \{ \.day-report \{ grid-template-columns: repeat\(2,/)
  expect(css).toMatch(/\.day-report-col dl > div \{[^}]*flex-wrap: wrap/)
})

test('итог плитки — свой класс: общий .total красил его бирюзовым градиентом, на тёмном «Сальдо дня» итога не было видно', () => {
  expect(tsx).not.toMatch(/className="total"|`total /)
  expect(css).toMatch(/\.day-report-col\.saldo h3, \.day-report-col\.saldo dd \{ color: #fff; \}/)
})
