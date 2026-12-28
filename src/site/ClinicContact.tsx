import { useEffect, useId, useRef, useState } from 'react'

import { LineIcon } from '../layout/LineIcon'
import { brandInitial, clinicWaLink, hoursLine, openState, openText } from '../lib/clinicSite'
import { waLink } from '../lib/phone'
import { formatPhone } from '../lib/time'
import { UI as LEGAL_UI } from './legal/labels'

type Lang = 'ru' | 'ky' | 'en'

const TEXTS = {
  ru: {
    write: 'Написать нам', contact: 'Связаться', close: 'Закрыть', usually: 'Обычно отвечаем в рабочее время',
    whatsapp: 'WhatsApp', telegram: 'Telegram', instagram: 'Instagram', map: '2ГИС', call: 'Позвонить',
    book: 'Записаться онлайн', bookShort: 'Записаться', poweredBy: 'Сайт работает на', catalog: 'Клиники Tish',
  },
  ky: {
    write: 'Бизге жазыңыз', contact: 'Байланышуу', close: 'Жабуу', usually: 'Адатта иш убагында жооп беребиз',
    whatsapp: 'WhatsApp', telegram: 'Telegram', instagram: 'Instagram', map: '2ГИС', call: 'Чалуу',
    book: 'Онлайн жазылуу', bookShort: 'Жазылуу', poweredBy: 'Сайт иштейт:', catalog: 'Tish клиникалары',
  },
  en: {
    write: 'Message us', contact: 'Contact', close: 'Close', usually: 'We usually reply during working hours',
    whatsapp: 'WhatsApp', telegram: 'Telegram', instagram: 'Instagram', map: '2GIS', call: 'Call',
    book: 'Book online', bookShort: 'Book', poweredBy: 'Site powered by', catalog: 'Tish clinics',
  },
}

export type ContactInfo = {
  name: string
  whatsapp?: string | null
  /** Готовый текст сообщения; нет — «хочу записаться на приём» (clinicWaLink) */
  waText?: string
  telegramUrl?: string | null
  phones?: string[] | null
  hours?: { days: string[]; start: string; end: string } | null
  /** Instagram клиники — https://instagram.com/<ник> (V304); нет — без иконки */
  instagram?: string | null
  /** карточка клиники в 2ГИС — иконка карты в подвале */
  mapUrl?: string | null
}

const writeLink = (info: ContactInfo, lang: Lang) => info.whatsapp && info.waText ? waLink(info.whatsapp, info.waText) : clinicWaLink(info.whatsapp, info.name, lang)

