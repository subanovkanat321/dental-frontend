import type { Schemas } from '../api/client'
import { sectionsOf } from '../layout/menuSections'
import { subsOf } from '../layout/nav'
import { hashParts, PATIENTS_MOVED } from '../lib/route'
import { buildIndex } from '../search/searchIndex'
import { SYNONYMS } from '../search/synonyms'
import { CHAPTERS } from '../site/guide/content'
import { me } from '../test/fixtures'
import { TIPS } from '../tips/catalog'
import { tourSteps } from '../tour/steps'
import { resolvePlace } from './book'

/**
 * Сторож слоя помощи (аудит 2026-12-09, после переездов вкладок): куда ведут «Совет дня» («Показать»), слова поиска
 * «по смыслу», тур и старые адреса — всё должно открывать экран, который есть в меню хотя бы одной роли. Убрали или
 * перенесли вкладку и забыли совет или слово поиска — тест падает и говорит, что именно. Сотрудники вымышленные.
 */

type Me = Schemas['BookingViewsMe']

const ROLES: Me[] = [
  me,
  // «Импланты» и «Ортодонтия» есть только у клиник, где их ведут (me.implants, me.ortho)
  { ...me, admin: false, owner: false, doctorId: 1, implants: true, ortho: true },
  { ...me, admin: false, reception: true, doctorId: undefined },
  { ...me, admin: false, doctorId: undefined, assistantOf: [1] },
  { ...me, platform: true, owner: true },
]

/** Ключи всех экранов из индекса поиска всех ролей — тот же расчёт, что меню (nav.ts, settings/items). */
const SCREENS = new Set(ROLES.flatMap((who) => buildIndex(who, { sections: sectionsOf(who), subs: (p) => subsOf(p, who), lean: null }).map((i) => i.id)))
const HELP_TITLES = new Set(CHAPTERS.flatMap((c) => c.sections.map((s) => s.title)))

/**
 * Адрес (без «#/») → ключ экрана в индексе поиска, как его откроет приложение: сначала старые адреса ведут на новые
 * (lib/route hashParts), потом «Я» / «Помощь» — `m:`, раздел — `p:`, подраздел (и вкладка) — `s:`.
 */
function screenOf(path: string): string {
  window.history.replaceState(null, '', `/#/${path}`)
  const [page, item] = hashParts()
  const rest = window.location.hash.replace(/^#\/?/, '').split('/').slice(2).join('/')
  if (page === 'me' || page === 'help') return `m:${page}/${item}`
  if (!item) return `p:${page}`
  return `s:${page}/${item}${rest ? `/${rest.toLowerCase()}` : ''}`
}

afterEach(() => window.history.replaceState(null, '', '/'))

test('«Показать» у каждого совета дня открывает экран из меню', () => {
  for (const t of TIPS) {
    if (!('show' in t.action)) continue
    expect(SCREENS.has(screenOf(t.action.show)), `совет ${t.id} → ${t.action.show}`).toBe(true)
  }
})

test('каждое слово поиска «по смыслу» ведёт на существующий экран или раздел руководства', () => {
  for (const [target] of SYNONYMS) {
    if (target.startsWith('help:')) expect(HELP_TITLES.has(target.slice(5)), target).toBe(true)
    else expect(SCREENS.has(target), target).toBe(true)
  }
})

test('тур: разделы шагов есть в меню, у каждого шага есть элемент с data-tour в коде', () => {
  const sources = Object.values(import.meta.glob(['../**/*.tsx', '!../**/*.test.tsx'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>).join('\n')
  for (const who of ROLES.slice(0, 4)) {
    for (const phone of [false, true]) {
      for (const step of tourSteps(who, phone)) {
        if (step.page) expect(SCREENS.has(`p:${step.page}`), `${step.id} → ${step.page}`).toBe(true)
        for (const t of step.target) {
          const nav = t.startsWith('nav-') && SCREENS.has(`p:${t.slice(4)}`)
          expect(nav || sources.includes(`data-tour="${t}"`), `тур ${step.id}: data-tour="${t}"`).toBe(true)
        }
      }
    }
  }
})

test('старые адреса после переездов 2026-12-09 открывают новые места', () => {
  expect(screenOf('patients/calls')).toBe('s:patients/tasks')
  expect(screenOf('patients/leads')).toBe('s:patients/tasks')
  expect(screenOf('schedule/calls')).toBe('s:patients/tasks')
  expect(screenOf('patients/beforeafter')).toBe('s:clinic/beforeafter')
  // Сторож не пустой: убранной вкладки в меню нет
  expect(SCREENS.has(screenOf('patients/requests'))).toBe(false)
  // «Запросы города» — переключатель внутри «Вопросов» (третий кусок адреса), экран — «Вопросы»
  window.history.replaceState(null, '', '/#/patients/opinions')
  hashParts()
  expect(window.location.hash).toBe('#/patients/questions/opinions')
  for (const to of Object.values(PATIENTS_MOVED)) {
    const [page, item] = to.split('/')
    expect(SCREENS.has(`s:${page}/${item}`), to).toBe(true)
  }
})

test('советы «Подробнее» и разделы руководства в поиске — существующие разделы', () => {
  for (const t of TIPS) {
    if (!('guide' in t.action)) continue
    const [chapter, section] = t.action.guide.split('/')
    expect(resolvePlace([chapter!, section!], CHAPTERS), t.id).toEqual({ chapter, section })
  }
})
