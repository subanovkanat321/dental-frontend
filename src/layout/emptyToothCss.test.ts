/// <reference types="node" />
import { readFileSync } from 'node:fs'

// CSS читаем файлом: в тестах Vite отдаёт .css пустыми — проверяем сами правила
const css = readFileSync('src/ui-v3.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ')

test('большой зуб фоном — на всех пустых экранах (кроме компактных), как в «Лаборатории»', () => {
  expect(css).toMatch(/\.empty-state:not\(\.compact\)::before \{[^}]*hero-tooth\.svg/)
  // зуб больше не показываем: зуб сам говорит «здесь пусто»
  expect(css).toMatch(/\.empty-state:not\(\.compact\) \.empty-mark \{ display: none; \}/)
})

test('на компьютере пустой день и пустой раздел («Лаборатория») до низа экрана; зуб вписан целиком, а не обрезан (владелец, 2026-12-18: «че эт такое?»)', () => {
  expect(css).toMatch(/@media \(min-width: 761px\) \{ \.ui-v3 \.shell \.empty-state:not\(\.compact\) \{ min-height: max\(440px, calc\(100dvh - 270px\)\); \} \}/)
  // Вписан (contain) в блок — без translate: (с Chrome 104) и обрезки: одинаково и в старом браузере у клиник
  expect(css).toMatch(/\.empty-state:not\(\.compact\)::before \{[^}]*inset: 0;[^}]*center \/ contain no-repeat/)
  expect(css).not.toMatch(/empty-state[^{]*::before \{[^}]*translate:/)
})