export const WaIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.6.3-.2.2-.8.8-.8 2s.8 2.3 1 2.5c.1.2 1.6 2.5 4 3.5 1.5.6 2 .7 2.8.6.4-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2l-.1-.2Z" /></svg>
)
export const TgIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M21.4 3.6 2.9 10.7c-1.3.5-1.2 1.2-.2 1.5l4.7 1.5 1.8 5.6c.2.6.4.8.9.8.4 0 .6-.2.9-.4l2.3-2.2 4.7 3.5c.9.5 1.5.2 1.7-.8l3.1-14.6c.3-1.3-.5-1.9-1.4-1.5ZM9.8 14.3l-.4 4-1.6-5 9.6-6.1-7.6 7.1Z" /></svg>
)
export const IgIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 2.2c3.2 0 3.6 0 4.8.1 1.2.1 1.8.2 2.2.4.6.2 1 .5 1.4.9.4.4.7.8.9 1.4.2.4.4 1 .4 2.2.1 1.3.1 1.6.1 4.8s0 3.6-.1 4.8c-.1 1.2-.2 1.8-.4 2.2-.2.6-.5 1-.9 1.4-.4.4-.8.7-1.4.9-.4.2-1 .4-2.2.4-1.3.1-1.6.1-4.8.1s-3.6 0-4.8-.1c-1.2-.1-1.8-.2-2.2-.4-.6-.2-1-.5-1.4-.9-.4-.4-.7-.8-.9-1.4-.2-.4-.4-1-.4-2.2C2.2 15.6 2.2 15.2 2.2 12s0-3.6.1-4.8c.1-1.2.2-1.8.4-2.2.2-.6.5-1 .9-1.4.4-.4.8-.7 1.4-.9.4-.2 1-.4 2.2-.4C8.4 2.2 8.8 2.2 12 2.2Zm0 1.8c-3.1 0-3.5 0-4.7.1-1.1.1-1.7.2-2.1.4-.5.2-.9.4-1.2.8-.4.4-.6.7-.8 1.2-.2.4-.3 1-.4 2.1C2.7 9.8 2.7 10.2 2.7 12s0 2.2.1 3.4c.1 1.1.2 1.7.4 2.1.2.5.4.9.8 1.2.4.4.7.6 1.2.8.4.2 1 .3 2.1.4 1.2.1 1.6.1 4.7.1s3.5 0 4.7-.1c1.1-.1 1.7-.2 2.1-.4.5-.2.9-.4 1.2-.8.4-.4.6-.7.8-1.2.2-.4.3-1 .4-2.1.1-1.2.1-1.6.1-4.7s0-3.5-.1-4.7c-.1-1.1-.2-1.7-.4-2.1-.2-.5-.4-.9-.8-1.2-.4-.4-.7-.6-1.2-.8-.4-.2-1-.3-2.1-.4C15.5 4 15.1 4 12 4Zm0 3.1a4.9 4.9 0 1 1 0 9.8 4.9 4.9 0 0 1 0-9.8Zm0 1.8a3.1 3.1 0 1 0 0 6.2 3.1 3.1 0 0 0 0-6.2Zm5.1-2.2a1.1 1.1 0 1 1 0 2.3 1.1 1.1 0 0 1 0-2.3Z" /></svg>
)
const MapIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z" /></svg>
)
const PhoneIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1l-2.3 2.2Z" /></svg>
)
const ChatIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12Z" /><path fill="currentColor" d="M8.5 12.5a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm3.5 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm3.5 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z" /></svg>
)

/**
 * Виджет «Связаться» в правом нижнем углу (владелец, 2026-12-02): «таблетка» с кружком клиники и подписью «Улыбка · Написать
 * нам»; нажатие — карточка с WhatsApp (готовый текст), Telegram (бот клиники), «Позвонить» и «Записаться онлайн». Каналы без
 * данных не показываем; нет ни одного — виджета нет. На телефоне — одна нижняя панель: слева «Записаться» (главная), справа
 * круглая кнопка связи. Ничего не сохраняет: только ссылки.
 */
