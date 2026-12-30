// node tools/lab-model/make.mjs [файл.png] [параметры камеры] — снимок модели с прозрачным фоном; нужен запущенный vite dev
import fs from 'node:fs'
import { createRequire } from 'node:module'

const { chromium } = createRequire(import.meta.url)('playwright')
const [out = 'lab-model.png', query = ''] = process.argv.slice(2)
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 900, height: 760 } })
page.on('pageerror', (e) => console.log(e.message))
await page.goto(`${process.env.VITE_URL ?? 'http://localhost:5173'}/tools/lab-model/index.html?${query}`)
await page.waitForSelector('body[data-ready]', { timeout: 60_000 })
const png = await page.evaluate(() => document.querySelector('#c').toDataURL('image/png'))
fs.writeFileSync(out, Buffer.from(png.split(',')[1], 'base64'))
console.log(await page.title())
await browser.close()
