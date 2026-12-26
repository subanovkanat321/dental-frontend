/// <reference types="node" />
import { readFileSync } from 'node:fs'

import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { appointment, me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

// CSS читаем файлом: в тестах Vite отдаёт .css (и ?raw) пустыми
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const styles = read('../tokens.css') + read('../crm.css')
const learn = read('../learn/learn.css')
const teeth = read('../medical/toothChart.css')

afterEach(() => {
  window.location.hash = ''
})

/** Все правила CSS с ровно этим селектором (в начале строки), склеенные: свойства могут быть в нескольких. */
function rule(css: string, selector: string): string {
  const found = css.split('\n').flatMap((line, i, lines) => {
    if (line.trim().startsWith(`${selector} {`) === false) return []
    const rest = lines.slice(i).join('\n')
    return [rest.slice(0, rest.indexOf('}'))]
  })
  expect(found.length, `нет правила ${selector} (длина CSS ${css.length})`).toBeGreaterThan(0)
  return found.join('\n')
}

test('карточка «на весь экран»: высота от top до bottom, лишнее листается внутри', () => {
  // align-self: start у fixed-блока = высота по содержимому: низ уходил за окно, колесо ничего не листало
  const full = rule(styles, '.panel.panel-full, .day-summary.ds-full').replace(/\s+/g, ' ')
  expect(full).toContain('align-self: stretch')
  expect(full).toContain('overflow: auto')
})

test('панель справа (карточка приёма, пациента, материал, формы) прокручивается внутри и не выше окна от своего верха', () => {
  const panel = rule(styles, '.panel').replace(/\s+/g, ' ')
  // Не «100vh - 32px»: панель под шапкой раздела уходила низом за край экрана (ноутбук, масштаб 125–150%)
  expect(panel).toContain('max-height: calc(100dvh - var(--panel-top, 16px) - 16px)')
  expect(panel).toContain('overflow-y: auto')
  expect(panel).toContain('overscroll-behavior: contain')
  expect(rule(styles, '.day-summary')).toContain('var(--panel-top, 16px)')
  // Меню слева на низком окне: пункты не обрезаются — меню листается само
  expect(rule(styles, '.sidebar')).toContain('overflow-y: auto')
})

test('остальные окна поверх — со своей прокруткой: подтверждение, «Ещё», календарь, презентация, зубы во весь экран', () => {
  expect(rule(styles, '.confirm')).toContain('overflow-y: auto')
  expect(rule(styles, '.date-pop')).toContain('overflow-y: auto')
  expect(rule(styles, '.more-card')).toContain('overflow-y: auto')
  expect(rule(learn, '.lsn-stage')).toContain('overflow-y: auto')
  expect(rule(teeth, '.tooth-fullscreen')).toContain('overflow-y: auto')
})

test('открытой карточке приёма ставится --panel-top — где её верх на экране (не меньше 16px)', async () => {
  const a = appointment(10, 1, '10:00', 'Бакыт М.')
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(new URL(request.url).searchParams.get('doctorId') === '1' ? [a] : [])),
  )
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  const panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
  await waitFor(() => expect(panel.style.getPropertyValue('--panel-top')).toBe('16px'))
})

test('телефон: открыта карточка — страница под ней не прокручивается (iPhone сдвигал карточку вместе со страницей)', () => {
  expect(styles).toContain('html:has(.workspace .panel), html:has(.workspace .panel) body { overflow: hidden; overscroll-behavior: none; }')
})

test('галочка в .field — своей ширины (не «width: 100%» поля): подпись сразу за ней, а не столбиком справа', () => {
  const check = rule(styles, '.field :is(input[type=checkbox], input[type=radio])').replace(/\s+/g, ' ')
  expect(check).toContain('width: auto')
  expect(check).toContain('flex: none')
})

test('карточка: под липкой шапкой — линия, у низа — запас под плашку «Сохранить»', () => {
  expect(rule(styles, '.panel > .panel-head')).toContain('border-bottom')
  expect(rule(styles, '.panel').replace(/\s+/g, ' ')).toContain('scroll-padding-bottom')
})

test('телефон: карточка приёма (всегда .panel-full) — ровно в видимой части экрана, а не у верха окна', () => {
  // 2026-12-10, iPhone: top: 0 здесь перебивал --vv-top у .panel — с клавиатурой карточка оставалась у верха окна,
  // видимая часть уезжала вниз, и сквозь низ карточки было видно расписание
  const full = rule(styles, '.panel.panel-full').replace(/\s+/g, ' ')
  expect(full).toContain('top: var(--vv-top, 0px)')
  expect(full).toContain('height: var(--vv-height, 100dvh)')
  expect(full).toContain('bottom: auto')
  expect(full).not.toMatch(/top: 0[;\s]/)
})

test('телефон, клавиатура открыта: нижнее меню и «💬» прячутся, не висят над клавиатурой', () => {
  const hidden = rule(styles, '.kb-open .sidebar, .kb-open .help-fab')
  expect(hidden).toContain('visibility: hidden')
})

test('телефон: Tish AI — во всю видимую часть экрана, без листа на 85 %: готовые вопросы видны сразу', () => {
  const css = read('../account/helpchat.css')
  const phone = css.slice(css.indexOf('@media (max-width: 760px)'))
  const float = rule(phone, '.help-float').replace(/\s+/g, ' ')
  expect(float).toContain('top: var(--vv-top, 0px)')
  expect(float).toContain('height: var(--vv-height, 100dvh)')
  const chat = rule(phone, '.help-float .panel.help-chat').replace(/\s+/g, ' ')
  expect(chat).toContain('height: 100%')
  expect(chat).toContain('max-height: none')
  // Под вырезом и полоской «Домой» — отступы
  expect(chat).toContain('env(safe-area-inset-top)')
  expect(chat).toContain('env(safe-area-inset-bottom)')
})
