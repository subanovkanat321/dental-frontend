import { lazy, Suspense, useEffect, useRef, useState, type MouseEvent, type RefObject } from 'react'

import type { Schemas } from '../api/client'
import { LineIcon } from '../layout/LineIcon'
import { DoctorArt } from '../lib/DoctorArt'
import { Loading } from '../layout/Loading'
import { formatPhone, waLink } from '../lib/phone'
import { addDays, dateOf, timeOf, todayIn } from '../lib/time'
import { LangSwitch } from './LangSwitch'
import { RatingBadge, ReviewList } from './Reviews'
import { SiteHeader } from './SiteHeader'
import { doctorPath } from './doctorPath'
import { educationItems } from './doctorEducation'
import { servicePrice } from './doctorPrice'
import { UnitNote } from './PriceHonesty'
import { BeforeAfterSlider } from './BeforeAfterSlider'
import type { FreeWindow } from './FreeToday'
import { childrenBadge, openState, openText, quoted, siteColorSuffix } from '../lib/clinicSite'
import { languageName } from '../lib/doctorLanguages'
import { withCity } from '../lib/clinicSearch'
import './clinicSite.css'
import { DoctorAwards } from './ClinicAwards'
import './doctorSite.css'
import { channelSlug, getJson, referralCode, useSiteLang, withChannel, type ClinicPage } from './web'
import { doctorAbout } from '../lib/doctorAbout'
import { tidyRole } from './tidyRole'

// Запись к врачу — тем же мастером, что на сайте клиники (WebBooking), отдельным чанком: нужна только тем, кто нажал
const WebBooking = lazy(() => import('./WebBooking'))

export type DoctorPage = Schemas['DoctorPagesPage']

