import { act, screen, waitFor, within } from '@testing-library/react'

import { listenInstallPrompt, resetPwa, type InstallPromptEvent } from '../../pwa/pwa'
import { fakeLab, labReady, openLab, warmLab } from '../../test/lab'

/** Кабинет лаборатории на экране телефона: свой манифест, подсказка на первой странице и карточка в «Настройках». */
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36'

beforeAll(warmLab, 60_000)
beforeEach(() => { localStorage.clear(); resetPwa() })
afterEach(() => { vi.restoreAllMocks(); window.history.replaceState(null, '', '/') })

const userAgent = (ua: string) => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua)
const manifest = () => document.head.querySelector('link[rel="manifest"]')?.getAttribute('href')

test('Браузер предложил установку: «Установить» прямо на первой странице; поставили — подсказки больше нет', async () => {
  userAgent(ANDROID)
  listenInstallPrompt('tish.lab.installed')
  fakeLab()
  const { user, view } = openLab()
  const prompt = vi.fn(() => Promise.resolve())
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt, userChoice: Promise.resolve({ outcome: 'accepted' as const }) }) as InstallPromptEvent
  act(() => { window.dispatchEvent(event) })
  const note = within(await screen.findByRole('note'))
  expect(note.getByText('На экран телефона')).toBeInTheDocument()
  await user.click(note.getByRole('button', { name: 'Установить' }))
  expect(prompt).toHaveBeenCalledOnce()
  await waitFor(() => expect(screen.queryByRole('note')).toBeNull())
  // Своя метка: CRM на том же адресе не считает себя установленной
  expect(localStorage.getItem('tish.lab.installed')).toBe('1')
  expect(localStorage.getItem('tish.app.installed')).toBeNull()
  view.unmount()
  openLab('#/settings')
  await screen.findByRole('region', { name: 'Язык' })
  expect(screen.queryByRole('region', { name: 'Кабинет на экране телефона' })).toBeNull()
})

test('iPhone: «Как поставить» ведёт к шагам в «Настройках»; закрыли подсказку — она не возвращается, шаги остаются', async () => {
  userAgent(IPHONE)
  fakeLab()
  const { user, view } = openLab()
  await user.click(within(await screen.findByRole('note')).getByRole('link', { name: 'Как поставить' }))
  const card = within(await screen.findByRole('region', { name: 'Кабинет на экране телефона' }))
  // Пришли за шагами — они первыми на странице
  expect(within(screen.getByRole('main')).getAllByRole('region')[0]).toHaveAccessibleName('Кабинет на экране телефона')
  expect(card.getAllByRole('listitem').map((li) => li.textContent)).toEqual([expect.stringContaining('Поделиться'), expect.stringContaining('На экран „Домой“'), expect.stringContaining('Добавить')])
  view.unmount()
  const second = openLab()
  await user.click(within(await screen.findByRole('note')).getByRole('button', { name: 'Закрыть' }))
  second.view.unmount()
  openLab()
  await labReady()
  expect(screen.queryByRole('note')).toBeNull()
})

test('Манифест — только у кабинета: клиника со своей страницей ставит на экран её, а не вход лаборатории', async () => {
  fakeLab()
  const { view } = openLab()
  await labReady()
  expect(manifest()).toBe('/lab.webmanifest')
  // Компьютер без предложения браузера — подсказывать нечего
  expect(screen.queryByRole('note')).toBeNull()
  view.unmount()
  expect(manifest()).toBeUndefined()
})
