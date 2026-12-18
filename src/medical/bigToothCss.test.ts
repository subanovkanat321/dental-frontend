/// <reference types="node" />
import { readFileSync } from 'node:fs'

// CSS читаем файлом: в тестах Vite отдаёт .css пустыми, раскладку jsdom не считает — проверяем само правило
const css = readFileSync('src/medical/bigTooth.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ')

test('«Открыть зуб крупно» — кнопка под рисунком, в потоке: не наезжает на рисунок (2026-12-18, было «3D» в уголке)', () => {
  const body = css.match(/\.big-tooth-cta \{([^}]*)\}/)?.[1] ?? ''
  expect(body).toMatch(/display: flex/)
  expect(body).toMatch(/border-radius: 999px/)
  expect(body).not.toMatch(/position: absolute/)
})