const TEXTS = {
  ru: {
    back: 'Назад', loading: 'Загрузка…', error: 'Не удалось загрузить страницу — обновите её через минуту.',
    gone: 'Врач не найден — возможно, он больше не принимает в этой клинике.', toClinic: 'Все врачи клиники', toCatalog: 'Все клиники',
    book: 'Записаться к врачу', bookShort: 'Записаться', bookTg: 'Записаться в Telegram', bookSite: 'Записаться на сайте клиники', experience: (n: number) => `Опыт ${n} ${years(n)}`,
    languages: 'Приём на языках', about: 'О враче', education: 'Образование и сертификаты', services: 'Услуги и цены', min: 'мин',
    from: (n: string) => `от ${n} сом`, free: 'бесплатно', noPrice: 'по консультации', clinic: 'Клиника', dentist: 'Стоматолог', methods: 'Методики',
    bookTitle: 'Запись к врачу', bookSub: 'Онлайн, без звонков — выберите время, останется имя и телефон.', nearest: 'Ближайшее свободное время',
    today: 'Сегодня', tomorrow: 'Завтра', clinicSite: 'Сайт клиники', whatsapp: 'Написать в WhatsApp', call: 'Позвонить',
    waText: (name: string) => `Здравствуйте! Пишу с tish.kg. Хочу записаться к врачу ${name} 🦷`, bookService: 'Записаться на эту услугу',
    servicesHint: 'Нажмите на услугу — откроется запись к этому врачу.', works: 'Работы врача: до и после',
    worksNote: 'Фото опубликованы с письменного согласия пациентов, без имён.',
    proofYears: (n: number) => `${n} ${years(n)} опыта`, proofVisits: 'приёмов в Tish', proofPatients: 'пациентов', proofLabel: 'Врач в цифрах', workAlt: (n: number) => `Работа ${n}: до и после лечения`, descr: (n: string, s: string, c: string, where: string) =>
      `${n} — ${s.toLowerCase()} в клинике ${quoted(c)}${where ? `, ${where}` : ''}. Опыт, образование, услуги и цены, отзывы пациентов, онлайн-запись.`,
  },
  ky: {
    back: 'Артка', loading: 'Жүктөлүүдө…', error: 'Барак жүктөлгөн жок — бир мүнөттөн кийин жаңыртыңыз.',
    gone: 'Дарыгер табылган жок — балким, ал бул клиникада кабыл албай калган.', toClinic: 'Клиниканын бардык дарыгерлери', toCatalog: 'Бардык клиникалар',
    book: 'Дарыгерге жазылуу', bookShort: 'Жазылуу', bookTg: 'Telegram аркылуу жазылуу', bookSite: 'Клиниканын сайтында жазылуу', experience: (n: number) => `Тажрыйбасы ${n} жыл`,
    languages: 'Кабыл алуу тилдери', about: 'Дарыгер жөнүндө', education: 'Билими жана сертификаттары', services: 'Кызматтар жана баалар', min: 'мүн.',
    from: (n: string) => `${n} сомдон баштап`, free: 'акысыз', noPrice: 'консультацияда', clinic: 'Клиника', dentist: 'Тиш дарыгери', methods: 'Ыкмалар',
    bookTitle: 'Дарыгерге жазылуу', bookSub: 'Онлайн, чалбай эле — убакытты тандаңыз, атыңыз жана телефонуңуз гана калат.', nearest: 'Жакынкы бош убакыт',
    today: 'Бүгүн', tomorrow: 'Эртең', clinicSite: 'Клиниканын сайты', whatsapp: 'WhatsApp’ка жазуу', call: 'Чалуу',
    waText: (name: string) => `Саламатсызбы! tish.kg сайтынан жазып жатам. ${name} дарыгерге жазылгым келет 🦷`, bookService: 'Бул кызматка жазылуу',
    servicesHint: 'Кызматты басыңыз — ушул дарыгерге жазылуу ачылат.', works: 'Дарыгердин иштери: чейин жана кийин',
    worksNote: 'Сүрөттөр бейтаптардын жазуу жүзүндөгү макулдугу менен, аттарысыз жарыяланган.',
    proofYears: (n: number) => `${n} жыл тажрыйба`, proofVisits: 'Tish’теги кабыл алуу', proofPatients: 'бейтап', proofLabel: 'Дарыгер сандарда', workAlt: (n: number) => `${n}-иш: дарылоого чейин жана кийин`, descr: (n: string, s: string, c: string, where: string) =>
      `${n} — ${quoted(c)} клиникасында ${s.toLowerCase()}${where ? `, ${where}` : ''}. Тажрыйба, билим, кызматтар жана баалар, пикирлер, онлайн жазылуу.`,
  },
  en: {
    back: 'Back', loading: 'Loading…', error: 'Couldn’t load the page — please refresh in a minute.',
    gone: 'Dentist not found — they may no longer work at this clinic.', toClinic: 'All the clinic’s dentists', toCatalog: 'All clinics',
    book: 'Book with this dentist', bookShort: 'Book', bookTg: 'Book in Telegram', bookSite: 'Book on the clinic’s site', experience: (n: number) => `${n} ${n === 1 ? 'year' : 'years'} of experience`,
    languages: 'Languages', about: 'About the dentist', education: 'Education and certificates', services: 'Services and prices', min: 'min',
    from: (n: string) => `from ${n} som`, free: 'free', noPrice: 'after consultation', clinic: 'Clinic', dentist: 'Dentist', methods: 'Methods',
    bookTitle: 'Book with this dentist', bookSub: 'Online, no calls — choose a time, then just your name and phone.', nearest: 'Next free time',
    today: 'Today', tomorrow: 'Tomorrow', clinicSite: 'Clinic site', whatsapp: 'Message on WhatsApp', call: 'Call',
    // Сообщение в WhatsApp читает администратор клиники — по-русски
    waText: (name: string) => `Здравствуйте! Пишу с tish.kg. Хочу записаться к врачу ${name} 🦷`, bookService: 'Book this service',
    servicesHint: 'Tap a service to book it with this dentist.', works: 'Before and after',
    worksNote: 'Published with patients’ written consent, without names.',
    proofYears: (n: number) => `${n} ${n === 1 ? 'year' : 'years'} of experience`, proofVisits: 'visits in Tish', proofPatients: 'patients', proofLabel: 'In numbers', workAlt: (n: number) => `Case ${n}: before and after treatment`, descr: (n: string, s: string, c: string, where: string) =>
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
 * время врача, «Записаться», WhatsApp и телефон клиники) и карточка клиники с маленькой ссылкой на её сайт. Телефон — одна
 * колонка: запись сразу после первого экрана и нижняя панель «Записаться к врачу». Раздела без данных нет. Без входа:
 * только то, что врач и клиника выложили для пациентов. Данные клиники (цвет, контакты, часы, разделы прайса) — из
 * /web/clinic, свободное время — из /web/free-today?code= (окна этого врача); не загрузились — страница без них.
 * Это и личная ссылка врача («Моя ссылка для записи», ?from=doctor): запись отсюда — только к нему, прямо на этой странице
 * (#book, WebBooking с lockDoctor: без шага «Врач» и других врачей), бот — его ссылкой start=d_<код>_<id>; списка коллег нет.
 */
export function DoctorSite() {
  const [lang, setLang] = useSiteLang(true)
  const [booking, openBooking, closeBooking] = useDoctorBooking()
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
  // «Бишкек, пр. Чуй 100» уже с городом — без «Бишкек, Бишкек, …»
  const where = d ? withCity(d.address, d.city) : ''
  useEffect(() => {
    if (!d) return
    // Как <title> от nginx (SeoController): поисковик видит одно и то же до и после JS
    document.title = `${d.fullName} — ${tidyRole(d.specialty) ?? 'стоматолог'} в ${quoted(d.clinicName)} | Tish`
    document.querySelector('meta[name="description"]')?.setAttribute('content', TEXTS.ru.descr(d.fullName, tidyRole(d.specialty) ?? 'стоматолог', d.clinicName, where))
  }, [d, where])
  const header = <SiteHeader back={t.back} home={code ? `/c/${code}` : undefined}><LangSwitch lang={lang} onChange={setLang} compact en /></SiteHeader>
  // Раскладка готовой страницы (clinic-site doctor-site): иначе шапка прыгала из узкой колонки к краям (CLS 0,3)
  if (!state || (state.page && clinic === undefined)) return <main className="site-page clinic-site doctor-site"><header className="cs-header"><div className="cs-wrap cs-header-row">{header}</div></header><Loading className="site-message" text={t.loading} /></main>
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
  if (booking && d.bookingUrl) {
    // Запись только к этому врачу: шага «Врач» нет, врач сверху мастера; «Закрыть» и «Назад» браузера — снова его страница
    return (
      <main className={`site-page doctor-book${siteColorSuffix(clinic?.profile?.siteColor)}`}>
        {header}
        <Suspense fallback={<Loading className="site-message" text={t.loading} />}>
          <WebBooking code={code} lang={lang} onClose={closeBooking} lockDoctor={d.id} />
        </Suspense>
      </main>
    )
  }
  const education = educationItems(d.education)
  const exp = d.experienceYears ?? 0
  const proof = d.proofVisits != null || d.proofPatients != null
  const kids = childrenBadge(d.childrenFrom, lang)
  const groupOf = new Map((clinic?.services ?? []).filter((s) => s.group && s.group !== 'OTHER').map((s) => [s.name.trim().toLowerCase(), s.group!]))
  const serviceUrl = (name: string) => {
    if (!d.bookingUrl) return null
    const g = groupOf.get(name.trim().toLowerCase())
    return bookingHref(g ? { group: g } : {})
  }
  // Бот — личной ссылкой врача (start=d_<код>_<id>) с меткой канала из адреса страницы (?from=doctor — «По ссылке врача»)
  const telegramUrl = withChannel(d.telegramUrl, channelSlug())
  const webHref = d.bookingUrl ? bookingHref() : null
  // Запись на своём сайте клиники (V439) — тогда ни формы, ни бота Tish
  const bookHref = webHref ?? telegramUrl ?? d.ownBookingUrl ?? null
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
            <p className="ds-specialty">{tidyRole(d.specialty) ?? t.dentist}</p>
            {/* «Врач в цифрах» (2026-12-14): опыт, «150+ приёмов в Tish», «70+ пациентов» — числа сервер округляет вниз и
                отдаёт только от порога (у новенького их нет — тогда опыт, как раньше, пилюлей) */}
            {proof ? (
              <ul className="ds-proof" aria-label={t.proofLabel}>
                {exp > 0 && <li><b className="num">{exp}</b><span>{t.proofYears(exp).replace(/^\d+ /, '')}</span></li>}
                {d.proofVisits != null && <li><b className="num">{d.proofVisits}+</b><span>{t.proofVisits}</span></li>}
                {d.proofPatients != null && <li><b className="num">{d.proofPatients}+</b><span>{t.proofPatients}</span></li>}
              </ul>
            ) : null}
            <p className="ds-facts">
              {!proof && exp > 0 && <span className="ds-fact">{t.experience(exp)}</span>}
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
            {/* Пусто — стандартный текст «О враче» из его профиля (как «О клинике»), 2026-12-08 */}
            <p className="ds-about">{doctorAbout(d.about, d, lang)}</p>
            {where && <p className="ds-where cs-place"><LineIcon name="pin" size={16} />{where}</p>}
          </div>
        </section>

        <aside className="ds-side">
          <BookCard d={d} t={t} slots={slots} clinic={clinic ?? null} boxRef={bookRef} webHref={webHref} telegramUrl={telegramUrl} onBook={openBooking} />
          {/* Страница врача — про него: других врачей клиники здесь нет, сайт клиники — маленькой ссылкой */}
          <section className="ds-clinic cs-glass" aria-label={t.clinic}>
            <p className="ds-eyebrow">{t.clinic}</p>
            <p className="ds-clinic-name">{d.clinicName}</p>
            {where && <p className="ds-muted cs-place"><LineIcon name="pin" size={16} />{where}</p>}
            {openText(openState(clinic?.hours), lang) && <p className="ds-muted cs-place"><LineIcon name="clock" size={16} />{openText(openState(clinic?.hours), lang)}</p>}
            <a className="ds-clinic-small" href={d.clinicUrl}>{t.clinicSite} <span aria-hidden="true">›</span></a>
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
                        <span className={`ds-price num${price.none ? ' none' : ''}`}>{price.text}{!price.none && <UnitNote unit={s.unit} block />}</span>
                      </span>
                      {href && <span className="ds-svc-go" aria-hidden="true">›</span>}
                    </>
                  )
                  return (
                    <li key={s.name}>
                      {href ? <a className="ds-svc" href={href} title={t.bookService} onClick={openBooking}>{inner}</a> : <div className="ds-svc">{inner}</div>}
                    </li>
                  )
                })}
              </ul>
            </section>
          )}
          {/* Сертификаты и награды врача (V471 бэкенда): клиника выложила и привязала к нему; нет — раздела нет */}
          <DoctorAwards awards={d.awards ?? []} lang={lang} />
          {/* Работы «до / после» (V441 бэкенда): только с письменного согласия на каждую, без имён; снятая пропадает сразу */}
          {(d.works ?? []).length > 0 && (
            <section className="ds-card cs-glass" aria-labelledby="ds-works">
              <h2 id="ds-works">{t.works}</h2>
              {/* С разметкой кадров (V455) — ползунок «до / после»; старые картинки без неё — плиткой, как раньше */}
              {(d.works ?? []).some((w) => w.frames && w.imageUrl) && (
                <ul className="ds-works-slides">
                  {(d.works ?? []).map((w, i) => w.frames && w.imageUrl && (
                    <li key={w.publicId}><BeforeAfterSlider src={w.imageUrl} frames={w.frames} alt={t.workAlt(i + 1)} lang={lang} /></li>
                  ))}
                </ul>
              )}
              {(d.works ?? []).some((w) => !w.frames) && (
                <ul className="ds-works">
                  {(d.works ?? []).map((w, i) => !w.frames && (
                    <li key={w.publicId}>
                      <a href={w.imageUrl} target="_blank" rel="noopener noreferrer">
                        <img src={w.thumbUrl} alt={t.workAlt(i + 1)} loading="lazy" referrerPolicy="no-referrer" />
                      </a>
                    </li>
                  ))}
                </ul>
              )}
              <p className="ds-muted small">{t.worksNote}</p>
            </section>
          )}
          <ReviewList reviews={d.reviews} rating={d.rating} lang={lang} showDoctor={false} />
        </div>
      </div>
      <footer className="site-footer ds-footer"><a href={d.clinicUrl}>{d.clinicName}</a> · <a href="/clinics">{t.toCatalog}</a></footer>
      {bookHref && (
        <div className={`ds-dock${dockShown ? '' : ' hidden'}`} aria-hidden={!dockShown || undefined}>
          <a className="btn primary" href={bookHref} tabIndex={dockShown ? undefined : -1}
            {...(webHref ? { onClick: openBooking } : { target: '_blank', rel: 'noopener noreferrer' })}><LineIcon name="calendar" size={18} />{t.bookShort}</a>
        </div>
      )}
    </main>
  )
}

