import { afterEach, expect, test } from 'vitest'
import { getWaApp, preferredWhatsApp, setWaApp } from './whatsappApp'

afterEach(() => setWaApp('any'))

test('Android + Business: wa.me — intent в com.whatsapp.w4b, нет приложения — обычная ссылка', () => {
  const url = preferredWhatsApp('https://wa.me/996555000000?text=%D0%97%D0%B4%D1%80%D0%B0%D0%B2%D1%81%D1%82%D0%B2%D1%83%D0%B9%D1%82%D0%B5%20%2B', 'business', true)
  expect(url).toBe('intent://send/?phone=996555000000&text=%D0%97%D0%B4%D1%80%D0%B0%D0%B2%D1%81%D1%82%D0%B2%D1%83%D0%B9%D1%82%D0%B5%20%2B'
    + '#Intent;scheme=whatsapp;package=com.whatsapp.w4b;S.browser_fallback_url='
    + encodeURIComponent('https://wa.me/996555000000?text=%D0%97%D0%B4%D1%80%D0%B0%D0%B2%D1%81%D1%82%D0%B2%D1%83%D0%B9%D1%82%D0%B5%20%2B') + ';end')
})

test('обычный WhatsApp, без текста и api.whatsapp.com/send', () => {
  expect(preferredWhatsApp('https://wa.me/996555000000', 'personal', true))
    .toMatch(/^intent:\/\/send\/\?phone=996555000000#Intent;scheme=whatsapp;package=com\.whatsapp;/)
  expect(preferredWhatsApp('https://api.whatsapp.com/send/?phone=996555000000&text=hi', 'personal', true))
    .toMatch(/^intent:\/\/send\/\?phone=996555000000&text=hi#Intent;scheme=whatsapp;package=com\.whatsapp;/)
})

test('iPhone, «как в системе» и не WhatsApp — ссылка как есть', () => {
  expect(preferredWhatsApp('https://wa.me/996555000000', 'business', false)).toBe('https://wa.me/996555000000')
  expect(preferredWhatsApp('https://wa.me/996555000000', 'any', true)).toBe('https://wa.me/996555000000')
  expect(preferredWhatsApp('https://t.me/test_bot', 'business', true)).toBe('https://t.me/test_bot')
})

test('выбор запоминается на устройстве', () => {
  expect(getWaApp()).toBe('any')
  setWaApp('business')
  expect(getWaApp()).toBe('business')
})
