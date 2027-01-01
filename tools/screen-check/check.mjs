// Доводка экрана: что видно глазам пользователя, но не видно тестам. Открывает страницы настоящим браузером и печатает:
// шире ли страница экрана, поля мельче 16px (iPhone увеличивает страницу при нажатии), мелкие зоны нажатия (с учётом
// невидимого припуска ::after), обрезанный текст, ошибки консоли; по желанию — снимки.
//
//   node tools/screen-check/check.mjs http://localhost:5173 --width 390,768,1366 '/#/schedule' '/#/patients'
//
// --width 320,390    ширины через запятую (по умолчанию 390); до 760 — телефон с касанием
// --state вход.json  состояние входа Playwright; --save вход.json — открыть окно, войти руками и сохранить (не коммитить)
// --ky, --dark       кыргызский, тёмная тема;  --shots папка — снимок каждого экрана целиком
//
// Только вымышленные данные: снимки и вывод с настоящими пациентами никуда не копировать.
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { parseArgs } from 'node:util'

const { chromium } = createRequire(import.meta.url)('playwright')
const { values: opt, positionals: [base, ...paths] } = parseArgs({
  allowPositionals: true,
  options: {
    width: { type: 'string', default: '390' }, state: { type: 'string' }, save: { type: 'string' }, shots: { type: 'string' },
    ky: { type: 'boolean', default: false }, dark: { type: 'boolean', default: false },
  },
})
if (!base) throw new Error('Адрес стенда и страницы: node tools/screen-check/check.mjs http://localhost:5173 /#/schedule')

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

if (opt.save) {
  const browser = await chromium.launch({ headless: false })
  const context = await browser.newContext()
  await (await context.newPage()).goto(base + (paths[0] ?? '/'))
  console.log('Войдите в открывшемся окне и нажмите Enter здесь')
  await new Promise((done) => process.stdin.once('data', done))
  await context.storageState({ path: opt.save })
  await browser.close()
  process.exit(0)
}

/** Выполняется в странице: всё, на чём спотыкается палец и глаз. */
function look(phone) {
  const seen = (e) => {
    const r = e.getBoundingClientRect()
    const c = getComputedStyle(e)
    return r.width > 0 && r.height > 0 && c.visibility !== 'hidden' && c.opacity !== '0' && !e.closest('.sr-only')
  }
  const name = (e) => {
    const text = (e.getAttribute('aria-label') || e.textContent || e.placeholder || '').trim().replace(/\s+/g, ' ').slice(0, 30)
    return `${text} <${(e.className?.toString() || e.tagName).split(' ').slice(0, 2).join('.')}>`
  }
  /** Куда на самом деле можно попасть пальцем: от середины в стороны, пока под точкой та же кнопка. */
  const zone = (e) => {
    e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
    const r = e.getBoundingClientRect()
    const [x, y] = [r.x + r.width / 2, r.y + r.height / 2]
    const hit = (dx, dy) => {
      const at = document.elementFromPoint(x + dx, y + dy)
      return at != null && (at === e || e.contains(at))
    }
    const reach = (dx, dy) => {
      let n = 0
      while (n < 30 && hit(dx * (n + 1), dy * (n + 1))) n++
      return n
    }
    return [reach(-1, 0) + reach(1, 0), reach(0, -1) + reach(0, 1)]
  }
  const out = { wide: '', small: [], tiny: [], cut: [] }
  const page = document.scrollingElement
  if (page.scrollWidth > page.clientWidth) out.wide = `${page.scrollWidth} > ${page.clientWidth}`
  if (phone) {
    const fields = 'input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=hidden]):not([type=range]):not(.ui-select-proxy), textarea, select'
    for (const e of document.querySelectorAll(fields)) if (seen(e) && parseFloat(getComputedStyle(e).fontSize) < 16) out.small.push(name(e))
    for (const e of document.querySelectorAll('button, a[href], summary, [role=button], [role=tab], [role=switch]')) {
      const r = e.getBoundingClientRect()
      if (!seen(e) || getComputedStyle(e).display === 'inline' || (r.height >= 40 && r.width >= 40)) continue
      const [w, h] = zone(e)
      if (w < 36 || h < 36) out.tiny.push(`${name(e)} ${w}×${h}`)
    }
    window.scrollTo(0, 0)
  }
  for (const e of document.querySelectorAll('main *, [role=dialog] *')) {
    if (getComputedStyle(e).textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1 && seen(e) && !e.title && !e.closest('[title]')) out.cut.push(name(e))
  }
  return out
}

const list = (title, items) => items.length > 0 && console.log(`   ${title} (${items.length}): ${[...new Set(items)].slice(0, 12).join('; ')}`)
if (opt.shots) mkdirSync(opt.shots, { recursive: true })
const browser = await chromium.launch()
let found = 0
for (const width of opt.width.split(',').map(Number)) {
  const phone = width <= 760
  const context = await browser.newContext({
    viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, deviceScaleFactor: 1,
    colorScheme: opt.dark ? 'dark' : 'light', storageState: opt.state,
  })
  await context.addInitScript(({ ky, dark }) => {
    // На пустой странице (about:blank) хранилища нет: без try её отказ попадал в «ошибки» каждого экрана с --ky и --dark
    try {
      if (ky) localStorage.setItem('clinic.lang', 'ky')
      if (dark) localStorage.setItem('dental.theme', 'dark')
    } catch { /* пустая страница перед переходом */ }
  }, { ky: opt.ky, dark: opt.dark })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)))
  for (const path of paths) {
    errors.length = 0
    await page.goto('about:blank')
    await page.goto(base + path)
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {})
    await sleep(500)
    const r = await page.evaluate(look, phone)
    const size = await page.evaluate(() => document.scrollingElement.scrollHeight)
    const bad = r.wide || r.small.length + r.tiny.length + r.cut.length + errors.length > 0
    found += bad ? 1 : 0
    console.log(`${bad ? '✗' : '✓'} ${width}  ${path}  высота ${size}${r.wide ? `  ШИРЕ ЭКРАНА: ${r.wide}` : ''}`)
    list('поля мельче 16px', r.small)
    list('мелкие зоны нажатия', r.tiny)
    list('обрезанный текст без подсказки', r.cut)
    list('ошибки', errors)
    if (opt.shots) await page.screenshot({ path: `${opt.shots}/${path.replace(/[^\p{L}\d]+/gu, '-').replace(/^-|-$/g, '') || 'home'}-${width}.png`, fullPage: true })
  }
  await context.close()
}
await browser.close()
console.log(found === 0 ? 'Замечаний нет' : `Экранов с замечаниями: ${found}`)
