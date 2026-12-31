// node tools/map-preview/make.mjs <папка> — снимки карт городов PNG (светлая и тёмная); нужен запущенный vite dev. Потом — в webp
import { createRequire } from 'node:module'

const { chromium } = createRequire(import.meta.url)('playwright')
const [dir = '.', width = '720', labels = ''] = process.argv.slice(2)
const browser = await chromium.launch()
for (const city of ['bishkek', 'osh']) for (const dark of ['', '-dark']) {
  const page = await browser.newPage({ viewport: { width: Number(width), height: Number(width) / 2 }, deviceScaleFactor: 1080 / Number(width) })
  page.on('pageerror', (e) => console.log(e.message))
  await page.goto(`${process.env.VITE_URL ?? 'http://localhost:5173'}/tools/map-preview/index.html?city=${city}&w=${width}${dark && '&dark'}${labels && '&labels'}`)
  await page.waitForSelector('body[data-ready]', { timeout: 60_000 })
  await page.locator('#m').screenshot({ path: `${dir}/${city}${dark}.png` })
  console.log(await page.title())
  await page.close()
}
await browser.close()
