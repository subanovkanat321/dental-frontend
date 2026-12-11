import { screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import { cameFromInstagram } from '../lib/referral'
import { renderApp } from '../test/fixtures'
import { server } from '../test/server'

/**
 * В шапке Instagram @tish.app.kg — просто tish.kg (владелец 2026-12-11). Пришли оттуда — кнопки регистрации на главной
 * ведут на /start?from=instagram (в «Откуда пришли клиники» — строкой Instagram), адрес страницы не меняется.
 */
const IG_ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-A546B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 Instagram 358.0.0.40.97 Android'
const IG_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 358.0.0.27.92 (iPhone15,3; iOS 18_1)'
const THREADS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Mobile/15E148 Barcelona 358.0.0 Instagram 358.0.0'
const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'

test('из Instagram: встроенный браузер или переход с instagram.com / l.instagram.com', () => {
  expect(cameFromInstagram('', IG_ANDROID)).toBe(true)
  expect(cameFromInstagram('', IG_IPHONE)).toBe(true)
  expect(cameFromInstagram('https://l.instagram.com/?u=https%3A%2F%2Ftish.kg%2F', CHROME)).toBe(true)
  expect(cameFromInstagram('https://www.instagram.com/', CHROME)).toBe(true)
  expect(cameFromInstagram('https://instagram.com/tish.app.kg', CHROME)).toBe(true)
  // Не Instagram: обычный браузер, поиск, похожий адрес, Threads, мусор в referrer
  expect(cameFromInstagram('', CHROME)).toBe(false)
  expect(cameFromInstagram('https://www.google.com/', CHROME)).toBe(false)
  expect(cameFromInstagram('https://instagram.com.evil.kg/', CHROME)).toBe(false)
  expect(cameFromInstagram('https://notinstagram.com/', CHROME)).toBe(false)
  expect(cameFromInstagram('', THREADS)).toBe(false)
  expect(cameFromInstagram('не адрес', CHROME)).toBe(false)
})

describe('главная tish.kg: кнопки регистрации', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/')
    server.use(http.get('*/api/patient/me', () => HttpResponse.json({ detail: 'Войдите' }, { status: 401 })),
      http.get('*/web/clinics', () => HttpResponse.json([])))
  })
  afterEach(() => vi.restoreAllMocks())

  /** Все ссылки на регистрацию клиники на главной (шапка, глава «Для клиник», последний призыв, подвал). */
  async function signupLinks() {
    await screen.findByRole('region', { name: 'Программа для стоматологии, которая работает за вас' })
    const links = [...document.querySelectorAll<HTMLAnchorElement>('a[href^="/start"]')]
    expect(links.length).toBeGreaterThanOrEqual(3)
    return links.map((a) => a.getAttribute('href'))
  }

  test('пришли из встроенного браузера Instagram — from=instagram, адрес страницы прежний', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IG_IPHONE)
    renderApp()
    for (const href of await signupLinks()) expect(href).toBe('/start?from=instagram')
    expect(window.location.pathname + window.location.search).toBe('/')
  })

  test('перешли по ссылке l.instagram.com в обычном браузере — тоже from=instagram', async () => {
    vi.spyOn(document, 'referrer', 'get').mockReturnValue('https://l.instagram.com/?u=https%3A%2F%2Ftish.kg%2F')
    renderApp()
    for (const href of await signupLinks()) expect(href).toBe('/start?from=instagram')
  })

  test('обычный заход — метка места на главной, не instagram', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(CHROME)
    renderApp()
    for (const href of await signupLinks()) expect(href).not.toContain('instagram')
  })
})
