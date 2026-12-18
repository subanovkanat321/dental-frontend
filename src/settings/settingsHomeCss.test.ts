/// <reference types="node" />
import { readFileSync } from 'node:fs'

// CSS читаем файлом: в тестах Vite отдаёт .css пустыми — проверяем само правило
const css = readFileSync('src/settings/settingsHome.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ')

test('«Настройки → Главное» на компьютере во всю ширину раздела (владелец, 2026-12-18)', () => {
  expect(css).toMatch(/@media \(min-width: 761px\) \{ \.settings\.settings-home \{ max-width: none; \} \}/)
})
