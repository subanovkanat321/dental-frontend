import 'leaflet/dist/leaflet.css'
import '@fontsource/golos-text/cyrillic-500.css'
import '@fontsource/golos-text/cyrillic-600.css'
import '@fontsource/golos-text/cyrillic-700.css'

import L from 'leaflet'
import { leafletLayer } from 'protomaps-leaflet'

import tilesUrl from '../../src/site/map/kg.pmtiles?url'
import { AREAS, RATIO } from '../../src/site/map/previewAreas'
import { mapStyle } from '../../src/site/map/style'

// ?city=bishkek&dark=1&w=720 — карта города без меток: подложка для точек на телефоне (src/site/map/MapPreview.tsx)
const ask = new URLSearchParams(location.search)
const area = AREAS.find((a) => a.file === ask.get('city')) ?? AREAS[0]!
const width = Number(ask.get('w') ?? 720)
const box = document.querySelector<HTMLElement>('#m')!
box.style.width = `${width}px`
box.style.height = `${width / RATIO}px`
await Promise.all([500, 600, 700].map((w) => document.fonts.load(`${w} 14px "Golos Text"`, 'Бишкек')))
const style = mapStyle(ask.has('dark'), 'ru')
const zoom = Math.log2((360 * width) / (256 * area.span))
const map = L.map(box, { zoomControl: false, attributionControl: false, zoomSnap: 0, fadeAnimation: false }).setView([area.lat, area.lon], zoom)
// Названия районов рядом с точками только мешают — на картинке улицы, вода и парки; подробно — на настоящей карте
leafletLayer({ url: tilesUrl, maxDataZoom: 14, paintRules: style.paint, labelRules: ask.has('labels') ? style.labels : [], backgroundColor: style.background, attribution: '' }).addTo(map)
document.title = `${area.file}: масштаб ${zoom.toFixed(2)}`
setTimeout(() => { document.body.dataset['ready'] = '1' }, 6000)
