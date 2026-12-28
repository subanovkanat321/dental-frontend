// Картинки зубов: карта зубов, приём, план лечения, «Дуга» — и формула в PDF сервера (dental/scripts/pdf-teeth-sprites.py берёт отсюда).
//   node scripts/tooth-sprites.mjs   — src/assets/teeth: u1…u8, l1…l8.webp (зуб сбоку с корнями), top.webp (жевательная
//                                      поверхность) и src/medical/toothSprites.gen.ts (где на картинке что)
//   TOOTH_SPRITES_URL=http://localhost:5173 … — взять уже запущенный vite dev (иначе скрипт поднимает свой на :5198)
// Как работает: vite отдаёт служебную страницу tools/tooth-sprites/index.html, three.js рисует на ней зубы с прозрачным фоном
// втрое крупнее нужного, ffmpeg уменьшает со сглаживанием и жмёт в WebP. По файлу на зуб, а не полосой: лист плана картинкой
// (print/sheetImage.ts) встраивает картинку в каждый зуб целиком.
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const OUT = path.join(ROOT, 'src/assets/teeth')
const GEN = path.join(ROOT, 'src/medical/toothSprites.gen.ts')
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'tooth-sprites-'))

async function loadPlaywright() {
  const tries = [process.env.PLAYWRIGHT_MODULE, 'playwright', path.resolve(ROOT, '../dental/e2e/node_modules/playwright/index.mjs')].filter(Boolean)
  for (const t of tries) {
    try { return await import(t) } catch { /* следующий */ }
  }
  throw new Error('Нет Playwright: npm i -D playwright или PLAYWRIGHT_MODULE=…/playwright/index.mjs')
}

async function startVite() {
  if (process.env.TOOTH_SPRITES_URL) return { url: process.env.TOOTH_SPRITES_URL, stop: () => undefined }
  const port = 5198
  const proc = spawn('npx', ['vite', '--port', String(port), '--strictPort'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'], detached: true })
  await new Promise((resolve, reject) => {
    proc.stdout.on('data', (d) => { if (String(d).includes('Local')) resolve() })
    proc.on('exit', (code) => reject(new Error(`vite завершился: ${code}`)))
  })
  return { url: `http://localhost:${port}`, stop: () => { try { process.kill(-proc.pid) } catch { /* уже нет */ } } }
}

async function draw() {
  const pw = await loadPlaywright()
  const chromium = pw.chromium ?? pw.default.chromium
  const vite = await startVite()
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  try {
    const page = await browser.newPage()
    page.on('pageerror', (e) => console.error('  страница:', e.message))
    page.on('console', (m) => { if (m.type() === 'error') console.error('  консоль:', m.text()) })
    await page.goto(`${vite.url}/tools/tooth-sprites/index.html`)
    await page.waitForFunction(() => window.sprites || window.spritesError, null, { timeout: 600_000 })
    const r = await page.evaluate(() => window.sprites ?? { error: window.spritesError })
    if (r.error) throw new Error(r.error)
    return r
  } finally {
    await browser.close()
    vite.stop()
  }
}

const ffmpeg = (args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: ['ignore', 'inherit', 'inherit'] })

/** Картинку (или полосу картинок) уменьшить и сжать в WebP; почти прозрачное — в ноль, иначе вокруг зуба виден прямоугольник. */
function save(name, pngs, width) {
  const files = pngs.map((png, i) => {
    const file = path.join(TMP, `${name}-${i}.png`)
    fs.writeFileSync(file, Buffer.from(png.split(',')[1], 'base64'))
    return file
  })
  const dest = path.join(OUT, `${name}.webp`)
  // Цвет умножаем на прозрачность: иначе чёрные прозрачные точки подмешиваются к краю и зуб выходит с тёмной каймой
  const small = `format=gbrap,premultiply=inplace=1,scale=${width}:-2:flags=lanczos,unpremultiply=inplace=1,format=rgba,lut=a='if(lt(val,8),0,val)'`
  const row = files.length > 1 ? ['-filter_complex', `hstack=inputs=${files.length},${small}`] : ['-vf', small]
  ffmpeg([...files.flatMap((f) => ['-i', f]), ...row, '-c:v', 'libwebp', '-quality', '86', '-compression_level', '6', '-pix_fmt', 'yuva420p', dest])
  return fs.statSync(dest).size
}

const code = (value) => JSON.stringify(value).replace(/"(\w+)":/g, '$1: ').replace(/"/g, "'").replace(/,(?=\w+: )/g, ', ')

fs.mkdirSync(OUT, { recursive: true })
try {
  const { side, top } = await draw()
  const size = side.teeth.reduce((sum, t) => sum + save(t.name, [t.png], side.cell.w), 0)
  console.log(`  сбоку: ${side.teeth.length} зубов, ${Math.round(size / 1024)} КБ`)
  console.log(`  top.webp: ${Math.round(save('top', top.teeth.map((t) => t.png), top.cell * top.teeth.length) / 1024)} КБ`)
  fs.writeFileSync(GEN, `// Создано scripts/tooth-sprites.mjs — не править руками: node scripts/tooth-sprites.mjs
import type { RootRole } from './canals'

/**
 * Зуб сбоку (src/assets/teeth/u1…u8 — верхние, 1-я четверть; l1…l8 — нижние, 3-я; номер — место от середины), единицы рисунка —
 * 40 × 72: шейка и край коронки, её полуширина (середина — x = 20), край эмали дугой (от шейки к коронке: посередине зуба и на
 * сколько выше у соседей), каналы по корням (какой корень — roots) и контур зуба.
 */
export type ToothForm = {
  neck: number; tip: number; hw: number; edge: readonly [number, number]
  roots: readonly RootRole[]; canals: readonly (readonly (readonly [number, number])[])[]; outline: string
}

export const TOOTH_FORMS: Record<${side.teeth.map((t) => `'${t.name}'`).join(' | ')}, ToothForm> = {
${side.teeth.map((t) => `  ${t.name}: ${code(t.tooth)},`).join('\n')}
}

/** Зубы сверху (top.webp): клетки полосы по порядку, размер клетки, px, и где в ней сам зуб — x, y, ширина, глубина. */
export const TOP_CELL = ${top.cell}
export const TOP_BOX = {
${top.teeth.map((t) => `  ${t.name}: [${t.box.join(', ')}],`).join('\n')}
} as const
`)
} finally {
  fs.rmSync(TMP, { recursive: true, force: true })
}
