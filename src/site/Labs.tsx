import { useEffect, type CSSProperties, type ReactNode } from 'react'

import { LAB_CABINET, LAB_SIGNUP, legalLine, TISH_INSTAGRAM_NAME } from '../lib/brand'
import { LOGO, LOGO_TOOTH } from '../lib/logo'
import { Marquee } from './aboutScenes'
import { Desktop, Phone } from './aboutFrames'
import { useAboutScroll } from './aboutScroll'
import { deskShot, phoneShot } from './aboutShots'
import { ClinicChatScene, StagesScene } from './labsScenes'
import { LABS, type LabsPartId, type LabsTexts } from './labsTexts'
import { LangSwitch } from './LangSwitch'
import { UI as LEGAL_UI } from './legal/labels'
import { useTilt } from './motion'
import { useTishContacts } from './tishContacts'
import { useSiteLang } from './web'
import './about.css'
import './labs.css'

/** Тире остаётся в конце строки: в крупном заголовке строка, начатая с «—», читается обрывком. */
const dashed = (title: string) => title.replace(/ — /g, '\u00a0— ')

/**
 * Страница для зуботехнических лабораторий (/labs, 2026-12-28). Владелец: «напиши про лабораторию тоже или сделай отдельную
 * страницу и сделай ссылку от главной и назад тоже». Построена как /about для клиник — те же стили и рамки снимков (about.css),
 * тексты ru/ky — labsTexts.ts. Главная кнопка — «Регистрация лаборатории» (/l?new=1): кабинет бесплатный, заявка не нужна.
 */
