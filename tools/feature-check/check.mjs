// «О новом знают руководство, поиск и Альтрон» — проверка по изменениям (скилл feature-done, первый шаг).
//
// Три «знающих» в Tish:
//   руководство — src/site/guide/content.ts (его же читает поиск по приложению);
//   поиск       — src/search/synonyms.ts (слова «по смыслу») и src/search/helpScreens.ts (куда ведёт раздел);
//   Альтрон     — база знаний бэкенда support/knowledge-base.md и support/guide.md (руководство + карта меню).
//
// Экраны меню сверяет сторож src/help/known.test.ts: новый пункт меню без руководства, слов поиска или строки в базе
// знаний не проходит тесты. Этот скрипт смотрит то, чего сторож не видит, — что изменилось ВНУТРИ экранов:
//   1) запускает сторожей (экраны меню, слова поиска, разделы руководства, свежесть guide.md);
//   2) новые надписи экранов (кнопки, заголовки, поля), которых нет ни в руководстве, ни в базе знаний;
//   3) надписи, которых в коде больше нет, а руководство, подсказки или база знаний их ещё называют;
//   4) новые разделы руководства без слов поиска;
//   5) новые пункты базы знаний без проверочного вопроса (kb-eval.tsv);
//   6) бэкенд, справочно: новые адреса API, миграции, новости, правки понимания речи без новых фраз.
//
// Запуск из корня фронта: node tools/feature-check/check.mjs [--base origin/main] [--base-back origin/main]
//   [--backend ../dental] [--no-tests]. Сравнивает с веткой main: считаются и закоммиченные, и ещё не закоммиченные правки.
// Код возврата 1 — сторожи красные или есть устаревшие названия; списки «посмотреть глазами» код не меняют.
// В вывод идут только надписи интерфейса и пути файлов — данных пациентов здесь нет и быть не может.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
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

/** Добавленные и убранные строки файла к базе (новый файл — весь добавлен). */
function diffLines(repo, base, path) {
  const added = []
  const removed = []
  const diff = tryGit(repo, 'diff', '-U0', '--no-renames', base, '--', path) ?? ''
  for (const line of diff.split('\n')) {
    if (line.startsWith('+') && !line.startsWith('+++')) added.push(line.slice(1))
    else if (line.startsWith('-') && !line.startsWith('---')) removed.push(line.slice(1))
  }
  if (!diff && existsSync(join(repo, path))) added.push(...readFileSync(join(repo, path), 'utf8').split('\n'))
  return { added, removed }
}

const showAt = (repo, base, path) => tryGit(repo, 'show', `${base}:${path}`) ?? ''

/** Какие из строк встречаются в дереве: rev — в коммите, без rev — в рабочей копии (с новыми файлами). */
function present(repo, rev, labels, paths) {
  const found = new Set()
  if (!labels.length) return found
  const file = join(mkdtempSync(join(tmpdir(), 'feature-check-')), 'patterns.txt')
  writeFileSync(file, labels.join('\n'))
  const where = rev ? [rev, '--', ...paths] : ['--untracked', '--', ...paths]
  const out = tryGit(repo, 'grep', '-F', '-o', '-h', '--no-color', '-f', file, ...where) ?? ''
  for (const line of out.split('\n')) if (line) found.add(line)
  // Надпись внутри другой (-o печатает самую длинную) — доспрашиваем по одной
  for (const label of labels) {
    if (!found.has(label) && tryGit(repo, 'grep', '-F', '-q', '-e', label, ...where) !== null) found.add(label)
  }
  return found
}

// ---------- надписи

const CYRILLIC = /[А-Яа-яЁё]/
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