/**
 * Липкая карточка записи: ближайшие окна врача (сразу на это время), «Записаться к врачу», Telegram, WhatsApp и звонок клиники.
 * Все кнопки записи — только к этому врачу: на сайте — запись на его же странице (#book), в боте — его личная ссылка.
 */
function BookCard({ d, t, slots, clinic, boxRef, webHref, telegramUrl, onBook }: {
  d: DoctorPage; t: Texts; slots: FreeWindow[]; clinic: ClinicPage | null; boxRef: RefObject<HTMLElement | null>
  webHref: string | null; telegramUrl: string | null; onBook: (e: MouseEvent<HTMLAnchorElement>) => void
}) {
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
              <li key={s.startAt}><a href={slotHref(s.bookingUrl)} onClick={onBook}><span>{day(s.startAt)}</span> <b className="num">{timeOf(s.startAt)}</b></a></li>
            ))}
          </ul>
        </div>
      )}
      <div className="ds-book-actions">
        {webHref && <a className="btn primary" href={webHref} onClick={onBook}><LineIcon name="calendar" size={18} />{t.book}</a>}
        {telegramUrl && <a className={webHref ? 'btn' : 'btn primary'} href={telegramUrl} target="_blank" rel="noopener noreferrer"><LineIcon name="send" size={18} />{t.bookTg}</a>}
        {!webHref && !telegramUrl && d.ownBookingUrl && <a className="btn primary" href={d.ownBookingUrl} target="_blank" rel="noopener"><LineIcon name="globe" size={18} />{t.bookSite}</a>}
        {wa && <a className="btn" data-tone="wa" href={wa} target="_blank" rel="noopener noreferrer">{t.whatsapp}</a>}
        {phone && <a className="btn" href={`tel:+${phone}`}>{t.call} <span className="num nowrap">{formatPhone(phone)}</span></a>}
      </div>
    </section>
  )
}

