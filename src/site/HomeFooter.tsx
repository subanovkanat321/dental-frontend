import type { ReactNode } from 'react'

import { LineIcon } from '../layout/LineIcon'
import { LAB_CABINET, LAB_PAGE, LAB_SIGNUP, legalLine, localPhone, TISH_INSTAGRAM, TISH_INSTAGRAM_NAME, TISH_PHONE, TISH_TELEGRAM, TISH_WHATSAPP, tgHandle, tishWhatsapp } from '../lib/brand'
import { LOGO } from '../lib/logo'
import { homeSignupLink } from '../lib/referral'
import { InstagramIcon, TelegramIcon } from './homeIcons'
import { MY, type HomeTexts } from './homeTexts'
import { UI as LEGAL_UI } from './legal/labels'
import type { Links, SiteLang } from './web'

/** Подвал главной: пациентам, клиникам, лабораториям и сама связь с Tish. Новая страница сайта — и сюда, и в меню ≡ (HomeMenu). */
export function HomeFooter({ t, lang, links, signedIn }: { t: HomeTexts; lang: SiteLang; links: Links; signedIn?: () => void }) {
  return (
    <footer className="home-footer">
      <div className="home-wrap home-footer-grid">
        <div className="home-footer-brand">
          <span className="home-brand"><img src={LOGO} alt="" width={28} height={28} /><span>Tish</span></span>
          <span>{t.made} 🇰🇬</span>
          <span>{t.footerAbout}</span>
        </div>
        <nav aria-label={t.patients}>
          <strong>{t.patients}</strong>
          <a href="/clinics">{t.allClinics}</a>
          <a href="/prices">{t.prices}</a>
          {/* «Мои записи» вне Telegram — вход подтверждением в боте (ADR 0011 бэкенда) */}
          <a href="/my">{lang === 'en' ? 'My account (in Russian)' : MY[lang]}</a>
          <a href="#faq">{t.faqTitle}</a>
        </nav>
        {/* «Клиникам» и под ними «Лабораториям» — в одной колонке: пятая колонка на 768px не помещается */}
        <div className="home-footer-col">
          <nav aria-label={t.clinics}>
            <strong>{t.clinics}</strong>
            <a href="/about">{t.about}</a>
            <a href="/tour">{t.tour}</a>
            <a href="/guide">{t.guide}</a>
            <a href={homeSignupLink('home')}>{t.join}</a>
            {signedIn ? <button type="button" className="link" onClick={signedIn}>{t.openApp}</button> : <a href="/login">{t.login}</a>}
          </nav>
          <nav aria-label={t.labs}>
            <strong>{t.labs}</strong>
            <a href={LAB_PAGE}>{t.labAbout}</a>
            <a href={LAB_CABINET}>{t.labLogin}</a>
            <a href={LAB_SIGNUP}>{t.labSignup}</a>
          </nav>
        </div>
        <section className="home-contact" aria-labelledby="home-contact-title">
          <strong id="home-contact-title">{t.contact}</strong>
          <TishContacts t={t} links={links} />
        </section>
      </div>
      <div className="home-wrap home-legal">
        <span>© {new Date().getFullYear()} Tish</span>
        <a href="/privacy">{LEGAL_UI[lang].privacy}</a>
        <a href="/terms">{LEGAL_UI[lang].terms}</a>
        <a href="/articles">{t.articles}</a>
        <span className="legal-entity">{legalLine(lang)}</span>
      </div>
    </footer>
  )
}

/**
 * Связь с Tish (2026-12-04, владелец: «снизу нету данных меня»): не просто кнопки, а сами контакты — номер WhatsApp, «Позвонить» с
 * номером, Instagram и Telegram поддержки. Из «Сведений о платформе» (/web/links); пусто — адреса Tish по умолчанию (lib/brand.ts).
 */
function TishContacts({ t, links }: { t: HomeTexts; links: Links }) {
  const wa = links.supportWhatsapp || TISH_WHATSAPP
  const phone = links.supportPhone || TISH_PHONE
  const support = links.supportUrl || TISH_TELEGRAM
  const out = { target: '_blank', rel: 'noopener noreferrer' }
  const row = (icon: ReactNode, label: string, value: string, num = false) => (
    <>{icon}<span><small>{label}</small>{' '}<strong className={num ? 'num' : undefined}>{value}</strong></span></>
  )
  return (
    <ul className="home-contacts">
      <li><a href={tishWhatsapp(t.waText, wa)} {...out}>{row(<LineIcon name="whatsapp" size={18} />, 'WhatsApp', localPhone(wa), true)}</a></li>
      <li><a href={`tel:+${phone.replace(/\D/g, '')}`}>{row(<LineIcon name="phone" size={18} />, t.call, localPhone(phone), true)}</a></li>
      <li><a href={TISH_INSTAGRAM} {...out}>{row(<InstagramIcon />, 'Instagram', TISH_INSTAGRAM_NAME)}</a></li>
      <li><a href={support} {...out}>{row(<TelegramIcon />, t.tgSupport, tgHandle(support) ?? t.tgWrite)}</a></li>
    </ul>
  )
}
