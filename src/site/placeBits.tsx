import { useState } from 'react'

import { withCity } from '../lib/clinicSearch'
import { formatPhone } from '../lib/phone'
import { matches } from '../lib/useMedia'
import { LineIcon } from '../layout/LineIcon'

/** «📍 адрес · Маршрут» — общая строка карточек каталога (клиники не из Tish, магазины, лаборатории). Маршрут строит 2ГИС. */
export function PlaceAddress({ address, city, hours, route, away }: { address?: string | null; city?: string | null; hours?: string | null; route: string; away?: string | null }) {
  const where = withCity(address, city)
  if (!where) return null
  return (
    <p>📍 {where}{away && <> · <strong className="num site-km">{away}</strong></>}
      {address && <> · <a href={`https://2gis.kg/search/${encodeURIComponent(where)}`} target="_blank" rel="noopener noreferrer">{route}</a></>}
      {hours && <span className="hint place-hours">{hours}</span>}
    </p>
  )
}

/**
 * «Позвонить» — номера на карточке нет (владелец, 2026-12-30: «номер не будем показывать, просто позвонить или написать»). На
 * телефоне нажатие открывает набор; с компьютера не позвонить — после нажатия кнопка покажет номер.
 */
export function CallButton({ label, name, phone }: { label: string; name: string; phone: string }) {
  const [shown, setShown] = useState(false)
  return (
    <a className="btn" data-own-icons data-tone="info" href={`tel:+${phone}`} aria-label={`${shown ? formatPhone(phone) : label}: ${name}`}
      onClick={() => setShown(matches('(hover: hover) and (pointer: fine)'))}>
      <LineIcon name="phone" size={18} />{shown ? <span className="num nowrap">{formatPhone(phone)}</span> : label}
    </a>
  )
}
