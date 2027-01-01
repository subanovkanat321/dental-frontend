// «О новом знают руководство, поиск и Альтрон» — проверка по изменениям (скилл feature-done, первый шаг).
//
// Три «знающих» в Tish:
//   руководство — src/site/guide/content.ts (его же читает поиск по приложению);
//   поиск       — src/search/synonyms.ts (слова «по смыслу») и src/search/helpScreens.ts (куда ведёт раздел);
//   Альтрон     — база знаний бэкенда support/knowledge-base.md и support/guide.md (руководство + карта меню).
//
// Экраны меню сверяет сторож src/help/known.test.ts: новый пункт меню без руководства, слов поиска или строки в базе
// знаний не проходит тесты (то же — разделы приложения пациента и страницы кабинета лаборатории). Этот скрипт смотрит
// то, чего сторож не видит, — что изменилось ВНУТРИ экранов:
//   1) запускает сторожей (экраны меню, слова поиска, разделы руководства, свежесть guide.md);
//   2) новые надписи экранов (кнопки, заголовки, поля), которых нет ни в руководстве, ни в базе знаний;
//   3) надписи, которых на экранах больше нет, а руководство, подсказки или база знаний их ещё называют. Не считаются:
//      смена одного значка («💬 Написать» → «Написать»), название, оставшееся в бэкенде (кнопка бота, письмо, журнал
//      действий — отдельный список «посмотреть»), и прежнее имя со словом «раньше» или «до 2026-12-30 —»;
//   4) новые разделы руководства без слов поиска;
//   5) новые пункты базы знаний без проверочного вопроса (kb-eval.tsv);
//   6) бэкенд, справочно: новые адреса API, миграции, новости, правки понимания речи без новых фраз.
//
// Запуск из корня фронта: node tools/feature-check/check.mjs [--base origin/main] [--base-back origin/main]
//   [--backend ../dental] [--no-tests]. Сравнивает с веткой main: считаются и закоммиченные, и ещё не закоммиченные правки.
// Код возврата 1 — сторожи красные или есть устаревшие названия; списки «посмотреть глазами» код не меняют.
// Дерево и изменения читаются одним вызовом git на репозиторий — секунды и на отрезке в тысячи файлов.
// В вывод идут только надписи интерфейса и пути файлов — данных пациентов здесь нет и быть не может.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { createServer } from 'vite'

const FRONT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const args = process.argv.slice(2)
const option = (name, fallback) => {
  const at = args.indexOf(`--${name}`)
  return at >= 0 && args[at + 1] ? args[at + 1] : fallback
}
const BASE = option('base', 'origin/main')
const BASE_BACK = option('base-back', BASE)
const BACK = resolve(FRONT, option('backend', process.env.TISH_BACKEND ?? '../dental'))
const RUN_TESTS = !args.includes('--no-tests')
const HAS_BACK = existsSync(join(BACK, 'src/main/resources/support/knowledge-base.md'))

