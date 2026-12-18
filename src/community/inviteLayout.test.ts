/// <reference types="node" />
import { readFileSync } from 'node:fs'

// CSS читаем файлом: в тестах Vite отдаёт .css пустыми. Раскладку jsdom не считает — проверяем правила
const css = readFileSync('src/community/community.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ')
const rule = (selector: string) => css.match(new RegExp(`${selector.replace(/[.*]/g, '\\$&')} \\{([^}]*)\\}`))?.[1] ?? ''

test('«Позвать коллегу» в узкой колонке каналов (~290 px): кнопки не вылезают за рамку карточки', () => {
  // Трек сетки не шире карточки (без minmax(0, …) он растягивался по двум кнопкам в строку — 298 px в карточке 266 px)
  expect(rule('.community-invite')).toContain('grid-template-columns: minmax(0, 1fr)')
  // Не влезают в строку — вторая кнопка переносится вниз
  expect(rule('.community-invite-actions')).toContain('flex-wrap: wrap')
})