export function Labs() {
  const [lang, setLang] = useSiteLang()
  const t = LABS[lang]
  const { active, pastHero, atContacts } = useAboutScroll()
  const contacts = useTishContacts(t.waText)
  useEffect(() => { document.title = t.docTitle }, [t])
  const nav: [string, string][] = [['start', t.startNav], ['pains', t.painsNav], ...t.parts.map((p): [string, string] => [p.id, p.nav]),
    ['how', t.howNav], ['faq', t.faqNav], ['contacts', t.contactsNav]]
  const sticky = pastHero && !atContacts
  const whatsapp = <><span aria-hidden="true">💬</span> {t.whatsapp}</>
  return (
    <div className="about labs">
      <div className="about-progress" aria-hidden="true" />
      <header className="about-top">
        <a className="about-brand" href="/" aria-label={t.home}><img src={LOGO} alt="" width={32} height={32} /> Tish</a>
        <nav className="about-top-links" aria-label={t.nav}>
          <a href="/about">{t.forClinics}</a>
          <a href="#how">{t.howNav}</a>
          <a href="#faq">{t.faqNav}</a>
          <LangSwitch lang={lang} onChange={setLang} compact />
          <a className="about-btn small" href={LAB_CABINET}>{t.login}</a>
          <a className="about-btn primary small labs-top-join" href={LAB_SIGNUP}>{t.signup}</a>
        </nav>
      </header>

      <main>
        <section id="start" className="about-slide about-hero" aria-labelledby="labs-title">
          <div className="hero-bg" aria-hidden="true"><i /><i /><i /></div>
          <div className="hero-tooth" aria-hidden="true" />
          <div className="about-inner hero-grid">
            <div className="hero-copy" data-reveal>
              <p className="about-eyebrow pill"><span className="live-dot" aria-hidden="true" /> {t.eyebrow}</p>
              <h1 id="labs-title">{dashed(t.title[0])}<span className="about-hl">{t.title[1]}</span></h1>
              <p className="about-lead"><strong>{t.lead[0]}</strong>{t.lead[1]}</p>
              <div className="about-ctas">
                <a className="about-btn primary" href={LAB_SIGNUP}>{t.signup}</a>
                <a className="about-btn" href={LAB_CABINET}>{t.loginLong}</a>
              </div>
              <p className="about-note">{t.note}</p>
            </div>
            <HeroShots t={t} />
          </div>
          <a className="about-scroll" href="#pains" aria-label={t.painsNav}><span aria-hidden="true">↓</span></a>
        </section>

        <Marquee rows={t.rows} label={t.marquee} />

        <section id="pains" className="about-slide about-statement" aria-labelledby="labs-pains">
          <div className="about-inner narrow" data-reveal>
            <h2 id="labs-pains">{t.painsTitle}</h2>
            <ul className="about-pains">
              {t.pains.map(([ico, title, text]) => (
                <li key={title}><span className="ico" aria-hidden="true">{ico}</span><strong>{title}</strong><span>{text}</span></li>
              ))}
            </ul>
            <p className="about-lead"><strong>{t.painsLead[0]}</strong>{t.painsLead[1]}</p>
          </div>
        </section>

        {t.parts.map((p, i) => (
          <section key={p.id} id={p.id} className={`about-slide about-part${i % 2 ? ' flip' : ''}${TONE[p.id] ? ` tone-${TONE[p.id]}` : ''}`} aria-labelledby={`labs-${p.id}`}>
            <span className="part-ghost num" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
            <div className="about-inner part-grid">
              <div className="part-copy" data-reveal>
                <p className="about-eyebrow"><span className="num">{String(i + 1).padStart(2, '0')}</span> {p.eyebrow}</p>
                <h2 id={`labs-${p.id}`}>{dashed(p.title)}</h2>
                <p className="about-lead">{p.text}</p>
                <ul className="about-points">{p.points.map((x) => <li key={x}>{x}</li>)}</ul>
              </div>
              <div className="part-vis" data-reveal>
                {visual(p.id, p.shots, t)}
                {p.chip && <span className="part-chip" aria-hidden="true">{p.chip}</span>}
              </div>
            </div>
          </section>
        ))}

        <section id="how" className="about-slide about-statement" aria-labelledby="labs-how">
          <div className="about-inner narrow" data-reveal>
            <h2 id="labs-how">{t.how}</h2>
            <ol className="about-steps">
              {t.steps.map(([title, text], i) => (
                <li key={title}><span className="num" aria-hidden="true">{i + 1}</span><span><strong>{title}</strong>{' '}{text}</span></li>
              ))}
            </ol>
            <div className="about-ctas center">
              <a className="about-btn primary" href={LAB_SIGNUP}>{t.signup}</a>
              <a className="about-btn" href={contacts.whatsapp} target="_blank" rel="noopener noreferrer">{whatsapp}</a>
            </div>
          </div>
        </section>

        <section id="faq" className="about-slide about-statement" aria-labelledby="labs-faq">
          <div className="about-inner narrow" data-reveal>
            <h2 id="labs-faq">{t.faqTitle}</h2>
            <div className="about-faq">
              {t.faq.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
            </div>
          </div>
        </section>

        <section id="contacts" className="about-slide about-final" aria-labelledby="labs-final">
          <div className="final-bg" aria-hidden="true"><i /><i /></div>
          <div className="about-inner narrow" data-reveal>
            <h2 id="labs-final">{dashed(t.final[0])}<span className="about-hl">{t.final[1]}</span></h2>
            <p className="about-lead"><strong>{t.finalLead[0]}</strong>{t.finalLead[1]}</p>
            <div className="about-ctas center">
              <a className="about-btn primary big with-logo" href={LAB_SIGNUP}><img src={LOGO_TOOTH} alt="" width={26} height={37} />{t.signup}</a>
              <a className="about-btn big" href={LAB_CABINET}>{t.loginLong}</a>
              <a className="about-btn big" href={contacts.whatsapp} target="_blank" rel="noopener noreferrer">{whatsapp}</a>
            </div>
            <h3 className="about-contacts-title">{t.contacts}</h3>
            <ul className="about-contacts">
              <Contact ico="💬" label="WhatsApp" href={contacts.whatsapp} blank><strong className="num">{contacts.whatsappNumber}</strong></Contact>
              <Contact ico="✈️" label="Telegram" href={contacts.telegram} blank><strong>{contacts.telegramName}</strong></Contact>
              <Contact ico="📸" label="Instagram" href={contacts.instagram} blank><strong>{TISH_INSTAGRAM_NAME}</strong></Contact>
              <Contact ico="📞" label={t.phone} href={contacts.phone}><strong className="num">{contacts.phoneNumber}</strong></Contact>
            </ul>
            <p className="about-site labs-back"><span>{t.areClinic} <a href="/about">{t.toAbout} →</a></span><a href="/">← {t.toHome}</a></p>
          </div>
        </section>
      </main>

      <footer className="about-footer">
        <a href="/">{t.toHome}</a> · <a href="/about">{t.toAbout}</a> · <a href={LAB_CABINET}>{t.cabinet}</a> · <a href="/terms">{LEGAL_UI[lang].terms}</a> · <a href="/privacy">{LEGAL_UI[lang].privacy}</a>
        {' '}· © {new Date().getFullYear()} Tish
        <br /><span className="legal-entity">{legalLine()}</span>
      </footer>

      {/* Точки справа (компьютер): где я и переход к любому разделу */}
      <nav className="about-dots" aria-label={t.slides}>
        {nav.map(([id, label]) => (
          <a key={id} href={`#${id}`} aria-label={label} aria-current={active === id ? 'true' : undefined}><span>{label}</span></a>
        ))}
      </nav>

      {/* Телефон: кнопки всегда под пальцем — после первого экрана и до контактов */}
      <div className={`about-sticky${sticky ? ' shown' : ''}`} aria-hidden={!sticky}>
        <a className="about-btn" href={LAB_CABINET} tabIndex={sticky ? 0 : -1}>{t.login}</a>
        <a className="about-btn primary" href={LAB_SIGNUP} tabIndex={sticky ? 0 : -1}>{t.signup}</a>
      </div>
    </div>
  )
}

/** Фон раздела, как на /about: dark — тёмная полоса со скосом (главное — этапы), soft — мягко тонированный. */
const TONE: Partial<Record<LabsPartId, 'dark' | 'soft'>> = { stages: 'dark', clinics: 'soft', stock: 'soft', page: 'soft' }

/** Первый экран: кабинет на компьютере и телефон техника, вокруг — что Tish сделал сам. */
function HeroShots({ t }: { t: LabsTexts }) {
  const tilt = useTilt<HTMLDivElement>()
  return (
    <div ref={tilt} className="hero-stage">
      <div className="hero-glow" aria-hidden="true" />
      <div className="vis vis-duo hero-vis">
        <Desktop shot={deskShot('lab-home', t.heroAlt[0])} eager />
        <Phone shot={phoneShot('phone-lab-tasks', t.heroAlt[1])} eager />
      </div>
      <ul className="hero-chips" aria-hidden="true">
        {t.chips.map((x, i) => <li key={x} style={{ '--i': i } as CSSProperties}>{x}</li>)}
      </ul>
    </div>
  )
}

function visual(id: LabsPartId, alts: string[], t: LabsTexts): ReactNode {
  const alt = (i: number) => alts[i] ?? ''
  switch (id) {
    case 'orders': return <div className="vis vis-duo"><Desktop shot={deskShot('lab-board', alt(0))} /><Phone shot={phoneShot('phone-lab-new', alt(1))} /></div>
    case 'stages': return <div className="vis vis-chat"><StagesScene t={t.scene} /><Phone shot={phoneShot('phone-lab-stages', alt(0))} /></div>
    case 'tech': return (
      <div className="vis vis-phones">
        <Phone shot={phoneShot('phone-lab-free', alt(0))} /><Phone shot={phoneShot('phone-lab-task', alt(1))} /><Phone shot={phoneShot('phone-lab-earned', alt(2))} />
      </div>
    )
    case 'clinics': return <div className="vis vis-chat"><ClinicChatScene t={t.chat} /><Phone shot={phoneShot('phone-lab-client', alt(0))} /></div>
    case 'money': return <div className="vis vis-duo"><Desktop shot={deskShot('lab-money', alt(0))} /><Phone shot={phoneShot('phone-lab-debt', alt(1))} /></div>
    case 'stock': return <div className="vis vis-duo"><Desktop shot={deskShot('lab-reports', alt(0))} /><Phone shot={phoneShot('phone-lab-stock', alt(1))} /></div>
    case 'altron': return <div className="vis vis-duo"><Desktop shot={deskShot('lab-altron', alt(0))} /><Phone shot={phoneShot('phone-lab-altron', alt(1))} /></div>
    case 'page': return <div className="vis vis-duo"><Desktop shot={deskShot('lab-site', alt(0))} /><Phone shot={phoneShot('phone-lab-site', alt(1))} /></div>
  }
}

function Contact({ ico, label, href, blank, children }: { ico: string; label: string; href: string; blank?: boolean; children: ReactNode }) {
  return (
    <li><a href={href} {...(blank ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
      <span className="ico" aria-hidden="true">{ico}</span><span><small>{label}</small>{' '}{children}</span></a></li>
  )
}
