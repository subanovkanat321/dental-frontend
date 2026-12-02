/**
 * Приложение Tish из Google Play и App Store (Capacitor, ADR 0010 бэкенда): это тот же сайт tish.kg, открытый в
 * WebView приложения. Capacitor ещё до наших скриптов кладёт в страницу window.Capacitor — по нему и узнаём, что мы
 * в приложении. Сам пакет @capacitor/* здесь не импортируем: браузер и Mini App его не скачивают, он — в nativeStart.
 */
type Bridge = { isNativePlatform?: () => boolean; getPlatform?: () => string }

function bridge(): Bridge | undefined {
  return (window as unknown as { Capacitor?: Bridge }).Capacitor
}

/** Открыто в приложении из магазина (не в браузере, не в PWA, не в Telegram). */
export function isNativeApp(): boolean {
  try {
    return bridge()?.isNativePlatform?.() === true
  } catch {
    return false
  }
}

export type NativePlatform = 'android' | 'ios'

export function nativePlatform(): NativePlatform | null {
  if (!isNativeApp()) return null
  const platform = bridge()?.getPlatform?.()
  return platform === 'android' || platform === 'ios' ? platform : null
}

/**
 * Адрес из ссылки или уведомления → путь на нашем сайте; чужой сайт или не https — null (такую ссылку не открываем
 * внутри приложения). «/?appointment=5» из push — тоже путь.
 */
export function sameSitePath(url: string, origin: string = window.location.origin): string | null {
  try {
    const target = new URL(url, origin)
    if (target.origin !== origin) return null
    return `${target.pathname}${target.search}${target.hash}`
  } catch {
    return null
  }
}

/**
 * Страница — между системными полосами, а не под ними: убираем viewport-fit=cover. Тогда Capacitor сам ставит отступы
 * (Android — SystemBars, iOS — рамка WebView), а под полосами виден фирменный цвет из capacitor.config.ts. Наш CSS
 * считает только нижний отступ (как PWA на iPhone со светлой полосой статуса) — верхний под «чёлкой» он не учитывает.
 * Зовём до DOMContentLoaded: Android смотрит на viewport именно тогда.
 */
function fitBetweenSystemBars(): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]')
  if (meta) meta.content = meta.content.split(',').map((part) => part.trim()).filter((part) => !part.startsWith('viewport-fit')).join(', ')
}

/** Запуск в приложении (main.tsx, до отрисовки): отступы сразу, остальное — своим кусочком кода. */
export function startNative(): void {
  if (!isNativeApp()) return
  document.documentElement.classList.add('native-app')
  fitBetweenSystemBars()
  void import('./nativeStart').then((m) => m.start()).catch(() => {
    // Нет кусочка кода (обновление на сервере) — приложение работает и без «Назад» и ссылок
  })
}
