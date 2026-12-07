import { useEffect, useState } from 'react'
import { TISH_PHONE, TISH_WHATSAPP, tishWhatsapp } from '../lib/brand'
import { getJson, type Links } from './web'
import './helpFab.css'

type Lang = 'ru' | 'ky' | 'en'

const TEXTS: Record<Lang, { open: string; close: string; write: string; call: string; hello: string }> = {
  ru: { open: 'Помочь с выбором клиники', close: 'Закрыть', write: 'Написать в WhatsApp', call: 'Позвонить',
    hello: 'Здравствуйте! Помогите подобрать стоматологию' },
  ky: { open: 'Клиника тандоого жардам', close: 'Жабуу', write: 'WhatsApp’ка жазуу', call: 'Чалуу',
    hello: 'Саламатсызбы! Стоматология тандоого жардам бериңизчи' },
  en: { open: 'Help choosing a clinic', close: 'Close', write: 'Message on WhatsApp', call: 'Call',
    hello: 'Hello! Please help me choose a dental clinic' },
}

/**
 * Маленький кружок справа внизу каталога клиник (2026-12-07, владелец: «кнопку позвонить в вотсап или написать справа
 * внизу… кружочек достаточно, они открываются при нажатии круга»). Нажатие — два пункта: «Написать в WhatsApp» (готовое первое сообщение) и «Позвонить». Звонок именно в
 * WhatsApp ссылкой не открыть — WhatsApp такой ссылки не даёт, поэтому «Позвонить» — обычный звонок. Номера — из
 * «Сведений о платформе» (GET /web/links), а нет их — номера Tish по умолчанию (lib/brand).
 */
export function HelpFab({ lang }: { lang: Lang }) {
  const t = TEXTS[lang]
  const [open, setOpen] = useState(false)
  const [links, setLinks] = useState<Links>({})
  useEffect(() => {
    let cancelled = false
    void getJson<Links>('/web/links').then(({ data }) => { if (!cancelled) setLinks(data ?? {}) })
    return () => { cancelled = true }
  }, [])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])
  const wa = (links.supportWhatsapp || TISH_WHATSAPP).replace(/\D/g, '')
  const phone = (links.supportPhones?.[0] || TISH_PHONE).replace(/\D/g, '')
  return (
    <div className={`help-fab${open ? ' open' : ''}`}>
      {open && (
        <div className="help-fab-menu" role="menu" aria-label={t.open}>
          <a role="menuitem" className="help-fab-item wa" href={tishWhatsapp(t.hello, wa)} target="_blank" rel="noopener noreferrer"
            onClick={() => setOpen(false)}>
            <span aria-hidden="true">💬</span>{t.write}</a>
          <a role="menuitem" className="help-fab-item" href={`tel:+${phone}`} onClick={() => setOpen(false)}>
            <span aria-hidden="true">📞</span>{t.call}</a>
        </div>
      )}
      <button type="button" className="help-fab-btn" aria-expanded={open} aria-label={open ? t.close : t.open}
        title={open ? t.close : t.open} onClick={() => setOpen(!open)}>
        {open ? <span aria-hidden="true" className="help-fab-x">×</span> : (
          <svg aria-hidden="true" viewBox="0 0 32 32" width="26" height="26"><path fill="currentColor" d="M16 3a13 13 0 0 0-11.2 19.6L3 29l6.6-1.7A13 13 0 1 0 16 3Zm0 23.6a10.6 10.6 0 0 1-5.4-1.5l-.4-.2-3.9 1 1-3.8-.2-.4A10.6 10.6 0 1 1 16 26.6Zm5.8-7.9c-.3-.2-1.9-.9-2.2-1-.3-.1-.5-.2-.7.2l-1 1.2c-.2.2-.4.2-.7.1a8.7 8.7 0 0 1-4.3-3.8c-.3-.6.3-.5.9-1.7.1-.2 0-.4 0-.5l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6a1.2 1.2 0 0 0-.9.4 3.6 3.6 0 0 0-1.1 2.7 6.3 6.3 0 0 0 1.3 3.3 14.4 14.4 0 0 0 5.5 4.9c2 .9 2.8.9 3.8.8a3.2 3.2 0 0 0 2.1-1.5 2.6 2.6 0 0 0 .2-1.5c-.1-.1-.3-.2-.6-.3Z"/></svg>
        )}
      </button>
    </div>
  )
}
