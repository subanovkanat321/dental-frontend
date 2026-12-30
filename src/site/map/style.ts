import { CenteredTextSymbolizer, LineLabelSymbolizer, LineSymbolizer, PolygonSymbolizer, exp, type Feature, type LabelRule, type PaintRule } from 'protomaps-leaflet'

type Lang = 'ru' | 'ky' | 'en'

/** Слои своей карты (scripts/map/build.py): green, water, river, road (t — важность 1–5), rail, building, place (z, p). */
const LIGHT = {
  land: '#F1F4F2', green: '#D9EBD9', water: '#B5DCE6', building: '#E2E7E6', main: '#FFFFFF', street: '#FFFFFF', edge: '#D3DBDB', trunk: '#FCEBC0', trunkEdge: '#E3CB8B',
  rail: '#C2CCCD', text: '#51666B', place: '#0F2A30', halo: '#F8FAF9',
}
const DARK: typeof LIGHT = {
  land: '#16252A', green: '#1B3630', water: '#153F4C', building: '#20333A', main: '#36494F', street: '#2C3E44', edge: '#16252A', trunk: '#5B5138', trunkEdge: '#16252A',
  rail: '#3C4F55', text: '#A9BABD', place: '#E6EEEE', halo: '#16252A',
}

const isRoad = (t: number) => (_: number, f: Feature) => f.props['t'] === t
/** Ширина дороги по важности на масштабах карты. */
const WIDTH: Record<number, number[][]> = {
  1: [[5, 0.8], [10, 2], [13, 5], [16, 14], [18, 26]], 2: [[7, 0.6], [10, 1.4], [13, 4], [16, 12], [18, 24]], 3: [[11, 0.6], [13, 2.4], [16, 10], [18, 20]],
  4: [[13, 0.8], [15, 3.5], [16, 7], [18, 16]], 5: [[14, 0.4], [16, 3], [18, 9]],
}

export function mapStyle(dark: boolean, lang: Lang): { background: string; paint: PaintRule[]; labels: LabelRule[] } {
  const c = dark ? DARK : LIGHT
  const road = (t: number, color: string, edge: string): PaintRule[] => {
    const width = exp(1.5, WIDTH[t]!)
    return [
      { dataLayer: 'road', minzoom: t > 3 ? 14 : 11, filter: isRoad(t), symbolizer: new LineSymbolizer({ color: edge, width: (z) => width(z) + 2, lineCap: 'round', lineJoin: 'round' }) },
      { dataLayer: 'road', filter: isRoad(t), symbolizer: new LineSymbolizer({ color, width, lineCap: 'round', lineJoin: 'round' }) },
    ]
  }
  // Кыргызское название есть не у всех улиц — тогда как на табличке
  const labelProps = lang === 'ky' ? ['k', 'n'] : ['n']
  const font = (size: number, weight = 500) => `${weight} ${size}px "Golos Text", sans-serif`
  const order = [[5, c.street, c.edge], [4, c.street, c.edge], [3, c.main, c.edge], [2, c.trunk, c.trunkEdge], [1, c.trunk, c.trunkEdge]] as const
  return {
    background: c.land,
    paint: [
      { dataLayer: 'green', symbolizer: new PolygonSymbolizer({ fill: c.green }) },
      { dataLayer: 'water', symbolizer: new PolygonSymbolizer({ fill: c.water }) },
      { dataLayer: 'river', symbolizer: new LineSymbolizer({ color: c.water, width: exp(1.5, [[9, 0.6], [14, 2], [18, 8]]) }) },
      { dataLayer: 'building', minzoom: 15, symbolizer: new PolygonSymbolizer({ fill: c.building }) },
      { dataLayer: 'rail', symbolizer: new LineSymbolizer({ color: c.rail, width: exp(1.4, [[9, 0.5], [14, 1.4], [18, 3]]) }) },
      ...order.flatMap(([t, color, edge]) => road(t, color, edge)),
    ],
    labels: [
      ...[[5, 17, 700], [8, 14, 600], [11, 13, 600], [12, 12, 600], [13, 12, 600]].map(([z, size, weight]): LabelRule => ({
        dataLayer: 'place', maxzoom: z! < 12 ? 13 : 16, filter: (_, f) => f.props['z'] === z, sort: (a, b) => Number(b['p']) - Number(a['p']),
        symbolizer: new CenteredTextSymbolizer({ labelProps, fill: z! < 12 ? c.place : c.text, stroke: c.halo, width: 3, font: font(size!, weight) }),
      })),
      ...[1, 2, 3, 4].map((t): LabelRule => ({
        dataLayer: 'road', minzoom: t < 4 ? 13 : 16, filter: isRoad(t),
        symbolizer: new LineLabelSymbolizer({ labelProps, fill: c.text, stroke: c.halo, width: 3, font: font(t < 4 ? 12 : 11.5), repeatDistance: 400, maxLabelChars: 34 }),
      })),
    ],
  }
}
