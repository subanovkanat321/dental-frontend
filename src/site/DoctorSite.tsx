import { useEffect, useState } from 'react'

import type { Schemas } from '../api/client'
import { Loading } from '../layout/Loading'
import { LangSwitch } from './ClinicSite'
import { RatingBadge, ReviewList } from './Reviews'
import { SiteHeader } from './SiteHeader'
import { doctorPath } from './doctorPath'
import { childrenBadge } from '../lib/clinicSite'
import './clinicSite.css'
import { getJson, initials, useSiteLang } from './web'

export type DoctorPage = Schemas['DoctorPagesPage']

const TEXTS = {
  ru: {
    back: 'Назад', loading: 'Загрузка…', error: 'Не удалось загрузить страницу — обновите её через минуту.',
    gone: 'Врач не найден — возможно, он больше не принимает в этой клинике.', toClinic: 'Все врачи клиники', toCatalog: 'Все клиники',
    book: 'Записаться к врачу', bookTg: 'Записаться в Telegram', experience: (n: number) => `Опыт ${n} ${years(n)}`,
    languages: 'Приём на языках', about: 'О враче', education: 'Образование и сертификаты', services: 'Услуги и цены', min: 'мин',
    from: (n: string) => `от ${n} сом`, clinic: 'Клиника', dentist: 'Стоматолог', methods: 'Методики',
    lang: { ru: 'русский', ky: 'кыргызский', en: 'английский' } as Record<string, string>,
  },
  ky: {
    back: 'Артка', loading: 'Жүктөлүүдө…', error: 'Барак жүктөлгөн жок — бир мүнөттөн кийин жаңыртыңыз.',
    gone: 'Дарыгер табылган жок — балким, ал бул клиникада кабыл албай калган.', toClinic: 'Клиниканын бардык дарыгерлери', toCatalog: 'Бардык клиникалар',
    book: 'Дарыгерге жазылуу', bookTg: 'Telegram аркылуу жазылуу', experience: (n: number) => `Тажрыйбасы ${n} жыл`,
    languages: 'Кабыл алуу тилдери', about: 'Дарыгер жөнүндө', education: 'Билими жана сертификаттары', services: 'Кызматтар жана баалар', min: 'мүн.',
    from: (n: string) => `${n} сомдон баштап`, clinic: 'Клиника', dentist: 'Тиш дарыгери', methods: 'Ыкмалар',
    lang: { ru: 'орусча', ky: 'кыргызча', en: 'англисче' } as Record<string, string>,
  },
}

function years(n: number): string {
  const mod100 = n % 100
  const mod10 = n % 10
  if (mod100 >= 11 && mod100 <= 14) return 'лет'
  return mod10 === 1 ? 'год' : mod10 >= 2 && mod10 <= 4 ? 'года' : 'лет'
}

const som = (n: number) => new Intl.NumberFormat('ru-RU').format(n)

/**
 * Страница врача /c/<код>/d/<id> (V282 бэкенда, DoctorPages): фото, специализация, опыт, языки приёма, образование и
 * сертификаты, услуги врача с ценами, рейтинг по его приёмам (от трёх оценок), отзывы с согласия пациентов, «Записаться к
 * врачу» — форма записи клиники сразу с этим врачом. Без входа: только то, что врач и клиника выложили для пациентов.
 */
export function DoctorSite() {
  const [lang, setLang] = useSiteLang()
  const t = TEXTS[lang]
  const { code, id } = doctorPath()
  // Адрес не страницы врача — сразу «не найден», без запроса
  const [state, setState] = useState<{ page: DoctorPage | null; status: number } | null>(() => (code && id ? null : { page: null, status: 404 }))
  useEffect(() => {
    if (!code || !id) return
    void getJson<DoctorPage>(`/web/doctor?code=${encodeURIComponent(code)}&id=${id}`).then(({ data, status }) => setState({ page: data, status }))
  }, [code, id])
  const d = state?.page
  useEffect(() => {
    // Как <title> от nginx (SeoController): поисковик видит одно и то же до и после JS
    if (d) document.title = `${d.fullName} — ${d.specialty ?? 'стоматолог'} в «${d.clinicName}» | Tish`
  }, [d])
  const header = <SiteHeader back={t.back}><LangSwitch lang={lang} onChange={setLang} /></SiteHeader>
  if (!state) return <main className="site-page">{header}<Loading className="site-message" text={t.loading} /></main>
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
  const education = (d.education ?? '').split('\n').map((s) => s.trim()).filter(Boolean)
  const where = [d.city, d.address].filter(Boolean).join(', ')
  return (
    <main className="site-page wide doctor-page">
      {header}
      <section className="site-hero doctor-hero">
        {d.photoUrl ? <img className="doctor-photo" src={d.photoUrl} alt={d.fullName} width={112} height={112} />
          : <span className="doctor-photo initials" aria-hidden="true">{initials(d.fullName)}</span>}
        <div className="doctor-hero-text">
          <h1>{d.fullName}</h1>
          <p className="doctor-specialty">{d.specialty ?? t.dentist}</p>
          <p className="site-badges">
            {d.experienceYears != null && d.experienceYears > 0 && <span className="site-badge ok">{t.experience(d.experienceYears)}</span>}
            {d.languages.map((l) => <span key={l} className="site-badge">{t.lang[l] ?? l}</span>)}
            {childrenBadge(d.childrenFrom, lang) && <span className="site-badge ok">{childrenBadge(d.childrenFrom, lang)}</span>}
          </p>
          {(d.methods?.length ?? 0) > 0 && (
            <ul className="doctor-methods" aria-label={t.methods}>{d.methods!.map((m) => <li key={m}>{m}</li>)}</ul>
          )}
          <RatingBadge rating={d.rating} lang={lang} />
          <p className="hint small">{t.clinic}: <a href={d.clinicUrl}>{d.clinicName}</a>{where && ` · 📍 ${where}`}</p>
        </div>
      </section>
      <div className="site-actions doctor-actions">
        {d.bookingUrl && <a className="btn primary" href={d.bookingUrl}>🗓 {t.book}</a>}
        {d.telegramUrl && <a className={d.bookingUrl ? 'btn' : 'btn primary'} href={d.telegramUrl} target="_blank" rel="noopener noreferrer">📲 {t.bookTg}</a>}
      </div>
      <div className="site-cols">
        <div className="site-col">
          {(d.about || education.length > 0) && (
            <section className="site-card">
              {d.about && <><h2>{t.about}</h2><p className="doctor-about">{d.about}</p></>}
              {education.length > 0 && (
                <>
                  <h2>{t.education}</h2>
                  <ul className="doctor-education">{education.map((e) => <li key={e}>{e}</li>)}</ul>
                </>
              )}
            </section>
          )}
          {d.services.length > 0 && (
            <section className="site-card">
              <h2>{t.services}</h2>
              <ul className="site-list site-services">
                {d.services.map((s) => (
                  <li key={s.name}><span><strong>{s.name}</strong><span className="hint"> ⏱ {s.durationMinutes} {t.min}</span></span>
                    {s.priceSom != null && <b className="nowrap">{t.from(som(s.priceSom))}</b>}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <div className="site-col">
          <ReviewList reviews={d.reviews} rating={d.rating} lang={lang} showDoctor={false} />
        </div>
      </div>
      <footer className="site-footer"><a href={d.clinicUrl}>{d.clinicName}</a> · <a href="/clinics">{t.toCatalog}</a></footer>
    </main>
  )
}
