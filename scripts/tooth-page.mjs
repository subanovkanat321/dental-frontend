// Общее для скриптов картинок зубов (tooth-sprites.mjs, tooth-row.mjs): открыть служебную страницу tools/tooth-sprites в
// Chromium, дождаться, пока она нарисует зубы three.js, забрать результат; сжать PNG в WebP.
import { execFileSync, spawn } from 'node:child_process'
import path from 'node:path'

export const ROOT = path.resolve(import.meta.dirname, '..')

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

/** Что нарисовала страница: window[name] (ошибка — window[name + 'Error']). */
export async function drawn(file, name) {
  const pw = await loadPlaywright()
  const chromium = pw.chromium ?? pw.default.chromium
  const vite = await startVite()
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  try {
    const page = await browser.newPage()
    page.on('pageerror', (e) => console.error('  страница:', e.message))
    page.on('console', (m) => { if (m.type() === 'error') console.error('  консоль:', m.text()) })
    await page.goto(`${vite.url}/tools/tooth-sprites/${file}`)
    await page.waitForFunction((k) => window[k] || window[`${k}Error`], name, { timeout: 600_000 })
    const r = await page.evaluate((k) => window[k] ?? { error: window[`${k}Error`] }, name)
    if (r.error) throw new Error(r.error)
    return r
  } finally {
    await browser.close()
    vite.stop()
  }
}

// Уменьшить (lanczos), почти прозрачное — в ноль (иначе вокруг зуба виден прямоугольник), WebP с прозрачностью
export const webp = (src, dest, width, quality = 84) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', src, '-vf',
  // Цвет умножаем на прозрачность: иначе чёрные прозрачные точки подмешиваются к краю и зуб выходит с тёмной каймой
  `format=gbrap,premultiply=inplace=1,scale=${width}:-2:flags=lanczos,unpremultiply=inplace=1,format=rgba,lut=a='if(lt(val,8),0,val)'`, '-c:v', 'libwebp', '-quality', String(quality),
  '-compression_level', '6', '-pix_fmt', 'yuva420p', dest], { stdio: ['ignore', 'inherit', 'inherit'] })
