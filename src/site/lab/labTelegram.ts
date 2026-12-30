import { authHeaders, startTelegram, telegram } from '../../lib/telegram'

/** Скрипт Telegram ждём не дольше: без него кабинет открывается обычным входом по номеру. */
const SCRIPT_MS = 5000

const launched = () => new URLSearchParams(window.location.hash.slice(1)).has('tgWebAppData')

/** Пришли из приложения пациента в том же окне Telegram: подпись запуска его скрипт оставил в sessionStorage. */
function cameFromApp(): boolean {
  try { return (sessionStorage.getItem('__telegram__initParams') ?? '').includes('tgWebAppData') } catch { return false }
}

/**
 * Кабинет открыли кнопкой бота: нужен скрипт Telegram — он даёт подпись и открывает ссылки наружу. В обычном браузере не грузим.
 * Подпись приходит после «#», где у /l ссылки на заказы, — поэтому сразу убираем её из адреса.
 */
export async function openInTelegram(): Promise<void> {
  const fromBot = launched()
  if (!fromBot && !cameFromApp()) return
  await new Promise<void>((done) => {
    const script = document.createElement('script')
    script.src = 'https://telegram.org/js/telegram-web-app.js'
    script.onload = () => done()
    script.onerror = () => done()
    setTimeout(done, SCRIPT_MS)
    document.head.append(script)
  })
  if (fromBot) window.history.replaceState(null, '', window.location.pathname + window.location.search)
  startTelegram()
}

/** Войти без номера: этот Telegram уже подтвердил его раньше. false — не подтверждал (или давно), обычный вход. */
export async function enterByTelegram(): Promise<boolean> {
  if (!telegram()) return false
  try {
    return (await fetch('/api/patient/lab', { method: 'POST', headers: { 'X-Dental-Web': '1', ...authHeaders() } })).ok
  } catch {
    return false
  }
}
