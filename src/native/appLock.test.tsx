import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { createQueryClient } from '../api/queryClient'
import { AppLockSection } from '../settings/AppLockSection'
import { LOCK_AFTER_MS, lockEnabled, rememberLock, startLock } from './appLock'

/** Подделка плагина: что ответил бы телефон на «лицо / палец / код». */
const bio = vi.hoisted(() => ({
  state: { available: true, secure: true, ok: true },
  checkBiometry: vi.fn(() => Promise.resolve({ isAvailable: bio.state.available, deviceIsSecure: bio.state.secure })),
  authenticate: vi.fn(() => (bio.state.ok ? Promise.resolve() : Promise.reject(new Error('cancelled')))),
}))
vi.mock('@aparajita/capacitor-biometric-auth', () => ({ BiometricAuth: bio }))

function nativeApp() {
  ;(window as unknown as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios' }
}

/** Подделка appStateChange: тест сам «сворачивает» и «открывает» приложение. */
function lifecycle() {
  let fire: (state: { isActive: boolean }) => void = () => {}
  startLock((listener) => {
    fire = listener as typeof fire
  })
  return (isActive: boolean) => fire({ isActive })
}

const cover = () => document.getElementById('tish-app-lock')
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

beforeEach(() => {
  bio.state = { available: true, secure: true, ok: true }
})
afterEach(() => {
  Reflect.deleteProperty(window, 'Capacitor')
  localStorage.clear()
  cover()?.remove()
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('блокировка по Face ID', () => {
  it('выключена — страницу не закрывает ни при запуске, ни при уходе в фон', async () => {
    const change = lifecycle()
    change(false)
    change(true)
    await flush()
    expect(cover()).toBeNull()
    expect(bio.authenticate).not.toHaveBeenCalled()
  })

  it('включена: при запуске спрашивает телефон, подтвердили — страница открыта', async () => {
    rememberLock(true)
    lifecycle()
    await flush()
    expect(bio.authenticate).toHaveBeenCalledWith(expect.objectContaining({ allowDeviceCredential: true }))
    expect(cover()).toBeNull()
  })

  it('не подтвердили — остаётся экран с кнопкой «Разблокировать», страницу не видно', async () => {
    bio.state.ok = false
    rememberLock(true)
    lifecycle()
    await flush()
    expect(cover()).not.toBeNull()
    const button = screen.getByRole('button', { name: 'Разблокировать' })
    bio.state.ok = true
    await userEvent.click(button)
    await flush()
    expect(cover()).toBeNull()
  })

  it('ушли в фон — страница сразу закрыта; вернулись быстро — открыта без вопроса', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    rememberLock(true)
    const change = lifecycle()
    await flush()
    bio.authenticate.mockClear()
    change(false)
    expect(cover()).not.toBeNull()
    vi.setSystemTime(Date.now() + LOCK_AFTER_MS - 1000)
    change(true)
    await flush()
    expect(cover()).toBeNull()
    expect(bio.authenticate).not.toHaveBeenCalled()
  })

  it('вернулись после долгого фона — снова спрашивает телефон', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    rememberLock(true)
    const change = lifecycle()
    await flush()
    bio.authenticate.mockClear()
    change(false)
    vi.setSystemTime(Date.now() + LOCK_AFTER_MS + 1000)
    change(true)
    await flush()
    expect(bio.authenticate).toHaveBeenCalledTimes(1)
  })

  it('на кыргызском экран и кнопка по-кыргызски', async () => {
    document.documentElement.lang = 'ky'
    bio.state.ok = false
    rememberLock(true)
    lifecycle()
    await flush()
    expect(screen.getByRole('button', { name: 'Ачуу' })).toBeInTheDocument()
    document.documentElement.lang = 'ru'
  })
})

describe('раздел «Блокировка приложения» в профиле', () => {
  function renderSection() {
    const client = createQueryClient({ queries: { retry: false } })
    return render(<QueryClientProvider client={client}><AppLockSection /></QueryClientProvider>)
  }

  it('в браузере раздела нет', () => {
    renderSection()
    expect(screen.queryByRole('region', { name: 'Блокировка приложения' })).toBeNull()
  })

  it('на телефоне без экрана блокировки и биометрии раздела нет', async () => {
    nativeApp()
    bio.state = { available: false, secure: false, ok: true }
    renderSection()
    await flush()
    await flush()
    expect(screen.queryByRole('region', { name: 'Блокировка приложения' })).toBeNull()
  })

  it('включение: сначала телефон должен подтвердить; не подтвердил — остаётся выключено', async () => {
    nativeApp()
    bio.state.ok = false
    renderSection()
    const box = await screen.findByRole('checkbox', { name: /Face ID/ })
    await userEvent.click(box)
    expect(await screen.findByRole('alert')).toHaveTextContent('не включили')
    expect(lockEnabled()).toBe(false)
    bio.state.ok = true
    await userEvent.click(box)
    expect(box).toBeChecked()
    expect(lockEnabled()).toBe(true)
  })

  it('выключение тоже требует подтверждения', async () => {
    nativeApp()
    rememberLock(true)
    renderSection()
    const box = await screen.findByRole('checkbox', { name: /Face ID/ })
    expect(box).toBeChecked()
    await userEvent.click(box)
    await flush()
    expect(lockEnabled()).toBe(false)
  })
})
