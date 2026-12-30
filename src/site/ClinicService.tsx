import { lazy, Suspense, useEffect, useRef, useState } from 'react'

import { groupServices } from '../clinic/services'
import { Festive } from '../lib/Festive'
import { childrenBadge, clinicTitle, openState, openText, siteColorSuffix } from '../lib/clinicSite'
import { doctorsOfGroup, pageOfGroup, servicePage, serviceSlugFromPath, serviceTitle, type ServicePageInfo } from '../lib/servicePages'
import { LineIcon } from '../layout/LineIcon'
import { Loading } from '../layout/Loading'
import { ClinicFooter, ContactWidget, IgIcon } from './ClinicContact'
import { MorePanels } from './ClinicMore'
import { Band, SectionHead } from './ClinicSections'
import { LangSwitch } from './LangSwitch'
import { useReveal } from './motion'
import { EstimateDetails, PriceFootnote, UnitNote, type Estimate } from './PriceHonesty'
import { reviewDate } from './reviewText'
import { SiteHeader } from './SiteHeader'
import { clinicCode, getJson, useSiteLang, type ClinicPage, type SiteDoctor } from './web'
import { DoctorArt } from '../lib/DoctorArt'
import { waLink } from '../lib/phone'
import '@fontsource/golos-text/cyrillic-700.css'
import '@fontsource/golos-text/latin-700.css'
import './clinicSite.css'
import './clinicService.css'
import { tidyRole } from './tidyRole'

const WebBooking = lazy(() => import('./WebBooking'))


