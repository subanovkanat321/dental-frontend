import { useEffect, useRef, useState, type RefObject } from 'react'

import type { Schemas } from '../api/client'
import { DoctorArt } from '../lib/DoctorArt'
import { Loading } from '../layout/Loading'
import { formatPhone, waLink } from '../lib/phone'
import { addDays, dateOf, timeOf, todayIn } from '../lib/time'
import { LangSwitch } from './LangSwitch'
import { RatingBadge, ReviewList } from './Reviews'
import { SiteHeader } from './SiteHeader'
import { doctorPath } from './doctorPath'
import { educationItems } from './doctorEducation'
import { servicePrice, withParam } from './doctorPrice'
import type { FreeWindow } from './FreeToday'
import { childrenBadge, openState, openText, siteColorSuffix } from '../lib/clinicSite'
import { languageName } from '../lib/doctorLanguages'
import './clinicSite.css'
import './doctorSite.css'
import { getJson, useSiteLang, type ClinicPage } from './web'

export type DoctorPage = Schemas['DoctorPagesPage']

const TEXTS = {
  ru: {
    back: 'Назад', loading: 'Загрузка…', error: 'Не удалось загрузить страницу — обновите её через минуту.',
    gone: 'Врач не найден — возможно, он больше не принимает в этой клинике.', toClinic: 'Все врачи клиники', toCatalog: 'Все клиники',
    book: 'Записаться к врачу', bookShort: 'Записаться', bookTg: 'Записаться в Telegram', experience: (n: number) => `Опыт ${n} ${years(n)}`,
    languages: 'Приём на языках', about: 'О враче', education: 'Образование и сертификаты', services: 'Услуги и цены', min: 'мин',
    from: (n: string) => `от ${n} сом`, free: 'бесплатно', noPrice: 'по консультации', clinic: 'Клиника', dentist: 'Стоматолог', methods: 'Методики',
    bookTitle: 'Запись к врачу', bookSub: 'Онлайн, без звонков — выберите время, останется имя и телефон.', nearest: 'Ближайшее свободное время',
    today: 'Сегодня', tomorrow: 'Завтра', clinicSite: 'Сайт клиники', whatsapp: 'Написать в WhatsApp', call: 'Позвонить',
    waText: (name: string) => `Здравствуйте! Хочу записаться к врачу ${name} 🦷`, bookService: 'Записаться на эту услугу',
    servicesHint: 'Нажмите на услугу — откроется запись к этому врачу.', descr: (n: string, s: string, c: string, where: string) =>
      `${n} — ${s.toLowerCase()} в клинике «${c}»${where ? `, ${where}` : ''}. Опыт, образование, услуги и цены, отзывы пациентов, онлайн-запись.`,
  },
  ky: {
    back: 'Артка', loading: 'Жүктөлүүдө…', error: 'Барак жүктөлгөн жок — бир мүнөттөн кийин жаңыртыңыз.',
    gone: 'Дарыгер табылган жок — балким, ал бул клиникада кабыл албай калган.', toClinic: 'Клиниканын бардык дарыгерлери', toCatalog: 'Бардык клиникалар',
    book: 'Дарыгерге жазылуу', bookShort: 'Жазылуу', bookTg: 'Telegram аркылуу жазылуу', experience: (n: number) => `Тажрыйбасы ${n} жыл`,
    languages: 'Кабыл алуу тилдери', about: 'Дарыгер жөнүндө', education: 'Билими жана сертификаттары', services: 'Кызматтар жана баалар', min: 'мүн.',
    from: (n: string) => `${n} сомдон баштап`, free: 'акысыз', noPrice: 'консультацияда', clinic: 'Клиника', dentist: 'Тиш дарыгери', methods: 'Ыкмалар',
    bookTitle: 'Дарыгерге жазылуу', bookSub: 'Онлайн, чалбай эле — убакытты тандаңыз, атыңыз жана телефонуңуз гана калат.', nearest: 'Жакынкы бош убакыт',
    today: 'Бүгүн', tomorrow: 'Эртең', clinicSite: 'Клиниканын сайты', whatsapp: 'WhatsApp’ка жазуу', call: 'Чалуу',
    waText: (name: string) => `Саламатсызбы! ${name} дарыгерге жазылгым келет 🦷`, bookService: 'Бул кызматка жазылуу',
    servicesHint: 'Кызматты басыңыз — ушул дарыгерге жазылуу ачылат.', descr: (n: string, s: string, c: string, where: string) =>
      `${n} — «${c}» клиникасында ${s.toLowerCase()}${where ? `, ${where}` : ''}. Тажрыйба, билим, кызматтар жана баалар, пикирлер, онлайн жазылуу.`,
  },
  en: {
    back: 'Back', loading: 'Loading…', error: 'Couldn’t load the page — please refresh in a minute.',
    gone: 'Dentist not found — they may no longer work at this clinic.', toClinic: 'All the clinic’s dentists', toCatalog: 'All clinics',
    book: 'Book with this dentist', bookShort: 'Book', bookTg: 'Book in Telegram', experience: (n: number) => `${n} ${n === 1 ? 'year' : 'years'} of experience`,
    languages: 'Languages', about: 'About the dentist', education: 'Education and certificates', services: 'Services and prices', min: 'min',
    from: (n: string) => `from ${n} som`, free: 'free', noPrice: 'after consultation', clinic: 'Clinic', dentist: 'Dentist', methods: 'Methods',
    bookTitle: 'Book with this dentist', bookSub: 'Online, no calls — choose a time, then just your name and phone.', nearest: 'Next free time',
    today: 'Today', tomorrow: 'Tomorrow', clinicSite: 'Clinic site', whatsapp: 'Message on WhatsApp', call: 'Call',
    // Сообщение в WhatsApp читает администратор клиники — по-русски
    waText: (name: string) => `Здравствуйте! Хочу записаться к врачу ${name} 🦷`, bookService: 'Book this service',
    servicesHint: 'Tap a service to book it with this dentist.', descr: (n: string, s: string, c: string, where: string) =>
      `${n} — ${s.toLowerCase()} at ${c}${where ? `, ${where}` : ''}. Experience, education, services and prices, patient reviews, online booking.`,
  },
}
type Texts = (typeof TEXTS)['ru']