/** Метка канала и код «Приведи друга» из адреса страницы — запись их не теряет (?from=doctor — «По ссылке врача»). */
function keptParams(): URLSearchParams {
  const p = new URLSearchParams()
  const from = channelSlug()
  const ref = referralCode()
  if (from) p.set('from', from)
  if (ref) p.set('ref', ref)
  return p
}

/**
 * Запись к врачу на его же странице: /c/<код>/d/<id>?<метка>&<extra>#book. extra — раздел прайса (?group=) или готовое окно
 * «Ближайшее свободное время» (?service=&doctor=&at=). Только id и время — данных пациента в адресе нет.
 */
function bookingHref(extra: Record<string, string> = {}): string {
  const p = keptParams()
  Object.entries(extra).forEach(([k, v]) => p.set(k, v))
  const q = p.toString()
  return `${window.location.pathname}${q ? `?${q}` : ''}#book`
}

/** Окно «Свободно сегодня» (/c/<код>?service=&doctor=&at=#book) → то же время, но запись на странице врача. */
function slotHref(url: string): string {
  const src = new URL(url, 'https://x.invalid').searchParams
  const extra: Record<string, string> = {}
  for (const k of ['service', 'doctor', 'at']) {
    const v = src.get(k)
    if (v) extra[k] = v
  }
  return bookingHref(extra)
}