export function ContactWidget({ info, lang, online, showBook, onBook }: {
  info: ContactInfo; lang: Lang; online: boolean; showBook: boolean; onBook: () => void
}) {
  const t = TEXTS[lang]
  const [open, setOpen] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const wa = writeLink(info, lang)
  const phone = info.phones?.[0] ?? null
  const hasContacts = Boolean(wa || info.telegramUrl || phone || info.instagram)
  useEffect(() => {
    if (!open) return
    card.current?.querySelector<HTMLElement>('a, button')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        toggle.current?.focus()
      }
    }
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node
      if (!card.current?.contains(target) && !toggle.current?.contains(target)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [open])
  if (!hasContacts && !online) return null
  const status = openText(openState(info.hours), lang) ?? t.usually
  const letter = brandInitial(info.name)
  return (
    <div className={`cs-dock${showBook && online ? ' with-book' : ''}${online ? '' : ' no-book'}`}>
      {online && (
        <button type="button" className={`btn primary cs-dock-book${showBook ? '' : ' hidden'}`} tabIndex={showBook ? 0 : -1}
          aria-hidden={!showBook} onClick={onBook}><LineIcon name="calendar" size={18} />{t.bookShort}</button>
      )}
      {hasContacts && <>
        {open && (
          <div className="cs-contact-card" role="dialog" aria-labelledby={titleId} ref={card}>
            <div className="cs-contact-head">
              <span className="cs-contact-avatar" aria-hidden="true">{letter}</span>
              <span><strong id={titleId}>{info.name}</strong><span className="hint small">{status}</span></span>
              <button type="button" className="cs-contact-close" aria-label={t.close} onClick={() => { setOpen(false); toggle.current?.focus() }}>×</button>
            </div>
            <div className="cs-contact-ways">
              {wa && <a className="cs-way wa" href={wa} target="_blank" rel="noopener noreferrer"><WaIcon />{t.whatsapp}</a>}
              {info.telegramUrl && <a className="cs-way tg" href={info.telegramUrl} target="_blank" rel="noopener noreferrer"><TgIcon />{t.telegram}</a>}
              {info.instagram && <a className="cs-way ig" href={info.instagram} target="_blank" rel="noopener noreferrer"><IgIcon />{t.instagram}</a>}
              {phone && <a className="cs-way call" href={`tel:+${phone}`}><PhoneIcon />{t.call} <span className="num nowrap">{formatPhone(phone)}</span></a>}
            </div>
            {online && <button type="button" className="btn primary cs-contact-book" onClick={() => { setOpen(false); onBook() }}><LineIcon name="calendar" size={18} />{t.book}</button>}
          </div>
        )}
        <button type="button" className="cs-contact-toggle" ref={toggle} aria-expanded={open} aria-haspopup="dialog"
          aria-label={`${t.contact}: ${info.name}`} onClick={() => setOpen(!open)}>
          <span className="cs-contact-avatar" aria-hidden="true">{letter}<span className="cs-contact-ping"><ChatIcon /></span></span>
          <span className="cs-contact-label" aria-hidden="true"><strong>{info.name}</strong><span>{t.write}</span></span>
        </button>
      </>}
    </div>
  )
}

/** Подвал клиники: название и слоган, адрес, телефон, часы, иконки связи; «Сайт работает на Tish» маленько. more — ссылка вместо каталога клиник. */
export function ClinicFooter({ info, slogan, address, lang, more }: { info: ContactInfo; slogan?: string | null; address?: string | null; lang: Lang; more?: { href: string; label: string } }) {
  const t = TEXTS[lang]
  const link = more ?? { href: '/clinics', label: t.catalog }
  const wa = writeLink(info, lang)
  const phone = info.phones?.[0]
  const hours = hoursLine(info.hours, lang)
  return (
    <footer className="cs-footer">
      <div className="cs-wrap cs-footer-grid">
        <div className="cs-footer-brand">
          <p className="cs-footer-name">{info.name}</p>
          {slogan && <p className="cs-footer-slogan">{slogan}</p>}
          {(wa || info.telegramUrl || info.instagram || info.mapUrl) && (
            <p className="cs-footer-icons">
              {info.instagram && <a href={info.instagram} target="_blank" rel="noopener noreferrer" aria-label={t.instagram}><IgIcon /></a>}
              {wa && <a href={wa} target="_blank" rel="noopener noreferrer" aria-label={t.whatsapp}><WaIcon /></a>}
              {info.telegramUrl && <a href={info.telegramUrl} target="_blank" rel="noopener noreferrer" aria-label={t.telegram}><TgIcon /></a>}
              {info.mapUrl && <a href={info.mapUrl} target="_blank" rel="noopener noreferrer" aria-label={t.map}><MapIcon /></a>}
            </p>
          )}
        </div>
        <ul className="cs-footer-facts">
          {address && <li className="cs-place"><LineIcon name="pin" size={16} />{address}</li>}
          {phone && <li className="cs-place"><LineIcon name="phone" size={16} /><a href={`tel:+${phone}`} className="num">{formatPhone(phone)}</a></li>}
          {hours && <li className="cs-place"><LineIcon name="clock" size={16} />{hours}</li>}
        </ul>
      </div>
      <div className="cs-wrap cs-footer-bottom">
        <span>© {new Date().getFullYear()} {info.name} · <a href={link.href}>{link.label}</a></span>
        <span className="cs-powered">{t.poweredBy} <a href="https://tish.kg" target="_blank" rel="noopener">Tish</a> · <a href="/privacy">{LEGAL_UI[lang].privacy}</a></span>
      </div>
    </footer>
  )
}
