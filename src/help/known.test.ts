import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { HELP_SCREENS } from '../search/helpScreens'
import { SECTIONS as PATIENT_SECTIONS } from '../patient/app/nav'
import { APP_TEXTS } from '../patient/app/texts'
import { menuMap } from '../search/menuMap'
import { SYNONYMS } from '../search/synonyms'
import { CHAPTERS, sectionId } from '../site/guide/content'
import { guideMarkdown } from '../site/guide/markdown'
import { howToPages } from '../site/lab/labHowTo'
import { LAB_PAGES, type LabPageName } from '../site/lab/labRoute'

/**
 * Сторож «о новом знают руководство, поиск и Альтрон» (владелец 2027-01-01: «каждый раз, когда что-то добавится, чтобы
 * руководство, поиск и Альтрон знали об этом»). Экраны берём из меню — тем же расчётом, что само меню и поиск
 * (`search/menuMap.ts`): добавили раздел, подраздел, вкладку или пункт «Я» / «Помощь» — тест сам увидит новый экран и
 * не пройдёт, пока о нём не написано в трёх местах:
 *
 * 1. руководство (`site/guide/content.ts`): название экрана в «ёлочках» или раздел, который на него указывает
 *    (`search/helpScreens.ts`);
 * 2. поиск: слова «по смыслу» (`search/synonyms.ts`) — как это назовёт регистратура или врач своими словами;
 * 3. Альтрон и Tish AI: строка в базе знаний бэкенда (`support/knowledge-base.md`) и свежий `support/guide.md`
 *    (`npm run guide:export`) — эти проверки идут, когда рядом лежит бэкенд (`../dental` или TISH_BACKEND).
 *
 * То же — для разделов приложения пациента (`patient/app/nav.ts`): сотрудники спрашивают помощника, что видит пациент, — и для
 * страниц кабинета лаборатории (ответы «где это» у её Альтрона).
 *
 * Надписи и кнопки ВНУТРИ экранов тест не видит — их по диффу показывает `node tools/feature-check/check.mjs`
 * (скилл `feature-done`). «Платформа» — экраны команды Tish, руководство клиник о них не пишет.
 */

/** Текст для сверки: без эмодзи и знаков, «ё» = «е», в нижнем регистре; ёлочки и стрелки пути остаются. */
const flat = (text: string) => text.toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}«»→+]+/gu, ' ').replace(/« /g, '«').replace(/ »/g, '»').trim()

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Название стоит в тексте как название: в ёлочках («Должники») или в пути («Касса → Должники», «Касса» → «Должники»). */
const named = (text: string, title: string) => new RegExp(`(?:«|→ )${escape(flat(title))}(?:»| →)`).test(text)

const SCREENS = menuMap().map((s) => s.item)

const show = (ids: string[]) => ids.map((id) => `${id} «${SCREENS.find((s) => s.id === id)?.title ?? '?'}»`)

test('руководство: каждый экран меню назван в нём или на него указывает раздел', () => {
  const pointed = new Set(Object.values(HELP_SCREENS).flatMap((v) => v.split('|').map((o) => o.split(' — ')[0]!)))
  const guide = flat(CHAPTERS.flatMap((c) => c.sections.flatMap((s) => [s.title, s.text ?? '', ...s.steps, s.tip ?? ''])).join('\n'))
  const unknown = SCREENS.filter((s) => !pointed.has(s.id) && !named(guide, s.title)).map((s) => s.id)
  expect(show(unknown), 'Этих экранов нет в руководстве. Допишите раздел или шаг в src/site/guide/content.ts (название экрана — в «ёлочках») '
    + 'либо укажите экран у раздела в src/search/helpScreens.ts').toEqual([])
})

test('поиск: у каждого экрана меню есть слова «по смыслу»', () => {
  const worded = new Set(SYNONYMS.map(([target]) => target))
  const unknown = SCREENS.filter((s) => !worded.has(s.id)).map((s) => s.id)
  expect(show(unknown), 'У этих экранов нет слов поиска. Добавьте строку в src/search/synonyms.ts: как это назовут своими словами').toEqual([])
})

/** Бэкенд рядом (обычная раскладка: dental и dental-frontend в одной папке) — или путь в TISH_BACKEND. */
const BACKEND = resolve(process.env.TISH_BACKEND ?? '../dental', 'src/main/resources/support')
const HAS_BACKEND = existsSync(resolve(BACKEND, 'knowledge-base.md'))