/**
 * Запись открыта: адрес страницы врача с #book (можно дать ссылкой; «Назад» в браузере её закрывает), как у сайта клиники.
 * Кнопка записи — обычная ссылка (открыть в новой вкладке тоже работает), а нажатие — без перезагрузки страницы.
 */
function useDoctorBooking(): [boolean, (e: MouseEvent<HTMLAnchorElement>) => void, () => void] {
  const [open, setOpen] = useState(() => window.location.hash === '#book')
  useEffect(() => {
    const sync = () => setOpen(window.location.hash === '#book')
    window.addEventListener('popstate', sync)
    window.addEventListener('hashchange', sync)
    return () => {
      window.removeEventListener('popstate', sync)
      window.removeEventListener('hashchange', sync)
    }
  }, [])
  const show = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
    e.preventDefault()
    window.history.pushState({ fromPage: true }, '', e.currentTarget.getAttribute('href') ?? '#book')
    setOpen(true)
    window.scrollTo?.({ top: 0 })
  }
  const hide = () => {
    if ((window.history.state as { fromPage?: boolean } | null)?.fromPage) window.history.back()
    else {
      // Пришли сразу по ссылке с #book — убрать #book и готовый выбор, метку канала оставить
      const q = keptParams().toString()
      window.history.replaceState(null, '', window.location.pathname + (q ? `?${q}` : ''))
      setOpen(false)
    }
  }
  return [open, show, hide]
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
