import { useState } from 'react'

import { LineIcon } from '../layout/LineIcon'
import { kmText } from '../lib/catalogFilter'
import { cityName, withCity } from '../lib/clinicSearch'
import { PICK_TEXTS, ratingLine, type Reason } from '../lib/pick'
import type { HomeTexts } from './homeTexts'
import type { FoundClinic } from './useCatalog'
import { initials, tgLink, type SiteLang } from './web'

/** Сколько врачей показать именами на карточке; остальные — «ещё N». */
const DOCTOR_TAGS = 3

const som = (n: number) => new Intl.NumberFormat('ru-RU').format(n)

/**
 * Клиника в списке главной: логотип, название, адрес, оценка, найденные услуги с ценой «от», врачи и «Записаться». Компьютер —
 * строкой, кнопки справа; телефон — столбиком. Из подборки — «почему здесь» вместо строки оценки (оценка — среди причин).
 * onMap — «На карте» открывает это место на карте рядом; точки нет — ссылка на 2ГИС, как у клиники в профиле.
 */
export function HomeClinicCard({ row, t, lang, inApp, onMap, onLit }: {
  row: FoundClinic; t: HomeTexts; lang: SiteLang; inApp: boolean; onMap?: () => void; onLit: (on: boolean) => void
}) {
  const { c, hits, km, reasons, book } = row
  const name = c.name || t.clinic
  const address = withCity(c.address, c.city ? cityName(c.city, lang) : c.city)
  const shown = c.doctors.slice(0, DOCTOR_TAGS)
  const rest = c.doctors.length - shown.length
  // Instagram и похожие: t.me там часто не открывает Telegram — сразу tg://
  const telegram = c.telegramUrl ? (inApp && tgLink(c.telegramUrl)) || c.telegramUrl : null
  const rating = ratingLine(c.rating, lang)
  const why: Reason[] = reasons ?? (rating ? [{ text: rating }] : [])
  const map = onMap ? <button type="button" onClick={onMap}>{t.map}</button>
    : c.mapUrl && /^https?:/i.test(c.mapUrl) ? <a href={c.mapUrl} target="_blank" rel="noopener noreferrer">{t.map}</a> : null
  return (
    <article className="home-card" onPointerEnter={() => onLit(true)} onPointerLeave={() => onLit(false)}>
      <ClinicAvatar name={name} logo={c.logoUrl} />
      <div className="home-card-title">
        <h3><a href={c.pageUrl}>{name}</a></h3>
        {(address || km != null || map) && (
          <p className="home-address">
            {address && <span><LineIcon name="pin" size={15} className="home-pin" />{address}</span>}
            {km != null && <strong className="num">{t.away(kmText(km))}</strong>}
            {map}
          </p>
        )}
      </div>
      <div className="home-card-body">
        {(why.length > 0 || c.verified || c.openNow) && (
          <ul className={reasons ? 'home-why picked' : 'home-why'} aria-label={reasons ? t.why : undefined}>
            {why.map((r) => <li key={r.text} className={r.main ? 'main' : undefined}>{r.text}</li>)}
            {c.verified && <li className="ok">{PICK_TEXTS[lang].verified}</li>}
            {c.openNow && <li className="ok">● {t.openNow}</li>}
          </ul>
        )}
        {/* Нашлась услуга по поиску — она с ценой «от» (из прайса клиники) */}
        {hits.length > 0 && (
          <ul className="home-hits">
            {hits.slice(0, 3).map((h) => (
              <li key={h.name}><span>{h.name}</span>{h.priceSom != null && <span className="num">{t.from(som(h.priceSom))}</span>}</li>
            ))}
          </ul>
        )}
        {shown.length > 0 && (
          <ul className="home-tags" aria-label={t.doctors}>
            {shown.map((d) => (
              <li key={d.fullName}>
                {d.photoUrl ? <img src={d.photoUrl} alt="" width={24} height={24} loading="lazy" /> : <span className="home-tag-ini" aria-hidden="true">{initials(d.fullName)}</span>}
                {d.fullName}
              </li>
            ))}
            {rest > 0 && <li className="home-tag-more">{t.moreDoctors(rest)}</li>}
          </ul>
        )}
        <a className="home-card-more" href={c.pageUrl}>{t.more} →</a>
      </div>
      <div className="home-card-actions">
        <a className="home-btn home-btn-primary" href={book ?? c.bookingUrl ?? c.ownBookingUrl ?? c.pageUrl}>{t.book}</a>
        {telegram && <a className="home-btn" href={telegram} target={telegram.startsWith('tg:') ? undefined : '_blank'} rel="noopener noreferrer">{t.telegram}</a>}
      </div>
    </article>
  )
}

/**
 * Значок клиники в карточке: её логотип (V368, «Настройки → сайт/документы»), если загружен, на белой плашке целиком;
 * нет логотипа или не загрузился — первая буква названия (владелец 2026-12-17: «в аватарку клиник поставь лого»).
 */
function ClinicAvatar({ name, logo }: { name: string; logo?: string | null }) {
  const [broken, setBroken] = useState(false)
  if (logo && !broken) {
    return <img className="home-avatar is-logo" src={logo} alt="" width={52} height={52} loading="lazy" decoding="async" onError={() => setBroken(true)} />
  }
  return <span className="home-avatar" aria-hidden="true">{initials(name).charAt(0) || 'T'}</span>
}