test.skipIf(!HAS_BACKEND)('Альтрон: каждый экран меню назван в базе знаний бэкенда', () => {
  const kb = flat(readFileSync(resolve(BACKEND, 'knowledge-base.md'), 'utf8'))
  const unknown = SCREENS.filter((s) => !named(kb, s.title)).map((s) => s.id)
  expect(show(unknown), 'Об этих экранах Альтрон и Tish AI не знают. Допишите пункт в dental/src/main/resources/support/knowledge-base.md '
    + '(название экрана — в «ёлочках», «где нажать») и вопрос в src/test/resources/support/kb-eval.tsv').toEqual([])
})

test.skipIf(!HAS_BACKEND)('Альтрон: guide.md бэкенда собран из текущего руководства и карты меню', () => {
  // Разошлись — помощник читает вчерашнее руководство: npm run guide:export и закоммитить dental/…/support/guide.md
  expect(readFileSync(resolve(BACKEND, 'guide.md'), 'utf8') === guideMarkdown(), 'guide.md устарел: запустите npm run guide:export и закоммитьте файл в бэкенде').toBe(true)
})

/**
 * Страницы кабинета лаборатории, о которых «Альтрон» лаборатории не отвечает «где это» отдельным ответом, — и почему.
 * Новая страница кабинета сюда не попадает сама: ей нужен ответ в `site/lab/labHowTo.ts` (ru и ky).
 */
const LAB_NO_HOW_TO: Partial<Record<LabPageName, string>> = {
  home: '«Сегодня» — первый экран; сводку дня Альтрон читает сам («что сегодня»)',
  about: 'обёртка над «Персоналом», «Прайсом» и «Сайтом» — ответы ведут на них',
  bell: 'колокольчик виден на каждом экране',
  more: 'меню телефона, а не раздел',
}

test('кабинет лаборатории: про каждую страницу у Альтрона есть ответ «где это» (или причина, почему нет)', () => {
  const known = howToPages()
  expect(LAB_PAGES.filter((p) => !known.has(p)), 'Страница кабинета без ответа «как / где»: добавьте его в src/site/lab/labHowTo.ts (ru и ky)')
    .toEqual(Object.keys(LAB_NO_HOW_TO))
})

/** Раздел руководства о приложении пациента (якорь старый: на него ведут поиск и подсказки) и начало заголовка раздела базы знаний. */
const PATIENT_GUIDE = 'pacient-kalendar'
const PATIENT_KB = '## Приложение пациента'
/** Разделы приложения пациента — как в его меню (по-русски). */
const PATIENT_TITLES = PATIENT_SECTIONS.map((s) => APP_TEXTS.ru[s.label] ?? s.label)

test('приложение пациента: каждый раздел его меню назван в руководстве', () => {
  const section = CHAPTERS.flatMap((c) => c.sections).find((s) => sectionId(s) === PATIENT_GUIDE)
  expect(section, `В руководстве нет раздела «${PATIENT_GUIDE}» — о приложении пациента`).toBeDefined()
  const text = flat([section!.title, section!.text ?? '', ...section!.steps, section!.tip ?? ''].join('\n'))
  expect(PATIENT_TITLES.filter((title) => !named(text, title)), `Этих разделов приложения пациента нет в руководстве: допишите шаг в раздел «${PATIENT_GUIDE}» `
    + 'src/site/guide/content.ts (название раздела — в «ёлочках»)').toEqual([])
})

test.skipIf(!HAS_BACKEND)('приложение пациента: каждый раздел его меню назван в базе знаний бэкенда', () => {
  const kb = readFileSync(resolve(BACKEND, 'knowledge-base.md'), 'utf8')
  const from = kb.indexOf(PATIENT_KB)
  expect(from, `В базе знаний нет раздела «${PATIENT_KB}…»`).toBeGreaterThanOrEqual(0)
  const until = kb.indexOf('\n## ', from + 1)
  const text = flat(kb.slice(from, until < 0 ? undefined : until))
  expect(PATIENT_TITLES.filter((title) => !named(text, title)), `Об этих разделах приложения пациента Альтрон и Tish AI не знают: допишите пункт в раздел «${PATIENT_KB}…» `
    + 'dental/src/main/resources/support/knowledge-base.md (название раздела — в «ёлочках») и вопрос в kb-eval.tsv').toEqual([])
})
