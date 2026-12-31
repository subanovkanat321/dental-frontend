// node tools/lab-works/make.mjs <папка> [имена через запятую] [параметры] — снимки примеров работ (PNG 1600×1200); нужен запущенный vite dev
import fs from 'node:fs'
import { createRequire } from 'node:module'

const { chromium } = createRequire(import.meta.url)('playwright')
const [out = '.', only = '', query = ''] = process.argv.slice(2)
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 900, height: 760 } })
page.on('pageerror', (e) => console.log(e.message))
await page.goto(`${process.env.VITE_URL ?? 'http://localhost:5173'}/tools/lab-works/index.html?${query}`)
await page.waitForSelector('body[data-ready]', { timeout: 60_000 })
const names = only ? only.split(',') : await page.evaluate(() => window.shots)
for (const name of names) {
  const start = Date.now(), png = await page.evaluate((n) => window.shoot(n), name)
  fs.writeFileSync(`${out}/${name}.png`, Buffer.from(png.split(',')[1], 'base64'))
  console.log(name, `${((Date.now() - start) / 1000).toFixed(1)} с`)
}
await browser.close()
