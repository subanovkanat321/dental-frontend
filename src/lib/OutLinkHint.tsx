import { useEffect, useState } from 'react'

import { LineIcon } from '../layout/LineIcon'
import { copyText } from './clipboard'
import { onStuck, outTarget, place, type OutLink } from './outLinks'
import { plainWhatsApp } from './whatsappApp'
import './outLinkHint.css'

const TEXTS = {
  ru: { title: 'Не открылось?', copy: 'Скопировать', copied: 'Скопировано', site: 'Открыть на сайте WhatsApp', close: 'Закрыть' },
  ky: { title: 'Ачылган жокпу?', copy: 'Көчүрүү', copied: 'Көчүрүлдү', site: 'WhatsApp сайтынан ачуу', close: 'Жабуу' },
  en: { title: 'Didn’t open?', copy: 'Copy', copied: 'Copied', site: 'Open on the WhatsApp site', close: 'Close' },
}

/** Сколько подсказка висит, если её не трогать */
const SHOW_MS = 15_000

/**
 * «Не открылось?» — нажали «Позвонить», WhatsApp или Telegram, а страница осталась на экране: приложения нет, или то, внутри
 * чего открыта страница, его не пускает (lib/outLinks). Показываем номер и «Скопировать» — человек свяжется с клиникой
 * сам. Язык — как у страницы (html lang).
 */
export function OutLinkHint() {
  const [stuck, setStuck] = useState<OutLink | null>(null)
  const [copied, setCopied] = useState(false)
  useEffect(() => onStuck((next) => {
    setStuck(next)
    setCopied(false)
  }), [])
  useEffect(() => {
    if (!stuck) return
    const id = setTimeout(() => setStuck(null), SHOW_MS)
    return () => clearTimeout(id)
  }, [stuck, copied])

  const target = stuck && outTarget(stuck)
  // Во встроенном браузере Telegram чат звали напрямую: нет приложения — остаётся страница WhatsApp
  const site = stuck?.kind === 'whatsapp' && place() === 'telegram' ? plainWhatsApp(stuck.url) : null
  if (!target && !site) return null
  const lang = document.documentElement.lang
  const t = TEXTS[lang === 'ky' || lang === 'en' ? lang : 'ru']
  return (
    <aside className="out-hint" role="status" data-own-icons>
      <div className="out-hint-text">
        <strong>{t.title}</strong>
        {target && <span className="out-hint-to num">{target.show}</span>}
        {site && <a href={site} target="_blank" rel="noopener noreferrer" data-plain>{t.site}</a>}
      </div>
      {target && (
        <button type="button" className="btn small" onClick={() => void copyText(target.copy).then(setCopied)}>
          {copied && <LineIcon name="check" size={18} />}{copied ? t.copied : t.copy}
        </button>
      )}
      <button type="button" className="out-hint-close" aria-label={t.close} onClick={() => setStuck(null)}><LineIcon name="close" size={18} /></button>
    </aside>
  )
}
