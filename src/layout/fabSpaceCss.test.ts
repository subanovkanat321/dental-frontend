/// <reference types="node" />
import { readFileSync } from 'node:fs'

// CSS читаем файлом: в тестах Vite отдаёт .css пустыми, раскладку jsdom не считает — проверяем сами правила
const flat = (path: string) => readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ')

test('кнопка ассистента не закрывает конец страницы: на компьютере запас 92px (24 + 52 + 16), на телефоне — над кружком «Tish AI»', () => {
  expect(flat('src/crm.css')).toMatch(/@media \(min-width: 761px\) \{ \.shell:has\(\.help-fab\) \.workspace \{ padding-bottom: 92px; \} \}/)
  // Кружок на телефоне: 54px + 5px над панелью меню (~72px) — запас 150px его перекрывает
  expect(flat('src/ui-v2.css')).toMatch(/\.ui-v2 \.shell:has\(\.center-tab\) \.workspace \{ padding-bottom: calc\(150px \+ env\(safe-area-inset-bottom\)/)
})