const KB = 'src/main/resources/support/knowledge-base.md'
const KB_EVAL = 'src/test/resources/support/kb-eval.tsv'
const GUIDE = 'src/site/guide/content.ts'
/** Файлы «знаний» и тесты: надписи в них — не экран */
const NOT_SCREENS = [/^src\/site\/guide\//, /^src\/search\//, /^src\/tips\//, /^src\/test\//, /^src\/help\//, /^src\/site\/legal\//,
  /^src\/platform\//, /^src\/api\//, /\.test\.tsx?$/, /\.d\.ts$/]
const SCREEN_PATHS = ['src', ':(exclude)src/site/guide', ':(exclude)src/search', ':(exclude)src/tips', ':(exclude)src/test',
  ':(exclude)src/help', ':(exclude)*.test.ts', ':(exclude)*.test.tsx']

const CYRILLIC = /[А-Яа-яЁё]/

// ---------- git

const git = (repo, ...a) => execFileSync('git', ['-C', repo, '-c', 'core.quotepath=off', ...a], { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 })
const tryGit = (repo, ...a) => {
  try {
    return git(repo, ...a)
  } catch {
    return null
  }
}

function needBase(repo, base) {
  if (tryGit(repo, 'rev-parse', '--verify', '--quiet', `${base}^{commit}`) === null) {
    console.error(`Нет «${base}» в ${repo}. Обновите: git -C ${repo} fetch origin main — или укажите --base <ветка или коммит>.`)
    process.exit(2)
  }
}

/** Что изменилось к базе: закоммиченное, незакоммиченное и новые файлы. Путь → 'A' | 'M' | 'D'. */
function changedFiles(repo, base) {
  const out = new Map()
  for (const line of git(repo, 'diff', '--name-status', '--no-renames', base).split('\n')) {
    const m = /^([AMD])\t(.+)$/.exec(line)
    if (m) out.set(m[2], m[1])
  }
  for (const line of git(repo, 'status', '--porcelain', '--untracked-files=all').split('\n')) {
    if (line.startsWith('?? ')) out.set(line.slice(3), 'A')
  }
  return out
}

/** Добавленные и убранные строки к базе одним вызовом git: путь → { added, removed } (новый файл — весь добавлен). */
function diffAll(repo, base, pathspec, untracked) {
  const out = new Map()
  const of = (path) => out.get(path) ?? out.set(path, { added: [], removed: [] }).get(path)
  let current = null
  let inHunk = false
  for (const line of (tryGit(repo, 'diff', '-U0', '--no-renames', base, '--', ...pathspec) ?? '').split('\n')) {
    if (line.startsWith('diff --git ')) {
      current = null
      inHunk = false
    } else if (!inHunk && (line.startsWith('--- ') || line.startsWith('+++ '))) {
      // «--- a/путь» и «+++ b/путь»; у нового или удалённого файла одна из сторон — /dev/null
      if (!line.endsWith(' /dev/null')) current = of(line.slice(6).replace(/\t$/, ''))
    } else if (line.startsWith('@@')) {
      inHunk = true
    } else if (inHunk && current && line.startsWith('+')) {
      current.added.push(line.slice(1))
    } else if (inHunk && current && line.startsWith('-')) {
      current.removed.push(line.slice(1))
    }
  }
  for (const path of untracked) if (existsSync(join(repo, path))) of(path).added.push(...readFileSync(join(repo, path), 'utf8').split('\n'))
  return out
}

const untrackedOf = (repo) => (tryGit(repo, 'ls-files', '--others', '--exclude-standard') ?? '').split('\n').filter(Boolean)

const showAt = (repo, base, path) => tryGit(repo, 'show', `${base}:${path}`) ?? ''

/** Все строки дерева с кириллицей одним вызовом git: rev — в коммите, без rev — в рабочей копии (с новыми файлами). */
function linesIn(repo, rev, paths) {
  const where = rev ? [rev, '--', ...paths] : ['--untracked', '--', ...paths]
  return (tryGit(repo, 'grep', '-h', '-I', '--no-color', '-e', '', ...where) ?? '').split('\n').filter((line) => CYRILLIC.test(line))
}

// ---------- надписи

const NOISE = /^(Не получилось|Не удалось|Ошибка|Что-то пошло|Попробуйте)/

/** Строка кода без комментариев (в них тоже кириллица). */
function code(line) {
  const s = line.replace(/\{\/\*.*?\*\/\}/g, '').replace(/\/\*.*?\*\//g, '')
  if (/^\s*(\/\/|\*|\/\*)/.test(s)) return ''
  return s.replace(/(^|\s)\/\/\s.*$/, '$1')
}

/** Похоже на название: короткое, с заглавной, не предложение. */
function isLabel(text) {
  if (!CYRILLIC.test(text) || text.includes('${') || text.length < 3 || text.length > 48) return false
  if (/[.!?;]$/.test(text) || NOISE.test(text)) return false
  if (text.split(/\s+/).length > 6) return false
  const letter = /[\p{L}]/u.exec(text)
  return letter !== null && letter[0] === letter[0].toUpperCase() && letter[0] !== letter[0].toLowerCase()
}

/**
 * Надписи интерфейса в строке TSX/TS: строковые значения и текст между тегами и вставками. У строки со вставкой
 * (`Запись через бота${…}`, «Следующая веха: {…}») надпись — её начало до вставки.
 */
function labelsOf(line) {
  const s = code(line)
  if (!CYRILLIC.test(s) || /className="error"|role="alert"|throw new|Error\(/.test(s)) return []
  const found = []
  for (const m of s.matchAll(/(['"`])((?:(?!\1)[^\\\n])*)\1/g)) found.push(m[2].includes('${') ? m[2].slice(0, m[2].indexOf('${')) : m[2])
  for (const m of s.matchAll(/(?:^|[>}])([^<>{}]*)(?=[<{])/g)) if (!/['"`=;[\]]/.test(m[1])) found.push(m[1])
  if (!/[<>{}'"`=;()]/.test(s)) found.push(s)
  return found.map((t) => t.replace(/[\s:…(·—–-]+$/, '').trim()).filter(isLabel)
}

const flat = (text) => text.toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
/** То же, но ёлочки, стрелки и заглавные остаются: по ним видно, что слово стоит как название */
const flatNames = (text) => text.replace(/ё/g, 'е').replace(/Ё/g, 'Е').replace(/[^\p{L}\p{N}«»→+]+/gu, ' ').replace(/« /g, '«').replace(/ »/g, '»').trim()
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Слова, после которых название — прежнее: «раньше «Техподдержка»», «до 2026-12-30 — «Второе мнение»» */
const FORMER = /(?:раньше|прежде|бывш\p{L}*|больше нет|убрал\p{L}*|убран\p{L}*|переименова\p{L}*|до \d{4} \d\d \d\d)(?:[^«»]*«[^«»]*»)*[^«»]*$/u
/**
 * Название стоит в тексте как действующее: в ёлочках или в пути со стрелкой, и хотя бы раз — не как прежнее имя
 * («раньше «…»» и перечень за ним). Прежнее имя в базе знаний полезно: так спрашивают те, кто привык к старому.
 */
function named(text, title) {
  const name = escape(flat(title))
  for (const m of text.matchAll(new RegExp(`(«|→ )(${name})(»| →)`, 'giu'))) {
    // В пути со стрелкой название пишут с заглавной: «→ проверьте → «Отправить»» — действие, а не название
    if (m[1] !== '«' && m[3] !== '»' && m[2][0] !== m[2][0].toUpperCase()) continue
    if (!FORMER.test(text.slice(Math.max(0, m.index - 160), m.index).toLowerCase())) return true
  }
  return false
}
/** Надпись без значка и знаков по краям: «💬 Написать в WhatsApp» → «Написать в WhatsApp», «Гарантии ›» → «Гарантии» */
const core = (label) => label.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N})]+$/gu, '')

// ---------- база знаний

/** Пункты базы знаний — как их делит бэкенд (SupportKb.parse): «заголовок» и текст пункта одной строкой. */
function kbItems(markdown) {
  const out = []
  let heading = 'Tish'
  let current = ''
  const flush = () => {
    if (current) out.push({ heading, text: current.replaceAll('**', '').replaceAll('`', '') })
    current = ''
  }
  for (const raw of markdown.split('\n')) {
    const line = raw.trimEnd()
    if (line.startsWith('#')) {
      flush()
      heading = line.replace(/^#+\s*/, '').trim()
      continue
    }
    if (!line.trim() || (line.trimStart().startsWith('- ') && !line.startsWith('  '))) flush()
    if (line.trim()) current += (current ? ' ' : '') + line.trim().replace(/^- /, '')
  }
  flush()
  return out
}

// ---------- отчёт

const problems = []
const toLook = []
const say = (text = '') => console.log(text)
const list = (title, short, rows, into, max = 40) => {
  if (!rows.length) return
  say(`   ${title} (${rows.length}):`)
  for (const row of rows.slice(0, max)) say(`     · ${row}`)
  if (rows.length > max) say(`     … и ещё ${rows.length - max}`)
  into.push(`${short} — ${rows.length}`)
}

needBase(FRONT, BASE)
if (HAS_BACK) needBase(BACK, BASE_BACK)
const front = changedFiles(FRONT, BASE)
const back = HAS_BACK ? changedFiles(BACK, BASE_BACK) : new Map()
say(`«О новом знают руководство, поиск и Альтрон» — к ${BASE}`)
say(`Фронт: изменено файлов — ${front.size}. Бэкенд: ${HAS_BACK ? `изменено файлов — ${back.size}` : `не найден (${BACK}) — проверки базы знаний пропущены`}.`)

// 1. Сторожи
if (RUN_TESTS) {
  const run = spawnSync('npx', ['vitest', 'run', 'src/help/known.test.ts', 'src/help/targets.test.ts', 'src/search/appSearch.test.tsx', '--maxWorkers=2'],
    { cwd: FRONT, env: { ...process.env, TISH_BACKEND: BACK }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  if (run.status === 0) {
    say('\n1. Сторожи (экраны меню ↔ руководство, поиск, база знаний; свежесть guide.md): зелёные.')
  } else {
    say('\n1. Сторожи КРАСНЫЕ — экран меню не назван в руководстве, поиске или базе знаний, либо guide.md устарел:')
    const lines = `${run.stdout}\n${run.stderr}`.split('\n').filter((l) => /×|AssertionError|FAIL|^\s+[-+]\s|Error:/.test(l))
    for (const line of lines.slice(0, 60)) say(`  ${line.trimEnd()}`)
    say('  Подробно: npx vitest run src/help/known.test.ts src/help/targets.test.ts src/search/appSearch.test.tsx')
    problems.push('сторожи красные')
  }
} else {
  say('\n1. Сторожи не запускались (--no-tests): npx vitest run src/help/known.test.ts src/help/targets.test.ts src/search/appSearch.test.tsx')
}

// 2–3. Надписи экранов: что добавили и что убрали к базе, и какие надписи были и есть во всём дереве
const isScreen = (path) => /^src\/.*\.tsx?$/.test(path) && !NOT_SCREENS.some((re) => re.test(path))
const labelSet = (lines) => {
  const out = new Set()
  for (const line of lines) for (const label of labelsOf(line)) out.add(label)
  return out
}
const addedAt = new Map()
const removedLabels = new Set()
for (const [path, { added, removed }] of diffAll(FRONT, BASE, ['src'], untrackedOf(FRONT).filter(isScreen))) {
  if (!isScreen(path)) continue
  for (const line of added) for (const label of labelsOf(line)) if (!addedAt.has(label)) addedAt.set(label, path)
  for (const line of removed) for (const label of labelsOf(line)) removedLabels.add(label)
}
const labelsBefore = labelSet(linesIn(FRONT, BASE, SCREEN_PATHS))
const labelsNow = labelSet(linesIn(FRONT, null, SCREEN_PATHS))
// Руководство, поиск и карта меню — как их видит приложение (тот же способ, что у scripts/export-guide.mjs)
const server = await createServer({ root: FRONT, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const { CHAPTERS, sectionId } = await server.ssrLoadModule('/src/site/guide/content.ts')
const { SYNONYMS } = await server.ssrLoadModule('/src/search/synonyms.ts')
const { HELP_SCREENS } = await server.ssrLoadModule('/src/search/helpScreens.ts')
const { guideMarkdown } = await server.ssrLoadModule('/src/site/guide/markdown.ts')
await server.close()
const guideText = guideMarkdown()
const kbText = HAS_BACK ? readFileSync(join(BACK, KB), 'utf8') : ''
const guideFlat = flat(guideText)
const kbFlat = flat(kbText)

const fresh = [...addedAt].filter(([label]) => !labelsBefore.has(label))
const unknown = []
const halfKnown = []
for (const [label, path] of fresh) {
  const key = flat(label)
  const inGuide = guideFlat.includes(key)
  const inKb = !HAS_BACK || kbFlat.includes(key)
  if (!inGuide && !inKb) unknown.push(`«${label}» — ${path}`)
  else if (!inGuide) halfKnown.push(`«${label}» — ${path}: нет в руководстве`)
  else if (!inKb) halfKnown.push(`«${label}» — ${path}: нет в базе знаний`)
}
say(`\n2. Новых надписей на экранах: ${fresh.length}.`)
list('Нет ни в руководстве, ни в базе знаний — про главное допишите (кнопка, заголовок, поле), служебное пропустите', 'надписи, о которых никто не знает', unknown, toLook)
list('Знает только одно из двух', 'надписи, которые знает только руководство или только база знаний', halfKnown, toLook, 25)

const goneLabels = [...removedLabels].filter((label) => label.length >= 4 && !labelsNow.has(label))
/** Названия на экранах без значков и знаков: «💬 Написать в WhatsApp» стала «Написать в WhatsApp» — название то же */
const namesNow = new Set([...labelsNow].map(flat))
const tipsText = existsSync(join(FRONT, 'src/tips/catalog.ts')) ? readFileSync(join(FRONT, 'src/tips/catalog.ts'), 'utf8') : ''
const helpScreensText = existsSync(join(FRONT, 'src/search/helpScreens.ts')) ? readFileSync(join(FRONT, 'src/search/helpScreens.ts'), 'utf8') : ''
const knowers = [['руководство', flatNames(guideText)], ['подсказки «Совет дня»', flatNames(tipsText)], ['поиск (helpScreens)', flatNames(helpScreensText)],
  ['база знаний', flatNames(kbText)]]
const stale = []
const staleMaybe = []
const told = new Set()
for (const label of goneLabels) {
  const where = knowers.filter(([, text]) => named(text, label)).map(([name]) => name)
  if (!where.length || namesNow.has(flat(label)) || told.has(flat(label))) continue
  told.add(flat(label))
  // То же название в бэкенде (кнопка бота, письмо, журнал действий): либо переименовать и там, либо это его надпись — решает человек
  const files = HAS_BACK
    ? (tryGit(BACK, 'grep', '-F', '-l', '-e', core(label) || label, '--', 'src/main', ':(exclude)src/main/resources/support') ?? '').split('\n').filter(Boolean)
    : []
  if (files.length) {
    staleMaybe.push(`«${label}» — на экранах её больше нет; называют: ${where.join(', ')}; в бэкенде: ${files.map((f) => f.split('/').pop()).slice(0, 3).join(', ')}`)
  } else {
    stale.push(`«${label}» — на экранах её больше нет, а называют: ${where.join(', ')}`)
  }
}
say(`\n3. Надписей убрано или переименовано: ${goneLabels.length}.`)
list('УСТАРЕВШИЕ названия — поправьте там, где их ещё называют (прежнее имя можно оставить со словом «раньше»)', 'устаревшие названия', stale, problems)
list('С экранов ушли, но так же называет бэкенд (бот, письмо, журнал действий) — обычно всё верно; проверьте, если переименовывали',
  'названия, которые остались только в бэкенде', staleMaybe, toLook)

// 4. Новые разделы руководства без слов поиска
const titlesBefore = new Set([...showAt(FRONT, BASE, GUIDE).matchAll(/title:\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)].map((m) => m[2].replace(/\\(.)/g, '$1')))
const worded = new Set(SYNONYMS.map(([target]) => target))
const wordless = []
for (const chapter of CHAPTERS) {
  for (const section of chapter.sections) {
    if (titlesBefore.has(section.title)) continue
    const key = `${chapter.id}/${sectionId(section)}`
    const pointed = (HELP_SCREENS[key] ?? '').split(' — ')[0].split('|').filter(Boolean)
    if (worded.has(`help:${section.title}`) || worded.has(`h:${key}`) || pointed.some((id) => worded.has(id))) continue
    wordless.push(`«${section.title}» — добавьте в src/search/synonyms.ts строку ['help:${section.title}', 'как это ищут своими словами']`)
  }
}
say(`\n4. Новых разделов руководства: ${CHAPTERS.flatMap((c) => c.sections).filter((s) => !titlesBefore.has(s.title)).length}.`)
list('Без слов поиска', 'разделы руководства без слов поиска', wordless, toLook)

// 5. Новые пункты базы знаний без проверочного вопроса
if (HAS_BACK) {
  const before = new Set(kbItems(showAt(BACK, BASE_BACK, KB)).map((e) => flat(e.text).slice(0, 50)))
  const expected = readFileSync(join(BACK, KB_EVAL), 'utf8').split('\n').filter((l) => l.trim() && !l.startsWith('#'))
    .flatMap((l) => (l.split('\t')[1] ?? '').split(' | ')).map((x) => x.trim()).filter((x) => x && x !== 'НЕТ')
  const items = kbItems(kbText).filter((e) => !before.has(flat(e.text).slice(0, 50)))
  const unasked = items.filter((e) => !expected.some((x) => `«${e.heading}»: ${e.text}`.includes(x)))
    .map((e) => `[${e.heading}] ${e.text.slice(0, 90)}…`)
  say(`\n5. Новых или переписанных пунктов базы знаний: ${items.length}.`)
  list(`Без проверочного вопроса в ${KB_EVAL} (вопрос <TAB> кусок пункта) — добавьте хотя бы к главным`, 'пункты базы знаний без проверочного вопроса', unasked, toLook, 25)
}

// 6. Бэкенд, справочно
if (HAS_BACK) {
  const notes = []
  const operations = (json) => {
    try {
      return new Set(Object.entries(JSON.parse(json).paths ?? {}).flatMap(([path, methods]) => Object.keys(methods).map((m) => `${m.toUpperCase()} ${path}`)))
    } catch {
      return new Set()
    }
  }
  const apiNow = existsSync(join(BACK, 'docs/api/openapi.json')) ? readFileSync(join(BACK, 'docs/api/openapi.json'), 'utf8') : ''
  const apiBefore = operations(showAt(BACK, BASE_BACK, 'docs/api/openapi.json'))
  const newOperations = [...operations(apiNow)].filter((o) => !apiBefore.has(o))
  if (newOperations.length) notes.push(`новые адреса API (${newOperations.length}): ${newOperations.slice(0, 12).join(', ')}${newOperations.length > 12 ? ', …' : ''} — умеет ли это экран и знает ли о нём руководство`)
  const apiFront = existsSync(join(FRONT, 'api/openapi.json')) ? readFileSync(join(FRONT, 'api/openapi.json'), 'utf8') : ''
  if (apiNow && apiFront && apiNow !== apiFront) notes.push('контракт фронта отстал от бэкенда: npm run api:sync')
  const migrations = [...back].filter(([p, s]) => s === 'A' && /db\/migration\/V\d+__/.test(p)).map(([p]) => p.split('/').pop())
  if (migrations.length) notes.push(`новые миграции: ${migrations.join(', ')} — новые данные видны на экране и описаны`)
  const newsTest = existsSync(join(BACK, 'src/test/java/kg/dental/platform/internal/NewsDraftsTests.java'))
    ? readFileSync(join(BACK, 'src/test/java/kg/dental/platform/internal/NewsDraftsTests.java'), 'utf8') : ''
  for (const [path, status] of back) {
    const m = /src\/main\/resources\/news\/(.+)\.md$/.exec(path)
    if (m && status === 'A' && m[1] !== 'README') notes.push(`новость ${m[1]}${newsTest.includes(m[1]) ? '' : ' — её id нет в NewsDraftsTests.realDraftsAreValid'}`)
  }
  const speech = [...back.keys()].some((p) => p.startsWith('altron/src/main/'))
  const phrases = [...back.keys()].some((p) => p.startsWith('altron/src/test/resources/'))
  if (speech && !phrases) notes.push('правили понимание речи (altron/src/main), а новых фраз в altron/src/test/resources нет — скилл altron-train, прогон с -Pmass')
  if (back.has(KB) || back.has(KB_EVAL) || back.has('src/main/resources/support/guide.md')) {
    notes.push('меняли базу знаний: ./mvnw test -Dtest=SupportKbEvalTests,SupportBotTextTests')
  }
  say('\n6. Бэкенд, справочно:')
  for (const note of notes) say(`  · ${note}`)
  if (!notes.length) say('  · ничего, что требует внимания')
}

// 7. Экраны менялись, а знания не тронуты
const knowledgeTouched = front.has(GUIDE) || back.has(KB)
if (fresh.length && !knowledgeTouched) {
  say('\n7. На экранах появились новые надписи, а руководство и база знаний не менялись — скорее всего, о новом никто не знает.')
  toLook.push('знания не тронуты')
}

say('')
if (problems.length) say(`ИТОГ: исправить — ${problems.join('; ')}.`)
if (toLook.length) say(`${problems.length ? '' : 'ИТОГ: '}посмотреть глазами — ${toLook.join('; ')}.`)
if (!problems.length && !toLook.length) say('ИТОГ: о новом знают руководство, поиск и Альтрон.')
process.exit(problems.length ? 1 : 0)
