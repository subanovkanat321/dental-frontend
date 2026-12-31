import type { GeoPoint } from '../../lib/catalogFilter'

/**
 * Картинки-карты городов (preview/<file>.webp и <file>-dark.webp, снимает tools/map-preview): середина и размах по долготе.
 * Картинка вдвое шире, чем выше.
 */
export type Area = { city: string; file: string; lat: number; lon: number; span: number }

export const AREAS: readonly Area[] = [
  { city: 'Бишкек', file: 'bishkek', lat: 42.857, lon: 74.6, span: 0.247 },
  { city: 'Ош', file: 'osh', lat: 40.527, lon: 72.8, span: 0.165 },
]

export const RATIO = 2

/** Широта в проекции карты (Меркатор), в градусах долготы: по ней считаются и картинка, и точки на ней. */
const mercator = (lat: number) => (Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * 180) / Math.PI

/** Где место на картинке: доли ширины и высоты; за её краем — null. */
export function onArea(a: Area, p: GeoPoint): { x: number; y: number } | null {
  const x = 0.5 + (p.lon - a.lon) / a.span
  const y = 0.5 - ((mercator(p.lat) - mercator(a.lat)) / a.span) * RATIO
  return x > 0 && x < 1 && y > 0 && y < 1 ? { x, y } : null
}
