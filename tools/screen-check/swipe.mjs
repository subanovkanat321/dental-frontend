// Окошко снизу закрывается пальцем вниз — с любого места. Проверка настоящим касанием (события браузера, а не страницы):
// поддельные touch-события в тестах проходят и там, где у человека не работает (поле под «ручкой», прокрутка внутри).
//
//   node tools/screen-check/swipe.mjs http://localhost:5173 '/#/schedule' 'Сегодня' [--state вход.json] [--from 10,40,80,160]
//   («Сегодня» — кнопка даты в расписании на телефоне: открывает календарь окошком снизу)
//
// Нажимает кнопку с этим названием, ждёт окно (role=dialog или alertdialog), ведёт палец вниз с каждой высоты и говорит, закрылось ли.
import { createRequire } from 'node:module'
import { parseArgs } from 'node:util'

const { chromium } = createRequire(import.meta.url)('playwright')
const { values: opt, positionals: [base, path, button] } = parseArgs({
  allowPositionals: true,
  options: { state: { type: 'string' }, from: { type: 'string', default: '10,40,80,160' }, width: { type: 'string', default: '390' } },
})
if (!button) throw new Error("node tools/screen-check/swipe.mjs <адрес> <страница> '<кнопка, которая открывает окошко>'")

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: Number(opt.width), height: 844 }, isMobile: true, hasTouch: true, storageState: opt.state })
const page = await context.newPage()
const touch = await context.newCDPSession(page)
const send = (type, x, y) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] })

let failed = 0
for (const from of opt.from.split(',').map(Number)) {
  await page.goto('about:blank')
  await page.goto(base + path)
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {})
  await page.getByRole('button', { name: button }).first().tap()
  // Подтверждение («Выплатить?», «Удалить?») — тоже окошко снизу, только роль у него alertdialog
  const sheet = page.locator('[role=dialog], [role=alertdialog]').last()
  await sheet.waitFor()
  await sleep(400)
  const box = await sheet.boundingBox()
  const [x, y] = [Math.round(box.x + box.width / 2), Math.round(box.y + from)]
  await send('touchStart', x, y)
  for (let i = 1; i <= 14; i++) {
    await sleep(16)
    await send('touchMove', x, Math.round(y + (260 * i) / 14))
  }
  await send('touchEnd')
  await sleep(500)
  const closed = await sheet.isHidden()
  failed += closed ? 0 : 1
  console.log(`${closed ? '✓ закрылось' : '✗ НЕ закрылось'}: палец с ${from} px от верха окошка`)
}
await browser.close()
process.exit(failed > 0 ? 1 : 0)
