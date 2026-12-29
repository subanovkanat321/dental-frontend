import { askTelegram, telegramHears } from './telegramBridge'

/** Мостик скрипта Telegram: что спросили и как ответить. */
function bridge() {
  const waiting = new Map<string, () => void>()
  const asked: string[] = []
  window.Telegram = { WebView: { onEvent: (event, cb) => { waiting.set(event, cb) }, postEvent: (event) => { asked.push(event) } } }
  return { asked, answer: (event: string) => waiting.get(event)?.() }
}

afterEach(() => { delete window.Telegram })

test('скрипта Telegram нет — спрашивать некого, судить не о чем', () => {
  askTelegram()
  expect(telegramHears()).toBe(true)
})

test('пока Telegram не ответил — считаем, что не слышит; ответил на любой вопрос — слышит', () => {
  const tg = bridge()
  askTelegram()
  expect(tg.asked).toEqual(['web_app_request_viewport', 'web_app_request_theme'])
  expect(telegramHears()).toBe(false)
  tg.answer('theme_changed')
  expect(telegramHears()).toBe(true)
})

test('мостик сломан — страница не падает, а обходится без него', () => {
  window.Telegram = { WebView: { onEvent() {}, postEvent() { throw new Error('нет мостика') } } }
  askTelegram()
  expect(telegramHears()).toBe(false)
})
