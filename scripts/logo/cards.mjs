// Картинки со словами: превью ссылки tish.kg (public/assets/og-tish-2.jpg) и картинки для Telegram-бота и соцсетей
// (docs/brand бэкенда, лежит рядом). Зуб — из tooth.webp, шрифт — Nunito из node_modules.
//   node scripts/logo/cards.mjs
// Поменялась картинка превью — новый номер в имени: мессенджеры помнят превью по адресу.
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const { chromium } = createRequire(import.meta.url)('playwright')
const HERE = import.meta.dirname
const ROOT = path.resolve(HERE, '../..')
const BRAND = path.resolve(ROOT, '../dental/docs/brand')
const b64 = (file) => fs.readFileSync(file).toString('base64')
const face = (weight) => ['cyrillic', 'latin'].map((set) => `@font-face { font-family: Nunito; font-weight: ${weight}; src: url(data:font/woff2;base64,${
  b64(path.join(ROOT, 'node_modules/@fontsource/nunito/files', `nunito-${set}-${weight}-normal.woff2`))}) format('woff2'); }`).join('\n')
const tooth = `data:image/webp;base64,${b64(path.join(HERE, 'tooth.webp'))}`

// u — одна сотая высоты: одна разметка на все размеры
const card = ({ w, h, u, word, line, small }) => `<!doctype html><html><head><meta charset="utf-8"><style>
${face(900)}${face(700)}${face(800)}
* { margin: 0; box-sizing: border-box; }
body { position: relative; width: ${w}px; height: ${h}px; overflow: hidden; font-family: Nunito, sans-serif; color: #fff;
  background: radial-gradient(${60 * u}px ${70 * u}px at 24% 30%, rgba(255,255,255,.30), transparent 70%), linear-gradient(135deg, #18B2A4, #08607A); }
body::after { content: ''; position: absolute; right: ${-30 * u}px; top: ${-45 * u}px; width: ${105 * u}px; height: ${105 * u}px; border-radius: 50%; background: rgba(255,255,255,.06); }
img { position: absolute; left: ${w * .24}px; top: 50%; height: ${74 * u}px; translate: -50% -50%; filter: drop-shadow(0 ${3 * u}px ${4 * u}px rgba(3,46,58,.45)); }
div { position: absolute; z-index: 1; left: ${w * .435}px; right: ${4 * u}px; top: 0; height: 100%; display: flex; flex-direction: column; justify-content: center; }
b { font-weight: 900; font-size: ${25 * u}px; line-height: 1; letter-spacing: -.02em; }
p { margin-top: ${4 * u}px; font-weight: 800; font-size: ${8.6 * u}px; line-height: 1.18; }
small { margin-top: ${3.6 * u}px; font-weight: 700; font-size: ${5.1 * u}px; opacity: .9; }
</style></head><body><img src="${tooth}" alt=""><div><b>${word}</b><p>${line}</p><small>${small}</small></div></body></html>`

const cards = [
  { out: path.join(ROOT, 'public/assets/og-tish-2.jpg'), w: 1200, h: 630, word: 'Tish', line: 'Запись к стоматологу<br>онлайн', small: 'Напомним о приёме · tish.kg' },
  { out: path.join(BRAND, 'bot-description-640x360.png'), w: 640, h: 360, word: 'Tish', line: 'Запись к стоматологу<br>прямо в Telegram', small: 'Напоминания · перенос · отмена' },
]
const browser = await chromium.launch()
for (const c of cards) {
  if (!fs.existsSync(path.dirname(c.out))) { console.log(`нет ${path.dirname(c.out)} — пропускаю`); continue }
  const page = await browser.newPage({ viewport: { width: c.w, height: c.h }, deviceScaleFactor: 1 })
  await page.setContent(card({ ...c, u: c.h / 100 }), { waitUntil: 'load' })
  await page.evaluate(() => document.fonts.ready)
  const over = await page.evaluate(() => document.querySelector('div').scrollWidth > document.querySelector('div').clientWidth)
  if (over) throw new Error(`${c.out}: текст не помещается`)
  // Превью — JPEG: WhatsApp не показывает картинку тяжелее 600 КБ
  await page.screenshot(c.out.endsWith('.jpg') ? { path: c.out, type: 'jpeg', quality: 88 } : { path: c.out })
  await page.close()
  console.log(`${path.relative(ROOT, c.out)}: ${c.w}×${c.h}, ${Math.round(fs.statSync(c.out).size / 1024)} КБ`)
}
await browser.close()
