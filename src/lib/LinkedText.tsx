import { linkParts } from './linkParts'
import { openLink, telegram } from './telegram'

/**
 * Текст ответа, в котором адреса — ссылки: нажать — открыть (в Telegram — его браузером, приложение остаётся на
 * месте), удерживать — «Копировать ссылку». Нужен ответу помощника на «ссылка клиники» (2026-12-23): адрес страницы
 * клиники должен нажиматься и копироваться, а не быть просто буквами.
 */
export function LinkedText({ text }: { text: string }) {
  return (
    <>
      {linkParts(text).map((part, i) => {
        const { url } = part
        if (!url) return part.text
        return (
          <a key={i} href={url} target="_blank" rel="noopener noreferrer"
            onClick={(e) => { if (telegram()) { e.preventDefault(); openLink(url) } }}>{part.text}</a>
        )
      })}
    </>
  )
}