/** Надписи интерфейса в строке TSX/TS: строковые значения и текст между тегами. */
function labelsOf(line) {
  const s = code(line)
  if (!CYRILLIC.test(s) || /className="error"|role="alert"|throw new|Error\(/.test(s)) return []
  const found = []
  for (const m of s.matchAll(/(['"`])((?:(?!\1)[^\\\n])*)\1/g)) found.push(m[2])
  for (const m of s.matchAll(/>([^<>{}]*)</g)) found.push(m[1])
  if (!/[<>{}'"`=;()]/.test(s)) found.push(s)
  return found.map((t) => t.replace(/[:…]+$/, '').trim()).filter(isLabel)
}

const flat = (text) => text.toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
/** То же, но ёлочки и стрелки остаются: по ним видно, что слово стоит как название */
const flatNames = (text) => text.toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}«»→+]+/gu, ' ').replace(/« /g, '«').replace(/ »/g, '»').trim()
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const named = (text, title) => new RegExp(`(?:«|→ )${escape(flat(title))}(?:»| →)`).test(text)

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

// 2–3. Надписи экранов
const screens = [...front].filter(([path, status]) => status !== 'D' && /^src\/.*\.tsx?$/.test(path) && !NOT_SCREENS.some((re) => re.test(path)))
const gone = [...front].filter(([path]) => /^src\/.*\.tsx?$/.test(path) && !NOT_SCREENS.some((re) => re.test(path)))
const addedAt = new Map()
const removedLabels = new Set()
for (const [path] of gone) {
  const { added, removed } = diffLines(FRONT, BASE, path)
  if (screens.some(([p]) => p === path)) for (const line of added) for (const label of labelsOf(line)) if (!addedAt.has(label)) addedAt.set(label, path)
  for (const line of removed) for (const label of labelsOf(line)) removedLabels.add(label)
}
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

const wasBefore = present(FRONT, BASE, [...addedAt.keys()], ['src', ':(exclude)*.test.ts', ':(exclude)*.test.tsx'])
const fresh = [...addedAt].filter(([label]) => !wasBefore.has(label))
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

const stillInCode = present(FRONT, null, [...removedLabels], SCREEN_PATHS)
const inBackend = HAS_BACK ? present(BACK, null, [...removedLabels].filter((l) => !stillInCode.has(l)), ['src/main', ':(exclude)src/main/resources/support']) : new Set()
const tipsText = existsSync(join(FRONT, 'src/tips/catalog.ts')) ? readFileSync(join(FRONT, 'src/tips/catalog.ts'), 'utf8') : ''
const helpScreensText = existsSync(join(FRONT, 'src/search/helpScreens.ts')) ? readFileSync(join(FRONT, 'src/search/helpScreens.ts'), 'utf8') : ''
const knowers = [['руководство', flatNames(guideText)], ['подсказки «Совет дня»', flatNames(tipsText)], ['поиск (helpScreens)', flatNames(helpScreensText)],
  ['база знаний', flatNames(kbText)]]
const stale = []
const staleMaybe = []
for (const label of removedLabels) {
  if (label.length < 4 || stillInCode.has(label)) continue
  const where = knowers.filter(([, text]) => named(text, label)).map(([name]) => name)
  if (!where.length) continue
  if (inBackend.has(label)) {
    // Так же называет бэкенд (журнал действий, кнопка бота): либо переименовать и там, либо это его надпись — решает человек
    const files = (tryGit(BACK, 'grep', '-F', '-l', '-e', label, '--', 'src/main', ':(exclude)src/main/resources/support') ?? '').split('\n').filter(Boolean)
    staleMaybe.push(`«${label}» — на экранах её больше нет; называют: ${where.join(', ')}; в бэкенде: ${files.map((f) => f.split('/').pop()).slice(0, 3).join(', ')}`)
  } else {
    stale.push(`«${label}» — в коде её больше нет, а называют: ${where.join(', ')}`)
  }
}
say(`\n3. Надписей убрано или переименовано: ${[...removedLabels].filter((l) => !stillInCode.has(l)).length}.`)
list('УСТАРЕВШИЕ названия — поправьте там, где их ещё называют', 'устаревшие названия', stale, problems)
list('Возможно, устаревшие: с экранов ушли, но так же называет бэкенд — переименуйте и там или оставьте, если это надпись бота',
  'названия, которые остались в бэкенде', staleMaybe, toLook)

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
