// Общая часть стилей CRM для экранов пациента: src/crm-shared.css.
//
// crm.css и ui-v2*.css (~330 КБ) — стили CRM. Пациент (Mini App, «Мой кабинет» /me, «Мои записи» /my)
// и главная tish.kg из них берут немного: кнопки, поля, подсказки, «Загрузка…». Поэтому CRM-стили
// грузятся отдельным куском вместе с CRM (src/crmStyles.ts, App.tsx), а в общий index.html идёт
// только src/crm-shared.css — правила crm.css и ui-v2*.css, все классы которых встречаются в коде
// экранов пациента, главной и ранних экранов (App.tsx без ленивых разделов, «Загрузка…», «Скачать»).
//
// Файл генерируется, руками не правим: правило меняем в crm.css / ui-v2*.css и запускаем
//   npm run css:shared
// crmShared.test.ts сверяет, что файл свежий (поменяли правило или класс в коде пациента — тест скажет).
//
// Почему копия, а не перенос правил: в CRM сначала идёт crm-shared.css, потом crm.css и ui-v2*.css
// целиком и в прежнем порядке — каскад CRM тот же, что был. Пациенту — те же правила в том же порядке.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import postcss from 'postcss'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const OUTPUT = 'src/crm-shared.css'
/** Источники — в порядке подключения (crmStyles.ts) */
export const SOURCES = ['src/crm.css', 'src/ui-v2.css', 'src/ui-v2-schedule.css', 'src/ui-v2-lists.css', 'src/ui-v2-forms.css']
/** Экраны пациента и главная — вместе со всем, что они подгружают (и лениво тоже) */
const PATIENT_ENTRIES = ['src/patient/PatientApp.tsx', 'src/patient/PatientLogin.tsx', 'src/patient/cabinet/CabinetEntry.tsx', 'src/site/Home.tsx']
/** Общий кусок index.html: main.tsx и App.tsx без ленивых разделов (они грузят CRM-стили сами) */
const EAGER_ENTRY = 'src/main.tsx'
const LAZY_ROOT = 'src/App.tsx'

/** import … from './x', export … from './x', import './x', import('./x') — только относительные */
function importsOf(file) {
  const text = readFileSync(join(ROOT, file), 'utf8')
  const found = { static: [], dynamic: [] }
  for (const m of text.matchAll(/^\s*(import|export)\s+(type\s+)?(?:[^'"`;]*?\sfrom\s+)?['"](\.[^'"]+)['"]/gm)) {
    if (!m[2]) found.static.push(m[3])
  }
  for (const m of text.matchAll(/import\(\s*['"](\.[^'"]+)['"]\s*\)/g)) found.dynamic.push(m[1])
  const resolveOne = (spec) => {
    const base = join(dirname(file), spec)
    for (const c of [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')]) {
      if (/\.(tsx?|mjs|js)$/.test(c) && existsSync(join(ROOT, c))) return c
    }
    return null
  }
  return { static: found.static.map(resolveOne).filter(Boolean), dynamic: found.dynamic.map(resolveOne).filter(Boolean) }
}

/** Файлы кода экранов пациента, главной и общего куска */
export function patientFiles() {
  const seen = new Set()
  const stack = [...PATIENT_ENTRIES, EAGER_ENTRY]
  while (stack.length) {
    const file = stack.pop()
    if (seen.has(file)) continue
    seen.add(file)
    const { static: s, dynamic: d } = importsOf(file)
    stack.push(...s)
    // Ленивые разделы App.tsx (CRM, вход сотрудника…) — не наши: они грузят crmStyles.ts
    if (file !== LAZY_ROOT) stack.push(...d)
  }
  return [...seen].sort()
}

/** Все слова-классы из строк кода: 'btn primary', `card ${x}`; 'tone-' + x → префикс tone- */
export function classNames(files) {
  const exact = new Set()
  const prefixes = new Set()
  for (const file of files.concat('index.html')) {
    const text = readFileSync(join(ROOT, file), 'utf8')
    for (const m of text.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)) {
      for (const part of (m[1] ?? m[2] ?? m[3]).split(/\$\{[^}]*\}/)) {
        for (const token of part.split(/\s+/)) {
          if (!/^-?[_a-zA-Z][\w-]*$/.test(token)) continue
          exact.add(token)
          if (token.endsWith('-')) prefixes.add(token)
        }
      }
    }
  }
  return (name) => exact.has(name) || [...prefixes].some((p) => name.startsWith(p))
}

/** Классы селектора без :not()/:is()/:where()/:has() — внутри них класс не обязателен */
function requiredClasses(selector) {
  let plain = ''
  for (let i = 0; i < selector.length;) {
    const m = /^:(not|is|where|has|nth-child|nth-last-child)\(/.exec(selector.slice(i))
    if (!m) { plain += selector[i++]; continue }
    let depth = 0
    let j = i + m[0].length - 1
    for (; j < selector.length; j++) {
      if (selector[j] === '(') depth++
      else if (selector[j] === ')' && --depth === 0) break
    }
    i = j + 1
  }
  return [...plain.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1])
}

/** Правила файла, нужные пациенту, — с обёртками @media/@container, в прежнем порядке */
function pick(file, known) {
  const source = postcss.parse(readFileSync(join(ROOT, file), 'utf8'), { from: file })
  const out = postcss.root()
  const walk = (from, to) => {
    from.each((node) => {
      if (node.type === 'rule') {
        if (node.selectors.some((s) => requiredClasses(s).every(known))) to.append(node.clone({ raws: { before: '\n', between: ' ', semicolon: true, after: ' ' } }))
      } else if (node.type === 'atrule' && /keyframes$/.test(node.name)) {
        to.append(node.clone({ raws: { before: '\n' } }))
      } else if (node.type === 'atrule' && node.nodes) {
        const box = node.clone({ nodes: [], raws: { before: '\n', between: ' ', after: '\n' } })
        walk(node, box)
        if (box.nodes.length) to.append(box)
      } else if (node.type === 'decl' || node.type === 'atrule') {
        to.append(node.clone())
      }
    })
  }
  walk(source, out)
  // Анимации — только те, что нужны выбранным правилам
  out.walkAtRules(/keyframes$/, (kf) => {
    const used = new RegExp(`(^|[\\s,])${kf.params}([\\s,;]|$)`)
    let need = false
    out.walkDecls(/^animation/, (d) => { if (used.test(d.value)) need = true })
    if (!need) kf.remove()
  })
  return out
}

export function buildShared() {
  const known = classNames(patientFiles())
  const parts = SOURCES.map((file) => {
    const css = pick(file, known).toString().trim()
    return css ? `/* ── из ${relative('src', file)} ── */\n${css}\n` : ''
  })
  return `/*
 * Сгенерировано scripts/crm-shared.mjs (npm run css:shared) — не править руками.
 * Правила crm.css и ui-v2*.css, нужные экранам пациента и главной: они грузят только этот файл,
 * CRM — ещё и crm.css с ui-v2*.css целиком (src/crmStyles.ts).
 */
${parts.join('\n')}`
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  writeFileSync(join(ROOT, OUTPUT), buildShared())
  console.log(`${OUTPUT} обновлён`)
}
