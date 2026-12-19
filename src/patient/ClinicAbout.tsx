import { useQuery } from '@tanstack/react-query'

import { openLink } from '../lib/telegram'
import { somText } from '../lib/time'
import { getJson, type ClinicPage } from '../site/web'
import type { Lang, T } from './i18n'

const DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'] as const
const DAY_RU = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс']
const DAY_KY = ['дш', 'шш', 'шр', 'бш', 'жм', 'иш', 'жк']

/** «пн–пт 09:00–18:00»: подряд идущие дни — диапазоном, иначе через запятую. */
function hoursLine(h: NonNullable<ClinicPage['hours']>, lang: Lang): string | null {
  if (!h.days?.length || !h.start || !h.end) return null
  const names = lang === 'ky' ? DAY_KY : DAY_RU
  const days = h.days
  const idx = DAYS.map((d, i) => (days.includes(d) ? i : -1)).filter((i) => i >= 0)
  const parts: string[] = []
  for (let i = 0; i < idx.length; ) {
    let j = i
    while (j + 1 < idx.length && idx[j + 1] === idx[j]! + 1) j++
    parts.push(j > i ? `${names[idx[i]!]}–${names[idx[j]!]}` : names[idx[i]!]!)
    i = j + 1
  }
  return `${parts.join(', ')} ${h.start}–${h.end}`
}

/**
 * «О клинике» в приложении пациента: то же, что на сайте клиники (часы, о нас, врачи, цены, рейтинг), но без ухода
 * из приложения. Данные открытые (/web/clinic), поэтому отдельного API нет; не загрузились — экран остаётся как был.
 */
export function ClinicAbout({ code, lang, t, onDoctor }: { code?: string | null; lang: Lang; t: T; onDoctor?: (id: number) => void }) {
  const page = useQuery({
    queryKey: ['clinic-page', code],
    queryFn: async () => (await getJson<ClinicPage>(`/web/clinic?code=${encodeURIComponent(code!)}`)).data,
    enabled: Boolean(code),
    staleTime: 10 * 60_000,
  })
  const d = page.data
  if (!d) return null
  const hours = d.hours ? hoursLine(d.hours, lang) : null
  const about = d.profile?.about ?? null
  const slogan = d.profile?.sloganHidden ? null : d.profile?.slogan
  const services = (d.services ?? []).filter((s) => (s.priceSom ?? 0) > 0).slice(0, 6)
  const doctors = (d.doctors ?? []).slice(0, 6)
  const rating = d.rating?.average != null && (d.rating.count ?? 0) > 0 ? d.rating : null
  return (
    <>
      {(slogan || about) && (
        <div className="clinic-about">
          {slogan && <p className="big">{slogan}</p>}
          {about && <p className="hint">{about}</p>}
        </div>
      )}
      <ul className="clinic-facts">
        {hours && <li><span aria-hidden="true">🕘</span> {hours}</li>}
        {rating && <li><span aria-hidden="true">⭐</span> {t('aboutRating', { avg: rating.average!.toFixed(1), n: rating.count })}</li>}
        {d.verified && <li><span aria-hidden="true">✅</span> {t('aboutVerified')}</li>}
      </ul>
      {doctors.length > 0 && (
        <section className="clinic-block" aria-label={t('aboutDoctors')}>
          <h2>{t('aboutDoctors')}</h2>
          <ul className="clinic-list">
            {doctors.map((x) => (
              <li key={x.id ?? x.fullName}>
                {onDoctor
                  ? <button type="button" className="linklike" onClick={() => x.id != null && onDoctor(x.id)}><strong>{x.fullName}</strong>{x.specialty ? ` · ${x.specialty}` : ''}</button>
                  : <><strong>{x.fullName}</strong>{x.specialty ? ` · ${x.specialty}` : ''}</>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {services.length > 0 && (
        <section className="clinic-block" aria-label={t('aboutPrices')}>
          <h2>{t('aboutPrices')}</h2>
          <ul className="clinic-list">
            {services.map((s) => (
              <li key={s.name}><span>{s.name}</span> <span className="num">{s.unit ? `${t('aboutFrom')} ` : ''}{somText(s.priceSom ?? 0)}</span></li>
            ))}
          </ul>
        </section>
      )}
      <div className="actions">
        {code && <button type="button" className="btn" onClick={() => openLink(`${window.location.origin}/c/${code}`)}>{t('aboutSiteOpen')}</button>}
        {d.instagram && <button type="button" className="btn" onClick={() => openLink(d.instagram!.startsWith('http') ? d.instagram! : `https://instagram.com/${d.instagram!.replace(/^@/, '')}`)}>Instagram</button>}
      </div>
    </>
  )
}
