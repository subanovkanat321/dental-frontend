import 'leaflet/dist/leaflet.css'
import './map.css'

import L from 'leaflet'
import { leafletLayer } from 'protomaps-leaflet'
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'

import { LineIcon } from '../../layout/LineIcon'
import { useBack } from '../../lib/back'
import type { GeoPoint } from '../../lib/catalogFilter'
import { plural } from '../../lib/plural'
import { useMedia } from '../../lib/useMedia'
import { busiest, groups, type Spot } from './cluster'
import tilesUrl from './kg.pmtiles?url'
import { mapStyle } from './style'

type Lang = 'ru' | 'ky' | 'en'

export type MapSpot = Spot & { address: string; card: ReactNode }

/** «На карте» у карточки списка: какое место открыть; n — номер нажатия (то же место можно попросить ещё раз). */
export type ShowSpot = { key: string; n: number }

const TEXTS = {
  ru: { map: 'Карта', list: 'Списком', near: 'Где я', close: 'Закрыть', here: 'В одном месте', nothing: 'Для этих мест нет точки на карте — посмотрите списком.', denied: 'Не получилось узнать, где вы: разрешите доступ к геопозиции.', many: (n: number) => `${n} ${plural(n, 'место', 'места', 'мест')}`, me: 'Вы здесь', tish: 'Запись сразу', other: 'Клиника подтвердит', legend: 'Метки на карте' },
  ky: { map: 'Карта', list: 'Тизме', near: 'Мен кайдамын', close: 'Жабуу', here: 'Бир жерде', nothing: 'Бул жерлердин картада чекити жок — тизмеден караңыз.', denied: 'Кайда экениңизди билүү мүмкүн болбоду: геопозицияга уруксат бериңиз.', many: (n: number) => `${n} жер`, me: 'Сиз бул жердесиз', tish: 'Дароо жазылуу', other: 'Клиника ырастайт', legend: 'Картадагы белгилер' },
  en: { map: 'Map', list: 'List', near: 'Where I am', close: 'Close', here: 'At the same place', nothing: 'These places have no point on the map — see the list.', denied: 'Could not find where you are: allow access to your location.', many: (n: number) => `${n} places`, me: 'You are here', tish: 'Books instantly', other: 'Clinic confirms', legend: 'Map pins' },
}

/** Кыргызстан с запасом: дальше карты нет. */
const COUNTRY = L.latLngBounds([38.9, 69], [43.6, 80.6])
const TOOTH = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.4 3.2c1.7 0 2.8 1 4.6 1s2.9-1 4.6-1c2.4 0 4 2 4 4.8 0 2.6-1 4.3-1.6 6.5-.6 2.3-.8 6.3-2.6 6.3-2 0-1.6-5.6-4.4-5.6s-2.4 5.6-4.4 5.6c-1.8 0-2-4-2.6-6.3C4.4 12.3 3.4 10.6 3.4 8c0-2.8 1.6-4.8 4-4.8Z"/></svg>'

const isDark = () => getComputedStyle(document.documentElement).colorScheme.includes('dark')
const el = (cls: string, html: string) => L.divIcon({ className: cls, html, iconSize: [0, 0] })

/**
 * «На карте» в каталоге /clinics: клиники, магазины и лаборатории точками. Карта своя (OpenStreetMap, scripts/map/build.py) — без
 * ключей и чужих серверов: никто не узнаёт, кто и что искал. Метки, которым тесно, — кружок с числом: нажали — ближе; все в одном
 * доме — список. Карточка места — та же, что в списке, поверх карты. На телефоне карта на весь экран.
 *
 * beside — карта рядом со списком (компьютер, главная и /clinics): занимает место, которое ей дали, колесо мыши листает страницу,
 * пока на карту не нажали. lit — место под курсором в списке, show — «На карте» у карточки: открыть это место.
 */
