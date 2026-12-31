/// <reference types="node" />
import { readFileSync } from 'node:fs'

const read = (path: string) => readFileSync(path, 'utf8')
const loaded = (code: string, subset: string) => [...code.matchAll(new RegExp(`golos-text/${subset}-(\\d+)\\.css`, 'g'))].map((m) => m[1]!)

/**
 * 2026-12-31: кыргызским буквам добавили вес 700, а сайт его не грузит — и весь жирный текст сайта и кабинета лаборатории
 * нарисовался чужим шрифтом: вес есть, а обычных букв в нём нет.
 */
test.each(['src/main.tsx', 'src/site/mount.tsx'])('каждый вес Golos Text в %s — со всеми буквами: русскими, латинскими и кыргызскими', (entry) => {
  const code = read(entry)
  const shared = [...read('src/fonts.css').matchAll(/font-family: 'Golos Text';[^}]*?font-weight: (\d+)/g)].map((m) => m[1]!)
  const kyrgyz = [...shared, ...loaded(code, 'cyrillic-ext')].sort()
  expect(kyrgyz.length).toBeGreaterThan(2)
  expect(loaded(code, 'cyrillic').sort()).toEqual(kyrgyz)
  expect(loaded(code, 'latin').sort()).toEqual(kyrgyz)
})
