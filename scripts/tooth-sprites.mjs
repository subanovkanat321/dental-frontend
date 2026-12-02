// Спрайты зубов зубной формулы (src/medical/RealTooth) — из настоящих форм зубов 3D-атласа (BodyParts3D, CC BY-SA 2.1 JP).
//   node scripts/tooth-sprites.mjs   — src/assets/teeth/side.webp (вид сбоку с корнями), top.webp (жевательная
//                                      поверхность) и src/medical/toothSprites.gen.ts (где на картинке шейка и коронка)
//   TOOTH_SPRITES_URL=http://localhost:5173 … — взять уже запущенный vite dev (иначе скрипт поднимает свой на :5198)
// Как работает: vite dev отдаёт служебную страницу tools/tooth-sprites/index.html, она грузит девять форм
// (src/atlas/models/teeth.glb — делает scripts/tooth-meshes.mjs) и рисует их three.js с прозрачным фоном втрое крупнее нужного (сглаживание при уменьшении); ffmpeg уменьшает и жмёт в WebP.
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

// Уменьшить втрое (lanczos), почти прозрачное — в ноль (иначе вокруг зуба виден прямоугольник), WebP с прозрачностью
const webp = (src, dest, width) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', src, '-vf',
  `scale=${width}:-2:flags=lanczos,format=rgba,lut=a='if(lt(val,8),0,val)'`, '-c:v', 'libwebp', '-quality', '84',
  '-compression_level', '6', '-pix_fmt', 'yuva420p', dest], { stdio: ['ignore', 'inherit', 'inherit'] })

fs.mkdirSync(OUT, { recursive: true })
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
  const n = r.order.length
  for (const [name, png, width] of [['side', r.side, (r.sideCell.w / 3) * n], ['top', r.top, (r.topCell / 3) * n]]) {
    const src = path.join(TMP, `${name}.png`)
    fs.writeFileSync(src, Buffer.from(png.split(',')[1], 'base64'))
    webp(src, path.join(OUT, `${name}.webp`), width)
    console.log(`  ${name}.webp: ${Math.round(fs.statSync(path.join(OUT, `${name}.webp`)).size / 1024)} КБ`)
  }
  fs.writeFileSync(GEN, `// Создано scripts/tooth-sprites.mjs — не править руками: node scripts/tooth-sprites.mjs
/**
 * Спрайты зубов (src/assets/teeth): порядок форм в полосе, размер клетки (px) и где на картинке вида сбоку
 * (в единицах рисунка 40 × 72) шейка, кончик коронки и середина коронки с полушириной — к ним привязаны
 * пометки состояния (кариес, пломба, коронка, поверхности).
 */
export const SPRITE_ORDER = ${JSON.stringify(r.order)} as const

export type SpriteShape = (typeof SPRITE_ORDER)[number]

export const SIDE_CELL = ${JSON.stringify({ w: r.sideCell.w / 3, h: r.sideCell.h / 3 })} as const
export const TOP_CELL = ${r.topCell / 3}

export const SPRITE_META: Record<SpriteShape, { neck: number; tip: number; cx: number; hw: number }> = ${JSON.stringify(r.meta, null, 2).replace(/"(\w+)":/g, '$1:')}

/**
 * Каналы по корням картинки (единицы рисунка 40 × 72): от камеры пульпы к верхушке каждого видимого корня —
 * по ним рисуются «Пульпа удалена» и «Каналы запломбированы» (V296).
 */
export const SPRITE_CANALS: Record<SpriteShape, readonly (readonly [number, number])[][]> = ${JSON.stringify(r.canals).replace(/"(\w+)":/g, '\n  $1: ')}
`)
} finally {
  await browser.close()
  vite.stop()
  fs.rmSync(TMP, { recursive: true, force: true })
}
