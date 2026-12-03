import { useState } from 'react'

import { clinicMapSrc } from '../lib/clinicSite'
import { useSeen } from './motion'

/**
 * Карта блока «Как добраться» на сайте клиники (владелец, 2026-12-03: «как у olio.kg и карту тоже поставь»). Сначала —
 * нарисованная схема (MapArt, без внешних запросов); настоящая карта (виджет Яндекс Карт во фрейме) грузится, только когда
 * посетитель доскроллил до блока (за 300px до него), и плавно встаёт поверх схемы. Координат нет — остаётся схема, как раньше.
 * Карта не перехватывает прокрутку и жесты: сверху прозрачный слой «Нажмите, чтобы двигать карту» — до нажатия страница
 * листается пальцем и колесом мыши как обычно; мышь ушла с карты — слой вернулся.
 */
export function ClinicMap({ point, href, openLabel, title, hint }: {
  point: { lat: number; lon: number } | null; href: string | null; openLabel: string; title: string; hint: string
}) {
  const [ref, seen] = useSeen<HTMLDivElement>('300px 0px 300px 0px')
  const [loaded, setLoaded] = useState(false)
  const [active, setActive] = useState(false)
  const src = point ? clinicMapSrc(point.lat, point.lon) : null
  return (
    <div ref={ref} className={['cs-map-box', loaded ? 'is-loaded' : '', active ? 'is-active' : ''].filter(Boolean).join(' ')}
      onPointerLeave={(e) => { if (e.pointerType === 'mouse') setActive(false) }}>
      <MapArt href={href} />
      {src && seen && <iframe className="cs-map-frame" src={src} title={title} loading="lazy" referrerPolicy="strict-origin" onLoad={() => setLoaded(true)} />}
      {src && loaded && !active && (
        <button type="button" className="cs-map-shield" onClick={() => setActive(true)}><span>{hint}</span></button>
      )}
      {href && <a className="btn cs-map-open" href={href} target="_blank" rel="noopener noreferrer">{openLabel}</a>}
    </div>
  )
}

/**
 * «Карта» без внешних запросов: стилизованные кварталы и улицы (inline SVG) с меткой клиники. Нажатие — 2ГИС (или Google
 * Карты) — тем же адресом, что у кнопки поверх карты, поэтому сама схема для экранного диктора и Tab скрыта. Видна, пока настоящая карта не загрузилась или у клиники не задана точка на карте.
 */
function MapArt({ href }: { href: string | null }) {
  const art = (
    <svg viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <rect width="400" height="240" className="m-ground" />
      <path d="M-10 70 C 80 60, 140 110, 230 96 S 360 60, 420 80" className="m-river" />
      {[[20, 120, 70, 50], [110, 130, 80, 44], [210, 128, 60, 52], [290, 120, 90, 46], [30, 190, 90, 40], [140, 186, 70, 44], [230, 192, 80, 40],
        [330, 182, 60, 50], [40, 10, 60, 36], [130, 18, 70, 30], [300, 10, 80, 34]].map(([x, y, w, h]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={w} height={h} rx="6" className="m-block" />
      ))}
      <path d="M0 112 H400 M0 178 H400 M100 0 V240 M200 60 V240 M282 0 V240" className="m-road" />
      <path d="M0 112 H400 M200 60 V240" className="m-road-main" />
      <circle cx="200" cy="140" r="34" className="m-pulse" />
      <path d="M200 98 c-14 0 -24 10 -24 23 c0 17 24 39 24 39 s24 -22 24 -39 c0 -13 -10 -23 -24 -23 z" className="m-pin" />
      <circle cx="200" cy="121" r="8" className="m-pin-dot" />
    </svg>
  )
  return href
    ? <a className="cs-map" href={href} target="_blank" rel="noopener noreferrer" aria-hidden="true" tabIndex={-1}>{art}</a>
    : <div className="cs-map" aria-hidden="true">{art}</div>
}

/** Линейные значки строк контактов (24×24, цвет — currentColor): метка, трубка, часы, карта оплаты. */
export const PinIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
    d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z" /><circle cx="12" cy="9.5" r="2.5" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
)
export const PhoneLineIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
    d="M5 4h3.5l1.5 4-2 1.5a11 11 0 0 0 6.5 6.5l1.5-2 4 1.5V19a1.5 1.5 0 0 1-1.5 1.5A16.5 16.5 0 0 1 3.5 5.5 1.5 1.5 0 0 1 5 4Z" /></svg>
)
export const ClockIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
    <path d="M12 7.5V12l3 2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
)
export const CardIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="3" y="5.5" width="18" height="13" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
    <path d="M3 10h18M7 15h3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
)