const TEXTS = {
  ru: {
    catalog: 'Клиники Tish', crumbs: 'Вы здесь', back: 'На сайт клиники', loading: 'Загрузка…',
    error: 'Не удалось загрузить страницу — обновите её через минуту.',
    book: 'Записаться онлайн', ask: 'Спросить в WhatsApp', askText: (what: string) => `Здравствуйте! Пишу с tish.kg. Хочу записаться: ${what}`,
    count: (n: number) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'услуга' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'услуги' : 'услуг'}`,
    from: (n: number) => `от ${new Intl.NumberFormat('ru-RU').format(n)} сом`, free: 'бесплатно', min: 'мин',
    doctorsN: (n: number) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'врач' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'врача' : 'врачей'}`,
    whenEyebrow: 'Когда нужно', when: 'Когда обращаются', howEyebrow: 'Как проходит', how: 'Как проходит приём',
    pricesEyebrow: 'Прайс клиники', prices: 'Цены', allPrices: 'Все цены клиники →', full: 'Сколько стоит всё лечение',
    fullSub: 'Цена в прайсе — за одну услугу. Лечение складывается из этапов — сложили цены клиники:',
    doctorsEyebrow: 'Кто принимает', doctors: 'Врачи', bookDoctor: 'Записаться к врачу', profile: 'Профиль', exp: (n: number) => `опыт ${n} ${n % 10 === 1 && n % 100 !== 11 ? 'год' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'года' : 'лет'}`,
    reviewsEyebrow: 'Отзывы', reviews: 'Что говорят пациенты', verified: 'Проверенный визит', doctor: 'Врач',
    formEyebrow: 'Онлайн-запись', form: 'Записаться', formSub: 'Выберите услугу, врача и время — набрать нужно только имя и телефон.',
    faqEyebrow: 'Вопросы', faq: 'Частые вопросы', other: 'Другие услуги клиники', otherAll: 'Подробно об услугах', useful: 'Полезно знать', lesson: 'Урок',
    article: 'Статья', note: 'Тексты на этой странице — общие сведения, а не диагноз. Точный план и цену врач назовёт после осмотра.',
    notFound: 'Такой услуги у клиники нет — вот её сайт.', toClinic: 'Открыть сайт клиники',
  },
  ky: {
    catalog: 'Tish клиникалары', crumbs: 'Сиз бул жердесиз', back: 'Клиниканын сайтына', loading: 'Жүктөлүүдө…',
    error: 'Барак жүктөлгөн жок — бир мүнөттөн кийин жаңыртыңыз.',
    book: 'Онлайн жазылуу', ask: 'WhatsApp’тан суроо', askText: (what: string) => `Саламатсызбы! tish.kg сайтынан жазып жатам. Жазылгым келет: ${what}`,
    count: (n: number) => `${n} кызмат`, from: (n: number) => `${new Intl.NumberFormat('ru-RU').format(n)} сомдон`, free: 'акысыз', min: 'мүн',
    doctorsN: (n: number) => `${n} дарыгер`,
    whenEyebrow: 'Качан керек', when: 'Качан кайрылышат', howEyebrow: 'Кантип өтөт', how: 'Кабыл алуу кантип өтөт',
    pricesEyebrow: 'Клиниканын прайсы', prices: 'Баалар', allPrices: 'Клиниканын бардык баалары →', full: 'Толук дарылоо канча турат',
    fullSub: 'Прайстагы баа — бир кызмат үчүн. Дарылоо бир нече этаптан турат — клиниканын бааларын кошуп чыктык:',
    doctorsEyebrow: 'Ким кабыл алат', doctors: 'Дарыгерлер', bookDoctor: 'Дарыгерге жазылуу', profile: 'Профиль', exp: (n: number) => `тажрыйбасы ${n} жыл`,
    reviewsEyebrow: 'Пикирлер', reviews: 'Бейтаптар эмне дейт', verified: 'Текшерилген кабыл алуу', doctor: 'Дарыгер',
    formEyebrow: 'Онлайн жазылуу', form: 'Жазылуу', formSub: 'Кызматты, дарыгерди жана убакытты тандаңыз — атыңызды жана телефонуңузду гана жазасыз.',
    faqEyebrow: 'Суроолор', faq: 'Көп берилүүчү суроолор', other: 'Клиниканын башка кызматтары', otherAll: 'Кызматтар тууралуу кененирээк', useful: 'Пайдалуу маалымат', lesson: 'Сабак',
    article: 'Макала', note: 'Бул барактагы тексттер — жалпы маалымат, диагноз эмес. Так планды жана бааны дарыгер кароодон кийин айтат.',
    notFound: 'Клиникада мындай кызмат жок — бул анын сайты.', toClinic: 'Клиниканын сайтын ачуу',
  },
  en: {
    catalog: 'Tish clinics', crumbs: 'You are here', back: 'To the clinic site', loading: 'Loading…',
    error: 'Couldn’t load the page — please refresh in a minute.',
    // Сообщение в WhatsApp читает администратор клиники — по-русски
    book: 'Book online', ask: 'Ask on WhatsApp', askText: (what: string) => `Здравствуйте! Пишу с tish.kg. Хочу записаться: ${what}`,
    count: (n: number) => `${n} ${n === 1 ? 'service' : 'services'}`,
    from: (n: number) => `from ${new Intl.NumberFormat('en-GB').format(n)} som`, free: 'free', min: 'min',
    doctorsN: (n: number) => `${n} ${n === 1 ? 'dentist' : 'dentists'}`,
    whenEyebrow: 'When you need it', when: 'When people come', howEyebrow: 'How it goes', how: 'How the visit goes',
    pricesEyebrow: 'Clinic price list', prices: 'Prices', allPrices: 'All clinic prices →', full: 'How much the whole treatment costs',
    fullSub: 'A price list item is for one service. Treatment has several stages — we added up the clinic’s prices:',
    doctorsEyebrow: 'Who sees you', doctors: 'Dentists', bookDoctor: 'Book with this dentist', profile: 'Profile', exp: (n: number) => `${n} ${n === 1 ? 'year' : 'years'} of experience`,
    reviewsEyebrow: 'Reviews', reviews: 'What patients say', verified: 'Verified visit', doctor: 'Dentist',
    formEyebrow: 'Online booking', form: 'Book', formSub: 'Choose a service, a dentist and a time — you only type your name and phone.',
    faqEyebrow: 'Questions', faq: 'Frequently asked questions', other: 'Other services at the clinic', otherAll: 'More about services', useful: 'Good to know', lesson: 'Lesson',
    article: 'Article', note: 'The texts on this page are general information, not a diagnosis. The dentist gives the exact plan and price after a check-up.',
    notFound: 'The clinic doesn’t offer this service — here is its site.', toClinic: 'Open the clinic site',
  },
}

/** Расчёт «всё лечение» (GET /web/prices/clinic/{code}) — к какому разделу относится. */
const ESTIMATE_OF: Partial<Record<ServicePageInfo['group'], string>> = {
  IMPLANTS: 'implant', PROSTHETICS: 'crown', THERAPY: 'canals', ORTHODONTICS: 'braces', SURGERY: 'wisdom',
}

/**
 * Страница услуги сайта клиники /c/<код>/u/<раздел> (идеи с сайта olio.kg, 2026-12-02): крошки, заголовок и вводный текст,
 * цифры раздела (услуг, цена «от», врачей), «Когда обращаются» и «Как проходит» (общие тексты Tish), цены раздела из прайса
 * клиники с расчётом «всё лечение», врачи этого раздела, отзывы о них, онлайн-запись сразу с этим разделом, вопросы,
 * «Другие услуги клиники» и «Полезно знать» (уроки /learn и статьи). Нет услуг раздела — на сайт клиники. Для поисковика —
 * title как в SSI-заголовке (SeoController) и FAQPage этой страницы.
 */
