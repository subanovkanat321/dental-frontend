/// <reference types="node" />
import { readFileSync } from 'node:fs'

// CSS читаем файлом: в тестах Vite отдаёт .css пустыми, раскладку jsdom не считает — проверяем сами правила
const read = (path: string) => readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ')
const ruleIn = (css: string, selector: string) => {
  const body = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(([, sel]) => sel!.trim() === selector)?.[2]
  expect(body, `нет правила ${selector}`).toBeDefined()
  return body!
}
/** Блок `@media (max-width: 760px) { … }` до следующего `@media` — телефонные правила файла. */
const phone = (css: string) => css.split('@media (max-width: 760px) {').slice(1).map((s) => s.split('@media')[0]).join(' ')

test('телефон: «‹ ›» смены дня — 44×44, а место в строке — как у прежних 38px', () => {
  const css = phone(read('src/ui-v2-schedule.css'))
  const step = ruleIn(css, '.ui-v2 .date-step')
  expect(step).toMatch(/width: 44px/)
  expect(step).toMatch(/height: 44px/)
  expect(ruleIn(css, '.ui-v2 .date-bar .date-step')).toMatch(/margin-inline: -3px/)
})

test('телефон: чипы «просрочено» и «заявка» видом 34px, а нажимаются по 44px — невидимая зона на 5px выше и ниже', () => {
  const css = phone(read('src/ui-v2-schedule.css'))
  expect(css).toMatch(/\.ui-v2 \.today-strip\.compact \.stat \{ min-height: 34px;/)
  expect(css).toMatch(/\.ui-v2 \.today-strip\.compact \.stat \{ position: relative; \}/)
  const zone = ruleIn(css, '.ui-v2 .today-strip.compact .stat::before')
  expect(zone).toMatch(/position: absolute/)
  expect(zone).toMatch(/inset: -5px 0/) // 34 + 5 + 5 = 44
})

test('«Дни рождения»: строка именинника, которая открывает карточку, — не ниже 44px', () => {
  expect(ruleIn(read('src/schedule/attention.css'), '.bd-list li.bd-tap')).toMatch(/min-height: 44px/)
})

test('«Сертификаты и награды» и фото клиники: стрелки порядка — 44×44, на сенсорном экране все кнопки — 44 в высоту', () => {
  const css = read('src/clinic/clinicSite.css')
  const move = ruleIn(css, '.cs-photo-actions .btn.cs-move')
  expect(move).toMatch(/min-width: 44px/)
  expect(move).toMatch(/min-height: 44px/)
  expect(css).toMatch(/@media \(hover: none\) \{ \.cs-photo-actions \.btn \{ min-height: 44px; \} \}/)
  // Класс стоит у обеих стрелок в обоих редакторах
  for (const file of ['src/clinic/ClinicAwardsEditor.tsx', 'src/clinic/ClinicSiteSettings.tsx']) {
    expect(readFileSync(file, 'utf8').match(/className="btn ghost cs-move"/g), file).toHaveLength(2)
  }
})
