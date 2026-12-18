/// <reference types="node" />
import { readFileSync } from 'node:fs'

// CSS читаем файлом: в тестах Vite отдаёт .css пустыми, раскладку jsdom не считает — проверяем сами правила
const css = readFileSync('src/community/community.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ')
const rule = (selector: string) => {
  const body = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(([, sel]) => sel!.trim() === selector)?.[2]
  expect(body, `нет правила ${selector}`).toBeDefined()
  return body!
}

test('цвета каналов — токены оттенков разделов, без своих hex и без кораллового «сейчас»', () => {
  for (const tone of ['news', 'general', 'cases', 'tish', 'jobs']) {
    const body = rule(`.community-emoji.tone-${tone}`)
    expect(body, tone).not.toMatch(/#[0-9a-f]{3,8}\b/i)
    expect(body, tone).toMatch(/var\(--ico-/)
  }
})

test('телефон: «‹ к каналам», «⋯» сообщения и полоса «Темы недели» нажимаются по 44px', () => {
  expect(rule('.community-chat-head .mini-back')).toMatch(/min-height: 44px/)
  const touch = css.match(/@media \(hover: none\) \{ \.community-more \{([^}]*)\}/)?.[1] ?? ''
  expect(touch).toMatch(/min-width: 44px/)
  expect(touch).toMatch(/min-height: 44px/)
  expect(css).toMatch(/@media \(hover: none\) \{[^@]*\.community-pin-line \{ min-height: 44px; \}/)
})

test('«Позвать коллегу» в узкой колонке переносит кнопку, а не вылезает за карточку; пузырь с цитатой сжимается', () => {
  expect(rule('.community-invite-actions')).toMatch(/flex-wrap: wrap/)
  expect(rule('.community-bubble')).toMatch(/min-width: 0/)
})

test('«Клинические случаи»: белый 🦷 на плитке виден — своя заливка, белый на ней ≥ 3:1 в светлой и тёмной теме', () => {
  expect(rule('.community-emoji.tone-cases')).toMatch(/background: var\(--ico-tile-cases\)/)
  const tokens = readFileSync('src/tokens.css', 'utf8')
  const values = [...tokens.matchAll(/--ico-tile-cases: (#[0-9A-Fa-f]{6})/g)].map((m) => m[1]!)
  expect(values).toHaveLength(3) // светлая, тёмная по выбору и тёмная системная
  const lum = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
  }
  for (const v of values) expect((1.05 / (lum(v) + 0.05)), v).toBeGreaterThanOrEqual(3)
})
