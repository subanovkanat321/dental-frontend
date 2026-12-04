import { useEffect, useState } from 'react'

import { TISH_TELEGRAM, TISH_WHATSAPP, tishWhatsapp } from '../lib/brand'
import { getJson, type Links } from './web'

const TEXTS = {
  ru: {
    ask: 'Нашли неточность или устаревшую цену? Напишите нам — исправим:',
    message: (url: string) => `Здравствуйте! Нашёл неточность или устаревшую цену на странице ${url} — `,
  },
  ky: {
    ask: 'Ката же эскирген баа таптыңызбы? Бизге жазыңыз — оңдойбуз:',
    message: (url: string) => `Саламатсызбы! Бул бетте ката же эскирген баа таптым: ${url} — `,
  },
  en: {
    ask: 'Found a mistake or an outdated price? Message us — we’ll fix it:',
    // Пишут в поддержку Tish — она отвечает по-русски, но текст понятный
    message: (url: string) => `Hello! I found a mistake or an outdated price on ${url} — `,
  },
}

/**
 * «Нашли неточность или устаревшую цену? Напишите нам — исправим» (бэклог 2026-12-01 «Идеи с сайта olio.kg», п. 6) — под
 * ценами на страницах цен, статей и клиники. Пишут в поддержку Tish (GET /web/links: WhatsApp и Telegram из «Сведений о
 * платформе», иначе — контакты по умолчанию) с готовым текстом и адресом страницы — без данных о человеке.
 */
export function ReportPrice({ lang = 'ru' }: { lang?: 'ru' | 'ky' | 'en' }) {
  const t = TEXTS[lang]
  const [links, setLinks] = useState<Links>({})
  useEffect(() => {
    let cancelled = false
    void getJson<Links>('/web/links').then(({ data }) => { if (!cancelled) setLinks(data ?? {}) })
    return () => { cancelled = true }
  }, [])
  const url = window.location.origin + window.location.pathname
  const text = t.message(url)
  const telegram = links.supportUrl || TISH_TELEGRAM
  return (
    <p className="report-price hint small">
      {t.ask}{' '}
      <a href={tishWhatsapp(text, links.supportWhatsapp || TISH_WHATSAPP)} target="_blank" rel="noopener noreferrer">WhatsApp</a>
      {' · '}
      <a href={`${telegram}${telegram.includes('?') ? '&' : '?'}text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">Telegram</a>
    </p>
  )
}
