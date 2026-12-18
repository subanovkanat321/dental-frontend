/// <reference types="node" />
import { readFileSync } from 'node:fs'

// CSS читаем файлом: в тестах Vite отдаёт .css пустыми, раскладку jsdom не считает — проверяем само правило
const css = readFileSync('src/medical/bigTooth.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ')

test('значок «3D» у «Схемы зуба» — в правом верхнем углу, не внизу поверх подписи', () => {
  const body = css.match(/\.big-tooth-badge \{([^}]*)\}/)?.[1] ?? ''
  expect(body).toMatch(/top: -6px/)
  expect(body).toMatch(/right: -6px/)
  expect(body).not.toMatch(/bottom:/)
})
