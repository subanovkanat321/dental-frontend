import { act, fireEvent, render, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import { Call } from '../site/Call'
import { deafTelegram } from '../test/patient'
import { server } from '../test/server'
import { OutLinkHint } from './OutLinkHint'
import { nav, outKind, startOutLinks } from './outLinks'
import { openLink } from './telegram'
import { whatsappUrl } from './texts'
import { setWaApp } from './whatsappApp'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'
const PHONE = 'tel:+996700000029'
const WA = 'https://wa.me/996700000029?text=%D0%97%D0%B4%D1%80%D0%B0%D0%B2%D1%81%D1%82%D0%B2%D1%83%D0%B9%D1%82%D0%B5%20%2B'
const TG = 'https://t.me/tish_test_clinic'

let stop: () => void
let followed: string[]
/** Последним, после правила страницы: перешёл бы браузер по ссылке сам? Сам переход отменяем — у jsdom его нет. */
const browser = (e: MouseEvent) => {
  const href = (e.target as Element).closest('a')?.getAttribute('href')
  if (href && !e.defaultPrevented) followed.push(href)
  e.preventDefault()
}

const device = (ua: string, coarse = true) => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua)
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: coarse && query.includes('coarse'), media: query, addEventListener() {}, removeEventListener() {} }))
}

/** Окно бота: openLink настоящего скрипта Telegram принимает только http(s), остальное — исключение. */
function miniApp() {
  const opened: string[] = []
  window.Telegram = { WebApp: { initData: 'query_id=1&hash=abc', ready() {}, expand() {},
    openLink(url) {
      if (!/^https?:/.test(url)) throw new Error('WebAppTgUrlInvalid')
      opened.push(url)
    },
    openTelegramLink: (url) => { opened.push(`telegram ${url}`) } } }
  return opened
}

const press = (href: string) => {
  const { unmount } = render(<a href={href} target="_blank" rel="noreferrer">Связаться</a>)
  fireEvent.click(screen.getByRole('link', { name: 'Связаться' }))
  unmount()
}

beforeEach(() => {
  followed = []
  stop = startOutLinks()
  window.addEventListener('click', browser)
})

