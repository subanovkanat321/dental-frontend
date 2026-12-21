/**
 * «Блокировка по Face ID / отпечатку» в приложении из магазина (ADR 0010 бэкенда): медданные пациентов не должны
 * открываться, если телефон взял чужой в руки. Включает сотрудник сам в «Моём профиле» (не настройка клиники).
 * - Включено → при запуске и при возврате из фона дольше {@link LOCK_AFTER_MS} закрываем страницу экраном
 *   «Разблокировать»: лицо, палец или код телефона (allowDeviceCredential — без биометрии не запрём насовсем).
 * - Уходя в фон, закрываем страницу сразу: в списке приложений не остаётся снимка с пациентами.
 * Это защита экрана, а не входа: сессия остаётся, и пароль не нужен. Флаг лежит только в localStorage этого телефона,
 * на сервер не уходит. Плагин — в нативной сборке; в старой сборке без него функция тихо недоступна.
 */
import { isNativeApp } from './native'

const KEY = 'tish.app.lock'

/** Сколько можно быть в фоне без повторной проверки (ответить в мессенджере и вернуться). */
export const LOCK_AFTER_MS = 30_000

const COVER_ID = 'tish-app-lock'

type Lang = 'ru' | 'ky'

const TEXTS: Record<Lang, { title: string; hint: string; button: string; reason: string }> = {
  ru: { title: 'Tish заблокирован', hint: 'Подтвердите, что это вы: лицо, палец или код телефона.', button: 'Разблокировать', reason: 'Открыть Tish' },
  ky: { title: 'Tish кулпуланган', hint: 'Бул сиз экениңизди ырастаңыз: жүз, манжа изи же телефондун коду.', button: 'Ачуу', reason: 'Tish ачуу' },
}

function lang(): Lang {
  return document.documentElement.lang === 'ky' ? 'ky' : 'ru'
}

export function lockEnabled(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export function rememberLock(on: boolean): void {
  try {
    if (on) localStorage.setItem(KEY, '1')
    else localStorage.removeItem(KEY)
  } catch {
    // нет хранилища — блокировка просто не запомнится
  }
}

async function plugin() {
  return (await import('@aparajita/capacitor-biometric-auth')).BiometricAuth
}

/** В приложении есть лицо, палец или хотя бы код на телефоне — иначе блокировка бессмысленна. */
export async function lockSupported(): Promise<boolean> {
  if (!isNativeApp()) return false
  try {
    const info = await (await plugin()).checkBiometry()
    return info.isAvailable || info.deviceIsSecure
  } catch {
    return false
  }
}

/** Спросить телефон: лицо, палец или код. Отмена, ошибка, нет плагина — false. */
export async function confirmOwner(): Promise<boolean> {
  try {
    await (await plugin()).authenticate({
      reason: TEXTS[lang()].reason,
      cancelTitle: lang() === 'ky' ? 'Жокко чыгаруу' : 'Отмена',
      allowDeviceCredential: true,
      androidTitle: 'Tish',
    })
    return true
  } catch {
    return false
  }
}

function cover(): HTMLElement {
  let el = document.getElementById(COVER_ID)
  if (!el) {
    el = document.createElement('div')
    el.id = COVER_ID
    el.setAttribute('role', 'dialog')
    el.setAttribute('aria-modal', 'true')
    el.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#0E8A80;color:#fff;display:flex;'
      + 'flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:24px;text-align:center;'
      + 'font-family:system-ui,sans-serif'
    document.body.appendChild(el)
  }
  return el
}

/** Просто закрыть страницу (уходим в фон): без текста и кнопки. */
function hide(): void {
  const el = cover()
  el.replaceChildren()
  el.setAttribute('aria-label', 'Tish')
}

function removeCover(): void {
  document.getElementById(COVER_ID)?.remove()
}

/** Показать экран с кнопкой и сразу спросить телефон; подтвердили — открыть. */
async function lock(): Promise<void> {
  const t = TEXTS[lang()]
  const el = cover()
  el.setAttribute('aria-label', t.title)
  const title = document.createElement('h1')
  title.textContent = t.title
  title.style.cssText = 'margin:0;font-size:22px'
  const hint = document.createElement('p')
  hint.textContent = t.hint
  hint.style.cssText = 'margin:0;max-width:320px;opacity:.9'
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = t.button
  button.style.cssText = 'padding:12px 28px;border:0;border-radius:12px;font-size:17px;background:#fff;color:#0E8A80'
  const attempt = async () => {
    button.disabled = true
    if (await confirmOwner()) removeCover()
    button.disabled = false
  }
  button.onclick = () => void attempt()
  el.replaceChildren(title, hint, button)
  await attempt()
}

/**
 * Из nativeStart: холодный запуск и возвраты из фона. Включили блокировку позже — она начинает работать сразу:
 * флаг читаем при каждом событии, а не один раз.
 */
export function startLock(appStateChange: (listener: (state: { isActive: boolean }) => void) => unknown): void {
  let wentAway = 0
  if (lockEnabled()) void lock()
  appStateChange(({ isActive }) => {
    if (!lockEnabled()) return
    if (!isActive) {
      wentAway = Date.now()
      hide()
    } else if (Date.now() - wentAway >= LOCK_AFTER_MS) {
      void lock()
    } else {
      removeCover()
    }
  })
}
