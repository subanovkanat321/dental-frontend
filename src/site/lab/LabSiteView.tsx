import { useRef, useState, type ReactNode } from 'react'

import { signupLink } from '../../lib/brand'
import { cityName } from '../../lib/clinicSearch'
import { nameSize } from '../../lib/clinicSite'
import { keepLabInvite } from '../../lib/labInvite'
import { daysText, fromDays, fromSom, labAbout, labFastest, labFrom, labMakes, labSections, perText, type LabPrice, type LabSiteData } from '../../lib/labSite'
import { waLink } from '../../lib/phone'
import { plural } from '../../lib/plural'
import { formatPhone, somText } from '../../lib/time'
import { ClinicFooter, ContactWidget, IgIcon, WaIcon } from '../ClinicContact'
import { ClockIcon, PhoneLineIcon, PinIcon } from '../ClinicMap'
import type { LinkLang } from '../linkPage'
import { useActiveSection, useReveal, useVisible } from '../motion'
import { PhotoLightbox } from '../PhotoLightbox'
import { Band, SectionHead } from '../SiteBand'
import { SiteHeader } from '../SiteHeader'
import { BrandMark, NameText, SectionNav, WaGlyph } from '../SiteNav'
import { labExamples } from './labExamples'
import { siteText } from './labSiteTexts'
// Тот же вид, что у сайта клиники: шрифт заголовков, «стекло», разделы (clinicSite.css); своего у лаборатории немного
import '@fontsource/golos-text/cyrillic-700.css'
import '@fontsource/golos-text/latin-700.css'
import '../clinicSite.css'
import './labSite.css'

/** Сколько работ прайса видно сразу; остальные — по кнопке. */
const SHOWN = 12
/** Сколько работ назвать в «О лаборатории»: весь список — в прайсе ниже. */
const MAKES = 8
/** Мозаика фото; больше — «+N» на последнем. */
const MOSAIC = 8

const instagramUrl = (nick?: string | null) => nick ? `https://instagram.com/${nick}` : null

/** Шапка страницы: «на главную», язык, Instagram и WhatsApp. */
export function LabSiteHeader({ site, lang, children }: { site: LabSiteData; lang: LinkLang; children: ReactNode }) {
  const t = siteText(lang)
  const instagram = instagramUrl(site.instagram)
  return (
    <SiteHeader back={t('toTish')}>
      <span className="cs-header-right">
        {children}
        {instagram && <a className="cs-round ig" href={instagram} target="_blank" rel="noopener noreferrer" aria-label="Instagram"><IgIcon /></a>}
        <a className="cs-round wa" href={waLink(site.phone, t('waText', { name: site.name }))} target="_blank" rel="noopener noreferrer" aria-label={t('write')}><WaGlyph /></a>
      </span>
    </SiteHeader>
  )
}

/**
 * Сайт лаборатории — и открытая страница, и предпросмотр в кабинете (там header — полоска «так увидят клиники»). Раздела без данных
 * нет, цен не выдумываем. Своих фото нет — примеры работ, и названы они примерами ({@link labExamples}).
 */
