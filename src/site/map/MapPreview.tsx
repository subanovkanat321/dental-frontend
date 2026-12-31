import './mapPreview.css'

import { LineIcon } from '../../layout/LineIcon'
import { groups, type Spot } from './cluster'
import bishkekDark from './preview/bishkek-dark.webp'
import bishkek from './preview/bishkek.webp'
import oshDark from './preview/osh-dark.webp'
import osh from './preview/osh.webp'
import { AREAS, onArea, RATIO } from './previewAreas'

const PICTURES: Record<string, [light: string, dark: string]> = { bishkek: [bishkek, bishkekDark], osh: [osh, oshDark] }

/** Ширина картинки на телефоне: по ней решаем, какие метки налезли бы друг на друга. */
const WIDTH = 360

/**
 * Карта-картинка на телефоне: видно, что клиники есть на карте и где их больше, а сама карта (Leaflet, сотни килобайт) грузится
 * по нажатию. Город — тот, где мест больше всего; метки — настоящие. Вся картинка — кнопка.
 */
export function MapPreview({ spots, label, count, onOpen }: { spots: readonly Spot[]; label: string; count: string; onOpen: () => void }) {
  const open = <span className="map-preview-open"><LineIcon name="pin" size={18} />{label}<span className="map-preview-count num">{count}</span><LineIcon name="next" size={18} /></span>
  const best = AREAS.map((area) => ({ area, inside: spots.filter((s) => onArea(area, s)) })).reduce((a, b) => (b.inside.length > a.inside.length ? b : a))
  if (!best.inside.length) {
    return <button type="button" className="map-preview" onClick={onOpen}>{open}</button>
  }
  const [light, dark] = PICTURES[best.area.file]!
  const pins = groups(best.inside, (s) => {
    const at = onArea(best.area, s)!
    return { x: at.x * WIDTH, y: (at.y * WIDTH) / RATIO }
  }, 24)
  return (
    <button type="button" className="map-preview" onClick={onOpen}>
      <span className="map-preview-view" aria-hidden="true">
        <img className="map-preview-light" src={light} alt="" width={1080} height={540} loading="lazy" decoding="async" />
        <img className="map-preview-dark" src={dark} alt="" width={1080} height={540} loading="lazy" decoding="async" />
        <span className="map-preview-pins">
          {pins.map((g) => (
            <span key={g.items[0]!.key} className={`map-preview-pin is-${g.items[0]!.tone}`} style={{ left: `${(g.x / WIDTH) * 100}%`, top: `${(g.y / WIDTH) * RATIO * 100}%` }}>
              {g.items.length > 1 && g.items.length}
            </span>
          ))}
        </span>
        <span className="map-preview-credit">© OpenStreetMap</span>
      </span>
      {open}
    </button>
  )
}
