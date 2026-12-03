import { inAppBrowser, tgLink } from './web'

/**
 * Встроенный браузер Instagram (ссылка из шапки профиля) часто не открывает t.me: подсказка
 * «⋮ → Открыть в браузере» и запасная ссылка tg://resolve с тем же start — сразу в Telegram.
 */
export function InAppHint({ url, text, link }: { url?: string | null; text: string; link: string }) {
  const tg = tgLink(url)
  if (!inAppBrowser()) return null
  return <p className="tone-wait site-inapp">{tg ? <>{text} <a href={tg}>{link}</a>.</> : text}</p>
}