export function LabSiteView({ site, lang, header }: { site: LabSiteData; lang: LinkLang; header: ReactNode }) {
  const t = siteText(lang)
  const page = useRef<HTMLElement>(null)
  const hero = useRef<HTMLElement>(null)
  const contacts = useRef<HTMLElement>(null)
  const heroVisible = useVisible(hero, true, true)
  const contactsVisible = useVisible(contacts, true)
  useReveal(page, true)
  const { prices, photos } = site
  const makes = labMakes(prices)
  const examples = photos.length > 0 ? [] : labExamples(prices, lang)
  const sections = ([
    [true, 'o-laboratorii', t('about')], [prices.length > 0, 'ceny', t('prices')], [photos.length > 0, 'foto', t('photos')], [examples.length > 0, 'foto', t('examples')], [true, 'kak', t('how')], [true, 'kontakty', t('contacts')],
  ] as [boolean, string, string][]).filter(([on]) => on).map(([, id, text]): [string, string] => [id, text])
  const active = useActiveSection(sections.map(([id]) => id), true)
  const waText = t('waText', { name: site.name })
  const wa = waLink(site.phone, waText)
  const city = site.city && cityName(site.city, lang)
  const from = labFrom(prices)
  const fastest = labFastest(prices)
  const facts = [
    prices.length > 1 && [String(prices.length), lang === 'ky' ? 'жумуштун түрү' : plural(prices.length, 'вид работ', 'вида работ', 'видов работ')],
    from != null && [fromSom(from, lang), t('perUnit')],
    fastest != null && [fromDays(fastest, lang), t('minDays')],
    [t('orders'), t('ordersHint')],
  ].filter((f) => f !== false)
  const instagram = instagramUrl(site.instagram)
  const contact = { name: site.name, whatsapp: site.phone, waText, phones: [site.phone], instagram }
  const actions = (
    <>
      <a className="btn primary" href={wa} target="_blank" rel="noopener noreferrer"><WaIcon />{t('write')}</a>
      <a className="btn" href={`tel:+${site.phone}`}>{t('call')}</a>
    </>
  )
  return (
    <main className="site-page clinic-site lab-site" ref={page}>
      <div className="cs-bg" aria-hidden="true"><i className="b1" /><i className="b2" /><i className="b3" /><i className="b4" /></div>
      <header className="cs-header">
        <div className="cs-wrap cs-header-row">{header}</div>
        <SectionNav sections={sections} label={t('sections')} active={heroVisible ? null : active} name={site.name} />
      </header>
      <section className="cs-hero" ref={hero} aria-labelledby="cs-name">
        <div className="cs-hero-glow" aria-hidden="true" />
        <div className="cs-wrap cs-hero-grid">
          <div className="cs-hero-intro cs-reveal">
            <p className="cs-kicker">{[t('kicker'), city].filter(Boolean).join(' · ')}</p>
            <div className={`cs-title size-${nameSize(site.name)}`}><BrandMark className="cs-monogram" name={site.name} /><h1 id="cs-name"><NameText name={site.name} /></h1></div>
            <p className="cs-slogan">{t('lead')}</p>
          </div>
          {photos[0] ? <div className="cs-hero-photo cs-glass cs-reveal"><img src={photos[0].url} alt={photos[0].caption ?? t('photoN', { n: 1 })} width={1200} height={900} fetchPriority="high" decoding="async" /></div>
            : <div className="cs-hero-photo ls-hero-model cs-reveal"><img src="/about/lab-model.webp" alt="" width={1200} height={962} fetchPriority="high" decoding="async" /></div>}
          <div className="cs-hero-more cs-reveal">
            <ul className="cs-facts">{facts.map(([value, label]) => <li key={label} className="cs-glass"><b className="num">{value}</b><span>{label}</span></li>)}</ul>
            <div className="cs-hero-actions">{actions}</div>
          </div>
        </div>
      </section>
      <Band id="o-laboratorii" labelledBy="ls-about">
        <SectionHead id="ls-about" title={t('about')} />
        <div className="ls-about cs-glass">
          <p className="cs-about-text">{site.about ?? labAbout({ city: site.city, prices: [] }, lang)}</p>
          {makes.length > 0 && (
            <div className="ls-makes">
              <h3>{t('make')}</h3>
              <ul>{makes.slice(0, MAKES).map((name) => <li key={name}>{name}</li>)}{makes.length > MAKES && <li><a href="#ceny">+{makes.length - MAKES}</a></li>}</ul>
            </div>
          )}
        </div>
      </Band>
      {prices.length > 0 && <Prices prices={prices} lang={lang} actions={<a className="btn primary cs-pill" href={wa} target="_blank" rel="noopener noreferrer">{t('write')}</a>} />}
      {photos.length > 0 && <Photos photos={photos} title={t('photos')} lang={lang} />}
      {examples.length > 0 && <Photos photos={examples} title={t('examples')} lead={t('examplesLead')} lang={lang} />}
      <Band id="kak" labelledBy="ls-how">
        <SectionHead id="ls-how" title={t('how')} />
        <ol className="cs-first-steps ls-steps">
          {([['step1', 'step1Hint'], ['step2', 'step2Hint'], ['step3', 'step3Hint']] as const).map(([title, hint], i) => (
            <li key={title} className="cs-glass"><span className="cs-step-n" aria-hidden="true">{i + 1}</span><strong>{t(title)}</strong><span>{t(hint)}</span></li>
          ))}
        </ol>
      </Band>
      <Band id="kontakty" labelledBy="ls-contacts" bandRef={contacts}>
        <div className="cs-contacts">
          <div className="cs-contacts-card cs-glass">
            <h2 id="ls-contacts">{t('contacts')}</h2>
            <ul className="cs-rows">
              {site.address && (
                <li><span className="cs-row-ico"><PinIcon /></span>
                  <div className="cs-row-main"><strong className="cs-address">{site.address}</strong>{city && <span className="cs-row-sub">{city}</span>}</div>
                  <a className="btn cs-route" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([site.city, site.address].filter(Boolean).join(', '))}`} target="_blank" rel="noopener noreferrer">{t('route')}</a></li>
              )}
              <li><span className="cs-row-ico"><PhoneLineIcon /></span>
                <div className="cs-row-main"><a className="cs-tel num nowrap" href={`tel:+${site.phone}`}>{formatPhone(site.phone)}</a><span className="cs-row-sub">{t('phone')}</span></div></li>
              {site.hours && <li><span className="cs-row-ico"><ClockIcon /></span><div className="cs-row-main"><strong>{site.hours}</strong><span className="cs-row-sub">{t('hours')}</span></div></li>}
            </ul>
            <div className="cs-contacts-cta">{actions}{instagram && <span className="cs-socials"><a className="cs-social ig" href={instagram} target="_blank" rel="noopener noreferrer" aria-label="Instagram"><IgIcon /></a></span>}</div>
          </div>
          <aside className="cs-contacts-card ls-join" aria-labelledby="ls-join">
            <h2 id="ls-join">{t('inTish')}</h2>
            <p>{t('inTishHint')}</p>
            <a className="btn" href="/#/lab" onClick={() => keepLabInvite({ code: site.code })}>{t('add')}</a>
            <p>{t('joinHint')} <a href={signupLink('lab')} onClick={() => keepLabInvite({ code: site.code })}>{t('join')}</a></p>
          </aside>
        </div>
      </Band>
      <ClinicFooter info={contact} address={site.address} lang={lang} more={{ href: '/l', label: t('forLabs') }} />
      {/* В первом экране и в «Контактах» кнопки связи свои — плавающая там только загораживает */}
      {!heroVisible && !contactsVisible && <ContactWidget info={contact} lang={lang} online={false} showBook={false} onBook={() => undefined} />}
    </main>
  )
}

/** Работы с ценами; titled — под заголовками разделов прайса, если лаборатория их завела. */
function PriceList({ prices, lang, titled = false }: { prices: LabPrice[]; lang: LinkLang; titled?: boolean }) {
  const t = siteText(lang)
  const sections = titled ? labSections(prices) : []
  if (sections.length > 1 || sections[0]?.name) {
    return sections.map(({ name, items }) => <div key={name ?? ''} className="cs-service-group"><h3>{name ?? t('otherWorks')}</h3><PriceList prices={items} lang={lang} /></div>)
  }
  return (
    <ul className="site-list site-services">
      {prices.map((p) => (
        <li key={p.name}><div className="cs-svc">
          <strong className="cs-svc-name">{p.name}</strong>
          <span className="cs-svc-meta">
            {p.days != null && <span className="cs-dur num">{daysText(p.days, lang)}</span>}
            <span className={p.priceSom == null ? 'cs-price none' : 'cs-price num'}>{p.priceSom == null ? t('byDeal') : somText(p.priceSom)}{p.priceSom != null && perText(p.per, lang) && <small className="price-unit hint">{perText(p.per, lang)}</small>}</span>
          </span>
        </div></li>
      ))}
    </ul>
  )
}

function Prices({ prices, lang, actions }: { prices: LabPrice[]; lang: LinkLang; actions: ReactNode }) {
  const t = siteText(lang)
  const [all, setAll] = useState(false)
  // Прайс — как его составила лаборатория: раздел за разделом
  const list = labSections(prices).flatMap((s) => s.items)
  return (
    <Band id="ceny" labelledBy="ls-prices" className="clinic-prices">
      <SectionHead id="ls-prices" title={t('prices')} />
      <div className="cs-prices-layout">
        <div className="cs-prices-main">
          <div className="cs-service-groups cs-glass"><PriceList prices={all ? list : list.slice(0, SHOWN)} lang={lang} titled /></div>
          {prices.length > SHOWN && <button type="button" className="btn cs-show-all" aria-expanded={all} onClick={() => setAll(!all)}>{all ? t('fold') : t('allWorks', { n: prices.length })}</button>}
        </div>
        <div className="cs-price-note cs-glass"><p>{t('priceNote')}</p>{actions}</div>
      </div>
    </Band>
  )
}

function Photos({ photos, title, lead, lang }: { photos: LabSiteData['photos']; title: string; lead?: string; lang: LinkLang }) {
  const t = siteText(lang)
  const [open, setOpen] = useState<number | null>(null)
  const shown = photos.slice(0, MOSAIC)
  const rest = photos.length - shown.length
  return (
    <Band id="foto" labelledBy="ls-photos">
      <SectionHead id="ls-photos" title={title} lead={lead} />
      <ul className={`cs-gallery n${shown.length}`}>
        {shown.map((p, i) => (
          <li key={p.id}>
            <button type="button" onClick={() => setOpen(i)} aria-label={`${p.caption ?? t('photoN', { n: i + 1 })} — ${t('openPhoto')}`}>
              <img src={p.url} alt="" loading="lazy" decoding="async" />
              {rest > 0 && i === shown.length - 1 && <span className="cs-gallery-more">+{rest}<span>{t('moreN')}</span></span>}
            </button>
            {p.caption && <span className="ls-caption" aria-hidden="true">{p.caption}</span>}
          </li>
        ))}
      </ul>
      {open != null && <PhotoLightbox photos={photos.map((p, i) => ({ ...p, caption: p.caption ?? t('photoN', { n: i + 1 }) }))} index={open} onIndex={setOpen} onClose={() => setOpen(null)} lang={lang} />}
    </Band>
  )
}