function years(n: number): string {
  const mod100 = n % 100
  const mod10 = n % 10
  if (mod100 >= 11 && mod100 <= 14) return 'лет'
  return mod10 === 1 ? 'год' : mod10 >= 2 && mod10 <= 4 ? 'года' : 'лет'
}

/**
 * Страница врача /c/<код>/d/<id> (V282 бэкенда, DoctorPages) в оформлении сайта клиники (стекло, общий фон, цвет клиники).
 * Компьютер — две колонки до 1160px: слева первый экран врача (фото, имя, специализация, опыт, рейтинг, языки, клиника
 * ссылкой) и разделы «О враче», «Образование», «Услуги и цены», отзывы; справа липкая карточка записи (ближайшее свободное
 * время врача, «Записаться», WhatsApp и телефон клиники) и карточка клиники со ссылкой на её сайт. Телефон — одна колонка:
 * запись сразу после первого экрана и нижняя панель «Записаться» / «Сайт клиники». Раздела без данных нет. Без входа:
 * только то, что врач и клиника выложили для пациентов. Данные клиники (цвет, контакты, часы, разделы прайса) — из
 * /web/clinic, свободное время — из /web/free-today?code= (окна этого врача); не загрузились — страница без них.
 */
export function DoctorSite() {
  const [lang, setLang] = useSiteLang(true)
  const t = TEXTS[lang]
  const { code, id } = doctorPath()
  // Адрес не страницы врача — сразу «не найден», без запроса
  const [state, setState] = useState<{ page: DoctorPage | null; status: number } | null>(() => (code && id ? null : { page: null, status: 404 }))
  // undefined — данные клиники ещё грузятся: страницу не показываем, чтобы она не мигнула бирюзой у синей клиники
  const [clinic, setClinic] = useState<ClinicPage | null | undefined>(undefined)
  const [slots, setSlots] = useState<FreeWindow[]>([])
  useEffect(() => {
    if (!code || !id) return
    let cancelled = false
    void getJson<DoctorPage>(`/web/doctor?code=${encodeURIComponent(code)}&id=${id}`).then(({ data, status }) => { if (!cancelled) setState({ page: data, status }) })
    void getJson<ClinicPage>(`/web/clinic?code=${encodeURIComponent(code)}`).then(({ data }) => { if (!cancelled) setClinic(data) })
    void getJson<FreeWindow[]>(`/web/free-today?code=${encodeURIComponent(code)}`).then(({ data }) => {
      if (cancelled || !Array.isArray(data)) return
      setSlots(data.filter((w) => w.clinicCode === code && w.doctorId === id).sort((a, b) => a.startAt.localeCompare(b.startAt)).slice(0, 4))
    })
    return () => { cancelled = true }
  }, [code, id])
  const d = state?.page
  const bookRef = useRef<HTMLElement>(null)
  const dockShown = useDockShown(bookRef, Boolean(d))
  const where = d ? [d.city, d.address].filter(Boolean).join(', ') : ''
  useEffect(() => {
    if (!d) return
    // Как <title> от nginx (SeoController): поисковик видит одно и то же до и после JS
    document.title = `${d.fullName} — ${d.specialty ?? 'стоматолог'} в «${d.clinicName}» | Tish`
    document.querySelector('meta[name="description"]')?.setAttribute('content', TEXTS.ru.descr(d.fullName, d.specialty ?? 'стоматолог', d.clinicName, where))
  }, [d, where])
  const header = <SiteHeader back={t.back} home={code ? `/c/${code}` : undefined}><LangSwitch lang={lang} onChange={setLang} en /></SiteHeader>
  if (!state || (state.page && clinic === undefined)) return <main className="site-page">{header}<Loading className="site-message" text={t.loading} /></main>
  if (!d) {
    return (
      <main className="site-page">
        {header}
        <div className="site-message">
          <p>{state.status === 404 ? t.gone : t.error}</p>
          <p>{code && <a className="btn" href={`/c/${code}`}>{t.toClinic}</a>} <a className="btn" href="/clinics">{t.toCatalog}</a></p>
        </div>
      </main>
    )
  }
  const education = educationItems(d.education)
  const kids = childrenBadge(d.childrenFrom, lang)
  const groupOf = new Map((clinic?.services ?? []).filter((s) => s.group && s.group !== 'OTHER').map((s) => [s.name.trim().toLowerCase(), s.group!]))
  const serviceUrl = (name: string) => {
    if (!d.bookingUrl) return null
    const g = groupOf.get(name.trim().toLowerCase())
    return g ? withParam(d.bookingUrl, 'group', g) : d.bookingUrl
  }
  const bookHref = d.bookingUrl ?? d.telegramUrl ?? null
  return (
    <main className={`site-page clinic-site doctor-site${siteColorSuffix(clinic?.profile?.siteColor)}${bookHref ? ' with-dock' : ''}`}>
      <div className="cs-bg" aria-hidden="true"><i className="b1" /><i className="b2" /><i className="b3" /><i className="b4" /></div>
      <header className="cs-header"><div className="cs-wrap cs-header-row">{header}</div></header>
      <div className="cs-wrap ds-grid">
        <section className="ds-hero cs-glass" aria-labelledby="ds-name">
          <div className="ds-photo">
            {d.photoUrl ? <img src={d.photoUrl} alt={d.fullName} width={176} height={176} />
              : <DoctorArt doc={{ id: d.id, fullName: d.fullName, artGender: d.artGender }} />}
          </div>
          <div className="ds-hero-text">
            <a className="ds-clinic-link" href={d.clinicUrl}>{d.clinicName} <span aria-hidden="true">›</span></a>
            <h1 id="ds-name">{d.fullName}</h1>
            <p className="ds-specialty">{d.specialty ?? t.dentist}</p>
            <p className="ds-facts">
              {d.experienceYears != null && d.experienceYears > 0 && <span className="ds-fact">{t.experience(d.experienceYears)}</span>}
              <RatingBadge rating={d.rating} lang={lang} className="ds-fact" />
            </p>
            {(d.languages.length > 0 || kids) && (
              <p className="ds-badges">
                {d.languages.length > 0 && <span className="sr-only">{t.languages}: </span>}
                {d.languages.map((l) => <span key={l} className="ds-badge">{languageName(l, lang)}</span>)}
                {kids && <span className="ds-badge ok">{kids}</span>}
              </p>
            )}
            {(d.methods?.length ?? 0) > 0 && (
              <ul className="doctor-methods ds-methods" aria-label={t.methods}>{d.methods!.map((m) => <li key={m}>{m}</li>)}</ul>
            )}
            {d.about && <p className="ds-about">{d.about}</p>}
            {where && <p className="ds-where">📍 {where}</p>}
          </div>
        </section>

        <aside className="ds-side">
          <BookCard d={d} t={t} slots={slots} clinic={clinic ?? null} boxRef={bookRef} />
          <section className="ds-clinic cs-glass" aria-label={t.clinic}>
            <p className="ds-eyebrow">{t.clinic}</p>
            <a className="ds-clinic-name" href={d.clinicUrl}>{d.clinicName}</a>
            {where && <p className="ds-muted">📍 {where}</p>}
            {openText(openState(clinic?.hours), lang) && <p className="ds-muted">🕘 {openText(openState(clinic?.hours), lang)}</p>}
            <a className="btn ds-clinic-btn" href={d.clinicUrl}>{t.clinicSite} <span aria-hidden="true">→</span></a>
          </section>
        </aside>

        <div className="ds-body">
          {education.length > 0 && (
            <section className="ds-card cs-glass" aria-labelledby="ds-edu">
              <h2 id="ds-edu">{t.education}</h2>
              <ol className="ds-edu">
                {education.map((e, i) => (
                  <li key={i} className={e.years ? undefined : 'no-years'}>
                    {e.years && <span className="ds-edu-years num">{e.years}</span>}
                    <span className="ds-edu-text">{e.text}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}
          {d.services.length > 0 && (
            <section className="ds-card cs-glass" aria-labelledby="ds-svc">
              <h2 id="ds-svc">{t.services}</h2>
              {d.bookingUrl && <p className="ds-muted small">{t.servicesHint}</p>}
              <ul className="ds-services">
                {d.services.map((s) => {
                  const price = servicePrice(s.priceSom, t)
                  const href = serviceUrl(s.name)
                  const inner = (
                    <>
                      <span className="ds-svc-name">{s.name}</span>
                      <span className="ds-svc-meta">
                        <span className="ds-chip num">{s.durationMinutes} {t.min}</span>
                        <span className={`ds-price num${price.none ? ' none' : ''}`}>{price.text}</span>
                      </span>
                      {href && <span className="ds-svc-go" aria-hidden="true">›</span>}
                    </>
                  )
                  return (
                    <li key={s.name}>
                      {href ? <a className="ds-svc" href={href} title={t.bookService}>{inner}</a> : <div className="ds-svc">{inner}</div>}
                    </li>
                  )
                })}
              </ul>
            </section>
          )}
          <ReviewList reviews={d.reviews} rating={d.rating} lang={lang} showDoctor={false} />
        </div>
      </div>
      <footer className="site-footer ds-footer"><a href={d.clinicUrl}>{d.clinicName}</a> · <a href="/clinics">{t.toCatalog}</a></footer>
      {bookHref && (
        <div className={`ds-dock${dockShown ? '' : ' hidden'}`} aria-hidden={!dockShown || undefined}>
          <a className="btn primary" href={bookHref} tabIndex={dockShown ? undefined : -1} {...(d.bookingUrl ? {} : { target: '_blank', rel: 'noopener noreferrer' })}>🗓 {t.bookShort}</a>
          <a className="btn" href={d.clinicUrl} tabIndex={dockShown ? undefined : -1}>{t.clinicSite}</a>
        </div>
      )}
    </main>
  )
}

/** Липкая карточка записи: ближайшие окна врача (сразу на это время), «Записаться к врачу», Telegram, WhatsApp и звонок клиники. */
function BookCard({ d, t, slots, clinic, boxRef }: { d: DoctorPage; t: Texts; slots: FreeWindow[]; clinic: ClinicPage | null; boxRef: RefObject<HTMLElement | null> }) {
  const today = todayIn()
  const day = (at: string) => {
    const date = dateOf(at)
    return date === today ? t.today : date === addDays(today, 1) ? t.tomorrow : date.split('-').reverse().slice(0, 2).join('.')
  }
  const wa = clinic?.whatsapp ? waLink(clinic.whatsapp, t.waText(d.fullName)) : null
  const phone = clinic?.phones?.[0] ?? null
  const online = Boolean(d.bookingUrl)
  return (
    <section className="ds-book cs-glass" aria-labelledby="ds-book-title" ref={boxRef}>
      <h2 id="ds-book-title">{t.bookTitle}</h2>
      {online && <p className="ds-muted small">{t.bookSub}</p>}
      {online && slots.length > 0 && (
        <div className="ds-slots">
          <p className="ds-slots-label"><span className="cs-live" aria-hidden="true" />{t.nearest}</p>
          <ul>
            {slots.map((s) => (
              <li key={s.startAt}><a href={s.bookingUrl}><span>{day(s.startAt)}</span> <b className="num">{timeOf(s.startAt)}</b></a></li>
            ))}
          </ul>
        </div>
      )}
      <div className="ds-book-actions">
        {d.bookingUrl && <a className="btn primary" href={d.bookingUrl}>🗓 {t.book}</a>}
        {d.telegramUrl && <a className={d.bookingUrl ? 'btn' : 'btn primary'} href={d.telegramUrl} target="_blank" rel="noopener noreferrer">📲 {t.bookTg}</a>}
        {wa && <a className="btn" data-tone="wa" href={wa} target="_blank" rel="noopener noreferrer">{t.whatsapp}</a>}
        {phone && <a className="btn" href={`tel:+${phone}`}>{t.call} <span className="num nowrap">{formatPhone(phone)}</span></a>}
        {/* Телефон: путь на сайт клиники — рядом с «Записаться» (на компьютере карточка клиники стоит прямо под записью) */}
        <a className="btn ds-phone-only" href={d.clinicUrl}>{t.clinicSite} <span aria-hidden="true">→</span></a>
      </div>
    </section>
  )
}

/**
 * Нижняя панель на телефоне — только когда карточка записи ушла с экрана: иначе две одинаковые кнопки рядом. Без
 * IntersectionObserver (старый браузер) — панель видна всегда.
 */
function useDockShown(ref: RefObject<HTMLElement | null>, ready: boolean): boolean {
  const [shown, setShown] = useState(true)
  useEffect(() => {
    const el = ref.current
    if (!ready || !el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => setShown(!e?.isIntersecting), { threshold: 0.15 })
    io.observe(el)
    return () => io.disconnect()
  }, [ref, ready])
  return shown
}