export default function PlacesMap({ spots, lang, me, locating, denied, onLocate, onList, beside = false, lit = null, show = null, cta, children }: {
  spots: MapSpot[]
  lang: Lang
  me: GeoPoint | null
  locating: boolean
  denied: boolean
  onLocate: () => void
  onList?: () => void
  beside?: boolean
  lit?: string | null
  show?: ShowSpot | null
  /** Главное действие поверх карты (главная: «Записаться»); пока открыта карточка места — его нет: у карточки свои кнопки */
  cta?: ReactNode
  /** Вкладки «Клиники · Магазины · Для врачей» — над картой */
  children?: ReactNode
}) {
  const t = TEXTS[lang]
  const root = useRef<HTMLElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<L.Map | null>(null)
  const [zoom, setZoom] = useState(12)
  const [open, setOpen] = useState<string[]>(show ? [show.key] : [])
  const [asked, setAsked] = useState(show?.n)
  if (show && show.n !== asked) {
    setAsked(show.n)
    setOpen([show.key])
  }
  const pins = useRef(new Map<string, L.Marker>())
  const shown = spots.filter((s) => open.includes(s.key))
  const chosen = shown.length === 1 ? shown[0]! : null
  const keys = spots.map((s) => s.key).join()

  // Телефон: карта поверх страницы — «Назад» закрывает сначала карточку, потом карту; страница под ней не прокручивается
  const phone = useMedia('(max-width: 719px)') && !beside
  useBack(phone && onList ? onList : null)
  useBack(phone && shown.length > 0 ? () => setOpen([]) : null)
  useEffect(() => {
    if (!phone) return
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = before }
  }, [phone])

  // Компьютер: карта открылась ниже экрана — подвинуть страницу к ней
  useEffect(() => { if (!phone && !beside) root.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }) }, [phone, beside])

  // Рядом со списком: колесо мыши листает страницу. Нажали на карту (или Ctrl и щипок тачпада) — меняет масштаб; увели мышь — снова страницу
  useEffect(() => {
    const body = box.current?.parentElement
    if (!beside || !body) return
    let taken = false
    const take = () => { taken = true }
    const leave = () => { taken = false }
    const wheel = (e: WheelEvent) => { if (!taken && !e.ctrlKey && !e.metaKey) e.stopPropagation() }
    body.addEventListener('pointerdown', take)
    body.addEventListener('pointerleave', leave)
    body.addEventListener('wheel', wheel, { capture: true, passive: true })
    return () => {
      body.removeEventListener('pointerdown', take)
      body.removeEventListener('pointerleave', leave)
      body.removeEventListener('wheel', wheel, { capture: true })
    }
  }, [beside])

  useEffect(() => {
    const m = L.map(box.current!, { zoomControl: false, attributionControl: false, minZoom: 6, maxZoom: 18, maxBounds: COUNTRY, maxBoundsViscosity: 0.8 }).setView([42.8746, 74.6], 12)
    const style = mapStyle(isDark(), lang)
    leafletLayer({ url: tilesUrl, maxDataZoom: 14, paintRules: style.paint, labelRules: style.labels, backgroundColor: style.background, attribution: '' }).addTo(m)
    L.control.attribution({ prefix: false }).addAttribution('© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>').addTo(m)
    m.on('zoomend', () => setZoom(m.getZoom()))
    m.on('click', () => setOpen([]))
    // Телефон повернули, панель браузера ушла — карта должна знать новый размер
    const seen = typeof ResizeObserver === 'function' ? new ResizeObserver(() => m.invalidateSize()) : null
    seen?.observe(box.current!)
    setMap(m)
    return () => {
      seen?.disconnect()
      m.remove()
      setMap(null)
    }
  }, [lang])

  // Другая вкладка, город или поиск — показать то, что нашлось, целиком
  useEffect(() => {
    const at = busiest(spots)
    if (map && at.length) map.fitBounds(L.latLngBounds(at.map((s) => [s.lat, s.lon])), { padding: [44, 44], maxZoom: 15, animate: false })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- карточки (card) новые на каждый рендер, важны сами места
  }, [map, keys])

  useEffect(() => {
    if (!map) return
    const layer = L.layerGroup().addTo(map)
    const byKey = pins.current
    for (const g of groups(spots, (s) => map.project([s.lat, s.lon], zoom), zoom >= 17 ? 26 : 40)) {
      const first = g.items[0]!, on = g.items.some((s) => open.includes(s.key)), tone = g.items.some((s) => s.tone === 'tish') ? 'tish' : first.tone
      const one = g.items.length === 1
      const icon = one ? el(`map-pin is-${tone}${on ? ' is-on' : ''}`, `<span class="map-dot">${TOOTH}</span>`) : el(`map-many is-${tone}${on ? ' is-on' : ''}`, `<span class="map-dot">${g.items.length}</span>`)
      const label = one ? first.name : t.many(g.items.length)
      const marker = L.marker([first.lat, first.lon], { icon, title: label, alt: label, riseOnHover: true, zIndexOffset: on ? 2000 : tone === 'tish' ? 1000 : 0 }).addTo(layer)
      for (const s of g.items) byKey.set(s.key, marker)
      if (one && zoom >= 15) marker.bindTooltip(Object.assign(document.createElement('span'), { textContent: first.name }), { permanent: true, direction: 'bottom', className: 'map-name', offset: [0, 4] })
      marker.on('click', () => {
        const area = L.latLngBounds(g.items.map((s) => [s.lat, s.lon]))
        // Один дом или ближе уже некуда — список; иначе подъезжаем, чтобы кружок рассыпался
        if (one || zoom >= 18 || area.getNorthEast().distanceTo(area.getSouthWest()) < 25) setOpen(g.items.map((s) => s.key))
        else map.fitBounds(area, { padding: [60, 60], maxZoom: 18 })
      })
    }
    return () => {
      layer.remove()
      byKey.clear()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- см. выше: места, а не карточки
  }, [map, keys, zoom, open, t])

  // Навели на карточку в списке — её метка крупнее и поверх остальных
  useEffect(() => {
    const pin = lit ? pins.current.get(lit) : undefined
    const at = pin?.options.zIndexOffset ?? 0
    pin?.getElement()?.classList.add('is-lit')
    pin?.setZIndexOffset(2500)
    return () => {
      pin?.getElement()?.classList.remove('is-lit')
      pin?.setZIndexOffset(at)
    }
  }, [map, keys, zoom, open, lit])

  // Выбранная точка не должна спрятаться под своей карточкой: на телефоне и рядом со списком карточка снизу, иначе — слева
  const low = phone || beside
  useEffect(() => {
    const at = spots.find((s) => s.key === open[0])
    if (!map || !at) return
    const p = map.latLngToContainerPoint([at.lat, at.lon]), size = map.getSize()
    // «На карте» у карточки списка — место могло быть за краем или в кружке: подъехать к нему
    if (asked != null && open.length === 1 && open[0] === show?.key) {
      map.setView([at.lat, at.lon], Math.max(map.getZoom(), 15), { animate: false })
      if (low) map.panBy([0, size.y * 0.26], { animate: false })
      else map.panBy([-200, 0], { animate: false })
      return
    }
    if (low && p.y > size.y * 0.32) map.panBy([0, p.y - size.y * 0.24])
    if (!low && p.x < 400) map.panBy([p.x - 480, 0])
    // eslint-disable-next-line react-hooks/exhaustive-deps -- сдвигаем, когда выбрали место, а не когда обновились карточки
  }, [map, open, low, asked])

  useEffect(() => {
    if (!map || !me) return
    const dot = L.marker([me.lat, me.lon], { icon: el('map-me', '<span></span>'), title: t.me, alt: t.me, interactive: false, zIndexOffset: 3000 }).addTo(map)
    map.setView([me.lat, me.lon], Math.max(map.getZoom(), 14))
    return () => { dot.remove() }
  }, [map, me, t])

  const both = spots.some((s) => s.tone === 'tish') && spots.some((s) => s.tone === 'other')
  return (
    <section ref={root} className={beside ? 'places-map is-beside' : 'places-map'} aria-label={t.map}>
      {!beside && (
        <div className="map-top">
          <button type="button" className="btn map-back" onClick={onList}><LineIcon name="list" size={18} />{t.list}</button>
          {children}
        </div>
      )}
      <div className="map-body">
        <div ref={box} className="map-canvas" />
        <div className="map-tools">
          <button type="button" aria-label="+" onClick={() => map?.zoomIn()}>+</button>
          <button type="button" aria-label="−" onClick={() => map?.zoomOut()}>−</button>
          <button type="button" className={me ? 'is-on' : undefined} aria-label={t.near} title={t.near} aria-busy={locating} onClick={onLocate}><LineIcon name="pin" size={20} /></button>
        </div>
        {(denied || spots.length === 0) && <p className="map-note" role="status">{denied ? t.denied : t.nothing}</p>}
        {both && shown.length === 0 && (
          <ul className="map-legend" aria-label={t.legend}>
            <li className="is-tish"><span className="map-dot" aria-hidden="true" />{t.tish}</li>
            <li className="is-other"><span className="map-dot" aria-hidden="true" />{t.other}</li>
          </ul>
        )}
        {cta && shown.length === 0 && <div className="map-cta">{cta}</div>}
        {shown.length > 0 && (
          <div className="map-card" role="region" aria-label={chosen?.name ?? t.here}>
            <button type="button" className="map-close" aria-label={t.close} onClick={() => setOpen([])}><LineIcon name="close" size={18} /></button>
            {chosen ? <Fragment key={chosen.key}>{chosen.card}</Fragment> : (
              <div className="map-same">
                <h3>{t.here}</h3>
                <ul className="map-list">
                  {shown.map((s) => <li key={s.key}><button type="button" onClick={() => setOpen([s.key])}><strong>{s.name}</strong><span className="hint">{s.address}</span></button></li>)}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  )
}