export function ClinicServicePage() {
  const [lang, setLang] = useSiteLang(true)
  const t = TEXTS[lang]
  const code = clinicCode()
  const info = servicePage(serviceSlugFromPath())
  const [state, setState] = useState<{ data: ClinicPage | null; failed: boolean }>({ data: null, failed: false })
  const [estimates, setEstimates] = useState<Estimate[]>([])
  const pageRef = useRef<HTMLElement>(null)
  const formRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!code) return
    void getJson<ClinicPage>(`/web/clinic?code=${encodeURIComponent(code)}`).then(({ status, data }) => {
      if (status === 404) window.location.replace('/clinics')
      else setState({ data, failed: !data })
    })
    void getJson<Estimate[]>(`/web/prices/clinic/${encodeURIComponent(code)}`).then(({ data }) => setEstimates(data ?? []))
  }, [code])
  const d = state.data
  const items = d && info ? d.services.filter((s) => (s.group ?? 'OTHER') === info.group) : []
  // Нет такой страницы или у клиники нет услуг раздела — на сайт клиники (ссылка устарела)
  useEffect(() => {
    if (d && code && (!info || !items.length)) window.location.replace(`/c/${code}`)
  }, [d, code, info, items.length])
  const pageTitle = d && info ? serviceTitle(info.title.ru, clinicTitle(d.name || 'Стоматология', d.city)) : null
  useEffect(() => {
    // Как <title> от nginx (SeoController.serviceTitle): поисковик видит одно и то же до и после JS
    if (pageTitle) document.title = pageTitle
  }, [pageTitle])
  useReveal(pageRef, Boolean(d))
  // Вопросы страницы — разметкой FAQPage в <head> (textContent, не HTML строкой); сменили язык — новые
  useEffect(() => {
    if (!info) return
    const el = document.createElement('script')
    el.type = 'application/ld+json'
    el.textContent = JSON.stringify({
      '@context': 'https://schema.org', '@type': 'FAQPage', inLanguage: lang,
      mainEntity: info.faq[lang].map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
    })
    document.head.appendChild(el)
    return () => el.remove()
  }, [info, lang])
  const langSwitch = <LangSwitch lang={lang} onChange={setLang} compact en />
  if (state.failed) return <main className="site-page"><SiteHeader back={t.catalog} home="/clinics">{langSwitch}</SiteHeader><p className="site-message">{t.error}</p></main>
  if (!d || !info || !items.length) return <main className="site-page"><SiteHeader back={t.catalog} home="/clinics">{langSwitch}</SiteHeader><Loading className="site-message" text={t.loading} /></main>
  const name = d.name || 'Стоматология'
  const home = `/c/${code}`
  const title = info.title[lang]
  const webBooking = Boolean(d.bookingUrl) && !d.settingUp
  const online = !d.settingUp && Boolean(d.bookingUrl || d.telegramUrl)
  const wa = d.whatsapp ? waLink(d.whatsapp, t.askText(title)) : null
  const prices = items.map((s) => s.priceSom).filter((n): n is number => n != null && n > 0)
  const doctors = doctorsOfGroup(d.doctors, info.group)
  const names = new Set(doctors.map((doc) => doc.fullName))
  const reviews = (d.reviews ?? []).filter((r) => r.doctorName && names.has(r.doctorName) && r.text).slice(0, 3)
  const estimate = estimates.find((e) => e.slug === ESTIMATE_OF[info.group])
  const others = groupServices(d.services).flatMap(({ group }) => (group !== info.group ? [pageOfGroup(group)].filter((p): p is ServicePageInfo => Boolean(p)) : []))
  const open = openText(openState(d.hours), lang)
  const isOpen = openState(d.hours)?.open
  const book = () => {
    const el = webBooking ? formRef.current : null
    if (el) el.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
    else window.location.href = `${home}?group=${info.group}#book`
  }
  const contact = { name, whatsapp: d.whatsapp, telegramUrl: d.settingUp ? null : d.telegramUrl, phones: d.phones, hours: d.hours, instagram: d.instagram, mapUrl: d.mapUrl }
  const bookDoctor = (doc: SiteDoctor) => (d.bookingUrl && !d.settingUp && doc.id != null ? `${home}?doctor=${doc.id}#book` : null)
  return (
    <main className={`site-page clinic-site clinic-service${siteColorSuffix(d.profile?.siteColor)}`} ref={pageRef}>
      {/* Новогоднее оформление с 1.12 по 10.01; руководитель может выключить для сайта клиники («О клинике») */}
      <Festive clinicOff={d.festiveOff} />
      <div className="cs-bg" aria-hidden="true"><i className="b1" /><i className="b2" /><i className="b3" /><i className="b4" /></div>
      <header className="cs-header">
        <div className="cs-wrap cs-header-row">
          <SiteHeader back={name} home={home}>
            <span className="cs-header-right">
              {langSwitch}
              {d.instagram && <a className="cs-round ig" href={d.instagram} target="_blank" rel="noopener noreferrer" aria-label="Instagram"><IgIcon /></a>}
            </span>
          </SiteHeader>
        </div>
      </header>
      <section className="csv-hero" aria-labelledby="csv-title">
        <div className="cs-wrap csv-hero-grid cs-reveal">
          <div className="csv-hero-copy">
            <nav className="csv-crumbs" aria-label={t.crumbs}>
              <a href="/clinics">{t.catalog}</a><span aria-hidden="true">›</span><a href={home}>{name}</a><span aria-hidden="true">›</span>
              <span aria-current="page">{title}</span>
            </nav>
            <h1 id="csv-title"><span className="csv-emoji" aria-hidden="true">{info.emoji}</span>{title}</h1>
            <p className="csv-intro">{info.intro[lang]}</p>
            <ul className="csv-facts">
              <li className="cs-glass"><b className="num">{prices.length ? t.from(Math.min(...prices)) : t.count(items.length)}</b><span>{prices.length ? t.count(items.length) : name}</span></li>
              {doctors.length > 0 && <li className="cs-glass"><b className="num">{t.doctorsN(doctors.length)}</b><span>{t.doctorsEyebrow.toLowerCase()}</span></li>}
              {open && <li className={`cs-glass csv-open ${isOpen ? 'is-open' : 'is-closed'}`}><b><span className="cs-open-dot" aria-hidden="true" />{open}</b>{d.address && <span className="cs-place"><LineIcon name="pin" size={16} />{d.address}</span>}</li>}
            </ul>
            <div className="csv-actions">
              {online && <button type="button" className="btn primary cs-pill" onClick={book}><LineIcon name="calendar" size={18} />{t.book}</button>}
              {wa && <a className="btn cs-pill" data-tone="wa" href={wa} target="_blank" rel="noopener noreferrer"><LineIcon name="whatsapp" size={18} />{t.ask}</a>}
            </div>
          </div>
          {doctors.some((doc) => doc.photoUrl) && (
            <div className="csv-hero-faces" aria-hidden="true">
              {doctors.filter((doc) => doc.photoUrl).slice(0, 3).map((doc, i) => (
                <img key={doc.id ?? doc.fullName} className={`cs-glass f${i}`} src={doc.photoUrl!} alt="" width={240} height={300} loading="eager" decoding="async" />
              ))}
            </div>
          )}
        </div>
      </section>

      <Band labelledBy="csv-when-title">
        <div className="csv-two">
          <section aria-labelledby="csv-when-title">
            <SectionHead id="csv-when-title" eyebrow={t.whenEyebrow} title={t.when} />
            <ul className="csv-checks">{info.when[lang].map((w) => <li key={w} className="cs-glass"><span className="csv-check" aria-hidden="true">✓</span>{w}</li>)}</ul>
          </section>
          <section aria-labelledby="csv-how-title">
            <SectionHead id="csv-how-title" eyebrow={t.howEyebrow} title={t.how} />
            <ol className="csv-steps">{info.steps[lang].map((s, i) => <li key={s} className="cs-glass"><span className="csv-step-n num" aria-hidden="true">{i + 1}</span>{s}</li>)}</ol>
          </section>
        </div>
      </Band>

      <Band labelledBy="csv-prices-title" narrow>
        <SectionHead id="csv-prices-title" eyebrow={`${t.pricesEyebrow} · ${t.count(items.length)}`} title={`${t.prices}: ${title.toLowerCase()}`} />
        <div className="cs-service-groups cs-glass">
          <ul className="site-list site-services">
            {items.map((s) => (
              <li key={s.name}><span><strong>{s.name}</strong><span className="hint"> ⏱ {s.durationMinutes} {t.min}</span></span>
                <span className="site-price">{s.priceSom != null && <><b className="nowrap">{s.priceSom === 0 ? t.free : t.from(s.priceSom)}</b><UnitNote unit={s.unit} block /></>}</span></li>
            ))}
          </ul>
        </div>
        <div className="cs-price-note cs-glass"><PriceFootnote lang={lang} /><a className="btn cs-pill" href={`${home}#ceny`}>{t.allPrices}</a></div>
        {estimate && (
          <section className="clinic-full-prices" aria-labelledby="csv-full-title">
            <details open>
              <summary><span className="cs-full-icon" aria-hidden="true">🧾</span><span><h3 id="csv-full-title">{t.full}</h3></span></summary>
              <div className="cs-full-body"><p className="hint">{t.fullSub}</p><div className="clinic-estimate"><EstimateDetails estimate={estimate} lang={lang} title /></div></div>
            </details>
          </section>
        )}
      </Band>

      {doctors.length > 0 && (
        <Band labelledBy="csv-doctors-title">
          <SectionHead id="csv-doctors-title" eyebrow={t.doctorsEyebrow} title={t.doctors} />
          <ul className="csv-doctors">
            {doctors.map((doc) => {
              const kids = childrenBadge(doc.childrenFrom, lang)
              const href = bookDoctor(doc)
              return (
                <li key={doc.id ?? doc.fullName} className="csv-doctor cs-glass">
                  {doc.photoUrl ? <img src={doc.photoUrl} alt="" width={96} height={96} loading="lazy" decoding="async" />
                    : <DoctorArt doc={doc} className="csv-doctor-art" />}
                  <div>
                    <h3>{doc.pageUrl ? <a href={doc.pageUrl}>{doc.fullName}</a> : doc.fullName}</h3>
                    {tidyRole(doc.specialty) && <p className="cs-doctor-role">{tidyRole(doc.specialty)}</p>}
                    <p className="hint small">{[doc.experienceYears ? t.exp(doc.experienceYears) : null, kids].filter(Boolean).join(' · ')}</p>
                    <div className="csv-doctor-actions">
                      {href && <a className="btn primary small" href={href}>{t.bookDoctor}</a>}
                      {doc.pageUrl && <a className="btn small" href={doc.pageUrl}>{t.profile} ›</a>}
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        </Band>
      )}

      {reviews.length > 0 && (
        <Band labelledBy="csv-reviews-title">
          <SectionHead id="csv-reviews-title" eyebrow={t.reviewsEyebrow} title={t.reviews} />
          <ul className="csv-reviews">
            {reviews.map((r, i) => (
              <li key={`${r.visitedOn}-${i}`} className="cs-review">
                <div className="cs-review-top"><span className="cs-review-avatar" aria-hidden="true">{r.author.charAt(0)}</span>
                  <span><strong>{r.author}</strong><span className="hint small">{reviewDate(r.visitedOn, lang)}</span></span></div>
                <span className="site-review-stars" role="img" aria-label={`${r.rating} / 5`}>{'★'.repeat(r.rating)}<span className="off">{'★'.repeat(5 - r.rating)}</span></span>
                <p className="cs-review-text">{r.text}</p>
                <p className="cs-review-meta"><span className="site-badge ok">✓ {t.verified}</span><span className="hint small">{t.doctor}: {r.doctorName}</span></p>
              </li>
            ))}
          </ul>
        </Band>
      )}

      {webBooking && (
        <Band labelledBy="csv-form-title" narrow bandRef={formRef}>
          <SectionHead id="csv-form-title" eyebrow={t.formEyebrow} title={`${t.form}: ${title.toLowerCase()}`} lead={t.formSub} />
          <div className="cs-form cs-glass csv-form" id="forma">
            <div className="cs-form-body">
              <Suspense fallback={<Loading className="site-message" text={t.loading} />}>
                <WebBooking code={code} lang={lang} embedded group={info.group} />
              </Suspense>
            </div>
          </div>
        </Band>
      )}

      <Band labelledBy="csv-faq-title" narrow>
        <SectionHead id="csv-faq-title" eyebrow={t.faqEyebrow} title={t.faq} />
        <div className="cs-faq">
          {info.faq[lang].map(([q, a]) => <details key={q} className="cs-glass"><summary>{q}</summary><div className="cs-faq-a"><p>{a}</p></div></details>)}
        </div>
        <p className="hint small csv-note">{t.note}</p>
      </Band>

      <Band labelledBy="csv-more-title">
        <h2 id="csv-more-title" className="sr-only">{t.other}</h2>
        <MorePanels code={code ?? ''} lang={lang} others={others} info={info} />
      </Band>

      <ClinicFooter info={contact} address={d.address} lang={lang} />
      <ContactWidget info={contact} lang={lang} online={online} showBook onBook={book} />
    </main>
  )
}

