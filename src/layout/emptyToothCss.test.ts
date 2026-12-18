/// <reference types="node" />
import { readFileSync } from 'node:fs'

// CSS читаем файлом: в тестах Vite отдаёт .css пустыми — проверяем сами правила
const css = readFileSync('src/ui-v3.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ')

test('большой зуб фоном — на всех пустых экранах (кроме компактных), как в «Лаборатории»', () => {
  expect(css).toMatch(/\.empty-state:not\(\.compact\)::before \{[^}]*hero-tooth\.svg/)
  // Тишку больше не показываем: зуб сам говорит «здесь пусто»
  expect(css).toMatch(/\.empty-state:not\(\.compact\) \.empty-mark \{ display: none; \}/)
})

test('на компьютере пустой день расписания до низа экрана — зуб во всю ширину, как в «Лаборатории» (владелец, 2026-12-18)', () => {
  expect(css).toMatch(/@media \(min-width: 761px\) \{ \.ui-v3 \.shell \.empty-state:not\(\.compact\):not\(\.fill\) \{ min-height: max\(340px, calc\(100dvh - 270px\)\); \} \.ui-v3 \.shell \.empty-state:not\(\.compact\):not\(\.fill\)::before \{ width: min\(860px, 130%\);/)
})
