import { useEffect, useState } from 'react'

import { copyText } from '../lib/clipboard'
import { formatPhone } from '../lib/time'
import { preferredWhatsApp, type WaApp } from '../lib/whatsappApp'
import { useSiteLang } from './web'

const TEXTS = {
  ru: { none: 'Номер не найден', call: 'Позвонить {to}', sms: 'Отправить SMS', smsTo: 'Отправить SMS на {to}', mail: 'Написать на {to}', wa: 'Открыть WhatsApp',
    calendar: 'Открыть в календаре', copyPhone: 'Скопировать номер', copyMail: 'Скопировать адрес', copyLink: 'Скопировать ссылку', copied: 'Скопировано ✓' },
  ky: { none: 'Номер табылган жок', call: '{to} номерине чалуу', sms: 'SMS жөнөтүү', smsTo: '{to} номерине SMS жөнөтүү', mail: '{to} дарегине жазуу', wa: 'WhatsApp ачуу',
    calendar: 'Календарда ачуу', copyPhone: 'Номерди көчүрүү', copyMail: 'Даректи көчүрүү', copyLink: 'Шилтемени көчүрүү', copied: 'Көчүрүлдү ✓' },
}

type Texts = (typeof TEXTS)['ru']

/** Куда звоним или пишем: ссылка для системы, надпись на кнопке и что скопировать, если не открылось. */
type Target = { href: string; label: string; copy?: string; copyLabel?: string }

const phoneOk = (digits: string) => /^\d{6,15}$/.test(digits)

function targetOf(hash: string, t: Texts): Target | null {
  const show = (text: string, to: string) => text.replace('{to}', to)
  if (phoneOk(hash)) return { href: `tel:+${hash}`, label: show(t.call, formatPhone(hash)), copy: `+${hash}`, copyLabel: t.copyPhone }
  const p = new URLSearchParams(hash)
  const sms = p.get('sms')
  if (sms === '' || (sms && phoneOk(sms))) {
    return { href: `sms:${sms ? `+${sms}` : ''}?&body=${encodeURIComponent(p.get('body') ?? '')}`, label: sms ? show(t.smsTo, formatPhone(sms)) : t.sms,
      ...(sms && { copy: `+${sms}`, copyLabel: t.copyPhone }) }
  }
  const mail = p.get('mail')
  if (mail && /^[^\s@?&]+@[^\s@?&]+$/.test(mail)) return { href: `mailto:${mail}`, label: show(t.mail, mail), copy: mail, copyLabel: t.copyMail }
  // Только свой адрес: чужую ссылку в календарь по этой странице не подсунуть
  const cal = p.get('cal')
  if (cal && /^\/[^/]/.test(cal)) {
    return { href: `webcal://${window.location.host}${cal}`, label: t.calendar, copy: `${window.location.origin}${cal}`, copyLabel: t.copyLink }
  }
  const wa = p.get('wa')
  if (wa === '' || (wa && phoneOk(wa))) {
    const app: WaApp = p.get('app') === 'business' ? 'business' : 'personal'
    const text = p.get('text')
    return { href: preferredWhatsApp(`https://wa.me/${wa}${text ? `?text=${encodeURIComponent(text)}` : ''}`, app), label: t.wa,
      ...(wa && { copy: `+${wa}`, copyLabel: t.copyPhone }) }
  }
  return null
}

/**
 * Звонок, SMS, почта, календарь и выбранный WhatsApp из окна бота. Внутри Telegram такие ссылки ничего не открывают, поэтому Mini App
 * открывает эту страницу в браузере телефона (lib/outLinks). Номер и текст — во фрагменте (#996…, #sms=996…&body=…,
 * #mail=…, #cal=/web/calendar/…, #wa=996…&text=…&app=business): фрагмент не уходит на сервер и в логи nginx. Открываем сразу, а если телефон
 * спросил и человек отказался (или звонить нечем) — кнопка и «Скопировать».
 */
export function Call() {
  const [lang] = useSiteLang()
  const t = TEXTS[lang]
  const target = targetOf(window.location.hash.slice(1), t)
  const [copied, setCopied] = useState(false)
  const href = target?.href
  useEffect(() => {
    if (href) window.location.href = href
  }, [href])
  if (!target) return <main className="site-page site-message"><p>{t.none}</p></main>
  return (
    <main className="site-page site-message call-page">
      <a className="btn primary" href={target.href}>{target.label}</a>
      {target.copy && <button type="button" className="btn" onClick={() => void copyText(target.copy!).then(setCopied)}>{copied ? t.copied : target.copyLabel}</button>}
    </main>
  )
}