afterEach(() => {
  stop()
  window.removeEventListener('click', browser)
  delete window.Telegram
  delete window.TelegramWebviewProxy
  document.documentElement.lang = 'ru'
  setWaApp('any')
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

test('окно бота: звонок, SMS, почта и календарь — через свою страницу в браузере, WhatsApp — как есть, чат Telegram — внутри Telegram', () => {
  device(IPHONE)
  const opened = miniApp()
  for (const href of [PHONE, 'sms:+996700000029?&body=%D0%A2%D0%B5%D1%81%D1%82', 'mailto:help@example.com', 'webcal://tish.test/web/calendar/abc.ics', WA, TG]) press(href)
  const page = `${window.location.origin}/call.html`
  expect(opened).toEqual([
    `${page}#996700000029`,
    `${page}#${new URLSearchParams({ sms: '996700000029', body: 'Тест' })}`,
    `${page}#${new URLSearchParams({ mail: 'help@example.com' })}`,
    `${page}#${new URLSearchParams({ cal: '/web/calendar/abc.ics' })}`,
    WA,
    `telegram ${TG}`,
  ])
  expect(followed).toEqual([])
})

test('окно бота на Android с выбранным WhatsApp Business: openLink не берёт intent — открываем через свою страницу', () => {
  device(ANDROID)
  setWaApp('business')
  const opened = miniApp()
  press(WA)
  openLink(whatsappUrl('996700000029', 'Здравствуйте'))
  const page = (text: string) => `${window.location.origin}/call.html#${new URLSearchParams({ wa: '996700000029', text, app: 'business' })}`
  expect(opened).toEqual([page('Здравствуйте +'), page('Здравствуйте')])
})

/** Окно бота есть, а Telegram страницу не слышит (lib/telegramBridge): любая его команда в тесте — ошибка. */
function deafMiniApp() {
  const lost = vi.fn()
  const opened = vi.spyOn(window, 'open').mockReturnValue(null)
  const answer = deafTelegram({ openLink: lost, openTelegramLink: lost })
  return { opened: () => opened.mock.calls.map(([url]) => String(url)), lost, answer }
}

test('Telegram не слышит страницу, iPhone: сайт, WhatsApp, чат и звонок — новой вкладкой, а не командой, которая пропадёт', () => {
  device(IPHONE)
  const app = deafMiniApp()
  openLink('https://tish.test/c/abc')
  for (const href of [PHONE, 'mailto:help@example.com', WA, TG, 'sms:+996700000029?&body=%D0%A2%D0%B5%D1%81%D1%82']) press(href)
  expect(app.opened()).toEqual(['https://tish.test/c/abc', PHONE, 'mailto:help@example.com', WA, TG,
    `${window.location.origin}/call.html#${new URLSearchParams({ sms: '996700000029', body: 'Тест' })}`])
  expect(app.lost).not.toHaveBeenCalled()
  expect(followed).toEqual([])
  // Ответил — дальше снова его командами
  app.answer()
  openLink('https://tish.test/c/abc')
  expect(app.lost).toHaveBeenCalledWith('https://tish.test/c/abc')
})

test('Telegram не слышит страницу, Android: звонилка — простым переходом, выбранный WhatsApp Business — через свою страницу', () => {
  device(ANDROID)
  setWaApp('business')
  const app = deafMiniApp()
  const go = vi.spyOn(nav, 'go').mockImplementation(() => {})
  press(PHONE)
  expect(go).toHaveBeenLastCalledWith(PHONE)
  press(WA)
  expect(app.opened()).toEqual([`${window.location.origin}/call.html#${new URLSearchParams({ wa: '996700000029', text: 'Здравствуйте +', app: 'business' })}`])
  expect(app.lost).not.toHaveBeenCalled()
  app.answer()
})

test('встроенный браузер Telegram на iPhone: подписи нет — WhatsApp и звонок зовём приложением, чат открывает сам Telegram', () => {
  device(IPHONE)
  window.TelegramWebviewProxy = {}
  const go = vi.spyOn(nav, 'go').mockImplementation(() => {})
  press(WA)
  expect(go).toHaveBeenLastCalledWith('whatsapp://send?phone=996700000029&text=%D0%97%D0%B4%D1%80%D0%B0%D0%B2%D1%81%D1%82%D0%B2%D1%83%D0%B9%D1%82%D0%B5%20%2B')
  press('https://api.whatsapp.com/send/?phone=996700000029')
  expect(go).toHaveBeenLastCalledWith('whatsapp://send?phone=996700000029')
  press(PHONE)
  expect(go).toHaveBeenLastCalledWith(PHONE)
  press('https://wa.me/message/ABC123') // короткая ссылка без номера — только страницей WhatsApp
  press(TG)
  expect(go).toHaveBeenCalledTimes(3)
  expect(followed).toEqual(['https://wa.me/message/ABC123', TG])
})

test('встроенный браузер Telegram на Android: wa.me и чат открывает он сам, выбранный WhatsApp Business — мы', () => {
  device(ANDROID)
  window.TelegramWebviewProxy = {}
  const go = vi.spyOn(nav, 'go').mockImplementation(() => {})
  for (const href of [WA, TG]) press(href)
  expect(go).not.toHaveBeenCalled()
  expect(followed).toEqual([WA, TG])
  setWaApp('business')
  press(WA)
  expect(go.mock.lastCall![0]).toMatch(/^intent:.+package=com\.whatsapp\.w4b;/)
})

test('обычный браузер — ссылки работают сами', () => {
  device(IPHONE)
  for (const href of [PHONE, WA, TG]) press(href)
  expect(followed).toEqual([PHONE, WA, TG])
})

test('Android и выбранный WhatsApp Business вне Telegram: кнопка открывает его, а не молчит', () => {
  device(ANDROID)
  setWaApp('business')
  const open = vi.spyOn(window, 'open').mockReturnValue(null)
  openLink(whatsappUrl('996700000029', 'Здравствуйте'))
  press(WA) // и обычная ссылка — туда же
  expect(open).toHaveBeenCalledTimes(2)
  for (const [url] of open.mock.calls) expect(url).toMatch(/^intent:\/\/send\/\?phone=996700000029&text=[^#]+#Intent;scheme=whatsapp;package=com\.whatsapp\.w4b;/)
  expect(followed).toEqual([])
})

test('чужие и опасные ссылки не открываем', () => {
  const open = vi.spyOn(window, 'open').mockReturnValue(null)
  const go = vi.spyOn(nav, 'go').mockImplementation(() => {})
  for (const url of ['javascript:alert(1)', 'data:text/html,x', 'intent://evil/#Intent;scheme=whatsapp;package=com.evil;end', '']) openLink(url)
  expect(open).not.toHaveBeenCalled()
  expect(go).not.toHaveBeenCalled()
  expect([outKind('/me'), outKind('https://tish.kg'), outKind('https://t.me.evil.com/x'), outKind('#/visits')]).toEqual([null, null, null, null])
})

/** Нажали — и прошло время, за которое телефон открыл бы другое приложение. */
function pressAndWait(href: string) {
  press(href)
  act(() => { vi.advanceTimersByTime(2_000) })
}

test('внутри Telegram ничего не открылось — номер и «Скопировать»; ушли в другое приложение — подсказки нет', async () => {
  device(IPHONE)
  window.TelegramWebviewProxy = {}
  vi.spyOn(nav, 'go').mockImplementation(() => {})
  const write = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: write } })
  vi.useFakeTimers()
  render(<OutLinkHint />)

  press(PHONE)
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
  act(() => { vi.advanceTimersByTime(2_000) })
  expect(screen.getByRole('status')).toHaveTextContent('Не открылось?+996 700 000 029')
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Скопировать' })) })
  expect(write).toHaveBeenCalledWith('+996700000029')
  expect(screen.getByRole('button', { name: 'Скопировано' })).toBeInTheDocument()

  // Вернулись и нажали WhatsApp: приложения нет — номер и страница WhatsApp
  pressAndWait(WA)
  expect(screen.getByRole('link', { name: 'Открыть на сайте WhatsApp' })).toHaveAttribute('href', WA)
  fireEvent.click(screen.getByRole('link', { name: 'Открыть на сайте WhatsApp' }))
  expect(followed.at(-1)).toBe(WA) // без приложения, прямо на страницу
  fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }))
  expect(screen.queryByRole('status')).not.toBeInTheDocument()

  // Кыргызча, чат Telegram — имя
  document.documentElement.lang = 'ky'
  pressAndWait(TG)
  expect(screen.getByRole('status')).toHaveTextContent('Ачылган жокпу?@tish_test_clinic')

  // Телефон переключился на звонилку — страница скрыта, подсказка не нужна
  press(PHONE)
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  act(() => { document.dispatchEvent(new Event('visibilitychange')) })
  act(() => { vi.advanceTimersByTime(5_000) })
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
})

test('окно бота: чат открывает сам Telegram — подсказки нет, tg:// — обычной ссылкой; звонок сорвался — номер', () => {
  device(IPHONE)
  const opened = miniApp()
  vi.useFakeTimers()
  render(<OutLinkHint />)
  pressAndWait(TG)
  expect(opened).toEqual([`telegram ${TG}`])
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
  press('tg://resolve?domain=tish_bot') // openLink настоящего Telegram на такой адрес бросает ошибку
  expect(opened).toHaveLength(1)
  expect(followed).toEqual(['tg://resolve?domain=tish_bot'])
  pressAndWait(PHONE)
  expect(screen.getByRole('status')).toHaveTextContent('Не открылось?+996 700 000 029')
})

test('обычный телефон — без подсказки; компьютер, звонить нечем — номер', () => {
  vi.useFakeTimers()
  render(<OutLinkHint />)
  device(IPHONE)
  pressAndWait(PHONE)
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
  device('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', false)
  vi.spyOn(document, 'hasFocus').mockReturnValue(true)
  pressAndWait(WA)
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
  pressAndWait(PHONE)
  expect(screen.getByRole('status')).toHaveTextContent('+996 700 000 029')
})

test('страница звонка: номер ещё и скопировать; WhatsApp Business, почта и календарь; кыргызча', () => {
  server.use(http.get('*/web/links', () => HttpResponse.json({})))
  const at = (url: string) => {
    window.history.replaceState(null, '', url)
    return render(<Call />).unmount
  }
  let close = at('/call.html#996700000029')
  expect(screen.getByRole('link', { name: 'Позвонить +996 700 000 029' })).toHaveAttribute('href', PHONE)
  expect(screen.getByRole('button', { name: 'Скопировать номер' })).toBeInTheDocument()
  close()
  device(ANDROID)
  close = at(`/call.html#${new URLSearchParams({ wa: '996700000029', text: 'Тест', app: 'business' })}`)
  expect(screen.getByRole('link', { name: 'Открыть WhatsApp' }).getAttribute('href')).toMatch(/^intent:\/\/send\/\?phone=996700000029&text=.+package=com\.whatsapp\.w4b;/)
  close()
  close = at(`/call.html#${new URLSearchParams({ mail: 'help@example.com' })}`)
  expect(screen.getByRole('link', { name: 'Написать на help@example.com' })).toHaveAttribute('href', 'mailto:help@example.com')
  close()
  close = at(`/call.html#${new URLSearchParams({ cal: '/web/calendar/abc.ics' })}`)
  expect(screen.getByRole('link', { name: 'Открыть в календаре' })).toHaveAttribute('href', `webcal://${window.location.host}/web/calendar/abc.ics`)
  close()
  close = at(`/call.html#${new URLSearchParams({ cal: '//evil.com/x.ics' })}`)
  expect(screen.getByText('Номер не найден')).toBeInTheDocument()
  close()
  close = at('/call.html?lang=ky#996700000029')
  expect(screen.getByRole('link', { name: '+996 700 000 029 номерине чалуу' })).toBeInTheDocument()
  close()
  at('/call.html#mail=x')
  expect(screen.getByText('Номер не найден')).toBeInTheDocument()
})
