import { ALL_FDI } from '../atlas/fdi'
import type { JawPaint } from '../atlas/engine/realJawScene'
import { isPrimaryTooth, toothAt, type Dentition } from '../medical/dentition'
import type { ToothEndo, ToothState } from '../medical/toothStates'

/**
 * «3D-карта зубов» (2026-12-17, шаг 2 «3D как у Diagnocat»): та же челюсть атласа (общая модель BodyParts3D, не снимок
 * пациента), но каждый зуб — цветом по зубной карте. Здесь только данные: что на каком месте челюсти и каким цветом;
 * без three.js — модуль идёт и в чанк CRM, и в приложение пациента, и в тесты.
 */

/** Как выглядит зуб на 3D-карте. Кариес и «лечится» — проблемные, пломба и каналы — леченые. */
export type JawLook = 'caries' | 'treating' | 'treated' | 'crown' | 'implant' | 'watch' | 'planned' | 'healthy' | 'missing'

/** Цвета — свои (не Diagnocat): яркие на тёмной сцене, отличаются и при дальтонизме по светлоте (кариес тёмнее «лечится»). */
export const JAW_PAINT: Record<JawLook, JawPaint> = {
  caries: { color: '#ff3b4e' },
  treating: { color: '#ff9a3c' },
  treated: { color: '#a98bff' },
  crown: { color: '#f2d38a', metal: true },
  implant: { color: '#b9c3cd', metal: true, implant: true },
  watch: { color: '#ffe14d' },
  // В плане лечения, а на карте зуб пока здоров: лечить собираемся — бирюзовый отличается и от кариеса, и от «лечится»
  planned: { color: '#37d6c8' },
  healthy: { color: '#ffffff' },
  missing: { color: '#ffffff', hidden: true },
}

/** Порядок легенды: сначала то, что требует внимания. */
export const JAW_LOOKS: readonly JawLook[] = ['caries', 'treating', 'planned', 'watch', 'treated', 'crown', 'implant', 'missing', 'healthy']

export type JawLang = 'ru' | 'ky'

/** Подписи легенды. Кыргызские — черновик (проверить владельцу). */
export const JAW_LOOK_TEXT: Record<JawLang, Record<JawLook, string>> = {
  ru: {
    caries: 'Кариес', treating: 'Лечится', watch: 'Под наблюдением', planned: 'В плане', treated: 'Пломба, каналы', crown: 'Коронка', implant: 'Имплант',
    missing: 'Нет зуба', healthy: 'Здоров',
  },
  ky: {
    caries: 'Кариес', treating: 'Дарыланууда', watch: 'Байкоодо', planned: 'Планда', treated: 'Пломба, каналдар', crown: 'Коронка', implant: 'Имплант',
    missing: 'Тиш жок', healthy: 'Дени сак',
  },
}

/**
 * Фишки-слои над сценой (шаг 3 «3D как у Diagnocat», 2026-12-17): «Всё» или одна группа зубов — остальные становятся
 * бледным стеклом. «Десна и кость» из плана нет: десны в модели нет, а пародонтограмму в Tish не заполняют.
 */
export type JawLayer = 'all' | 'problems' | 'restorations' | 'canals' | 'implants' | 'perio'
export const JAW_LAYERS: readonly JawLayer[] = ['all', 'problems', 'restorations', 'canals', 'implants', 'perio']

/** Подписи слоёв. Кыргызские — черновик (проверить владельцу). */
export const JAW_LAYER_TEXT: Record<JawLang, Record<JawLayer, string>> = {
  ru: { all: 'Всё', problems: 'Проблемы', restorations: 'Пломбы и коронки', canals: 'Каналы', implants: 'Импланты', perio: 'Пародонт' },
  ky: { all: 'Баары', problems: 'Көйгөйлөр', restorations: 'Пломба, коронка', canals: 'Каналдар', implants: 'Импланттар', perio: 'Пародонт' },
}

/** Зуб в слое: проблемы — кариес, «лечится», «под наблюдением»; пломбы и коронки; каналы лечили; импланты. */
export function inLayer(s: JawSlot, layer: JawLayer): boolean {
  if (s.number == null) return false
  switch (layer) {
    case 'all': return true
    case 'problems': return s.look === 'caries' || s.look === 'treating' || s.look === 'watch' || s.look === 'planned'
    case 'restorations': return s.look === 'treated' || s.look === 'crown'
    case 'canals': return s.canals
    case 'implants': return s.look === 'implant'
    case 'perio': return (s.perioMm ?? 0) >= PERIO_PROBLEM_MM
  }
}

/** Фишки, которые есть смысл показать: «Всё» и слои, где у пациента есть хоть один зуб, с числом зубов. */
export function jawLayers(slots: ReadonlyMap<number, JawSlot>): { layer: JawLayer; count: number }[] {
  return JAW_LAYERS.filter((l) => l !== 'all')
    .map((layer) => ({ layer, count: [...slots.values()].filter((s) => inLayer(s, layer)).length }))
    .filter((x) => x.count > 0)
}

export interface Jaw3dTexts {
  layers: string
  close: string
  roots: string
  hint: string
  pick: string
  loading: string
  noGl: string
  legend: string
  jaws: string
  upper: string
  both: string
  lower: string
  mouth: string
}

/** Тексты окна. Кыргызские — черновик (проверить владельцу). */
export const JAW3D_TEXTS: Record<JawLang, Jaw3dTexts> = {
  ru: {
    layers: 'Что показать на модели',
    close: 'Закрыть', roots: 'Корни',
    hint: 'Поверните пальцем, нажмите зуб', pick: 'Нажмите зуб на модели — здесь появится, что на нём',
    loading: 'Строим 3D-модель…', noGl: '3D на этом устройстве не открывается — ниже те же зубы списком.', legend: 'Цвета зубов',
    jaws: 'Какую челюсть показать', upper: 'Верх', both: 'Обе', lower: 'Низ', mouth: 'Открыть рот',
  },
  ky: {
    layers: 'Моделде эмнени көрсөтүү',
    close: 'Жабуу', roots: 'Тамырлар',
    hint: 'Манжаңыз менен буруңуз, тишти басыңыз', pick: 'Моделдеги тишти басыңыз — бул жерде анда эмне бар экени чыгат',
    loading: '3D-модель түзүлүүдө…', noGl: 'Бул түзмөктө 3D ачылбайт — төмөндө ошол эле тиштер тизме менен.', legend: 'Тиштердин түстөрү',
    jaws: 'Кайсы жаакты көрсөтүү', upper: 'Үстүнкү', both: 'Экөө', lower: 'Астынкы', mouth: 'Оозду ачуу',
  },
}

/** Зуб карты — как его отдаёт API (ToothView у врача, зубы плана и визитов у пациента). */
export interface JawChartTooth {
  number: number
  state?: ToothState | null
  endo?: ToothEndo | null
}

/** Место в челюсти (номер постоянного зуба, 11–48) → какой зуб там сейчас и как он выглядит. */
/** Глубина зондирования от этого значения (мм) — карман: зуб попадает в слой «Пародонт» (норма — до 3 мм). */
export const PERIO_PROBLEM_MM = 4

export interface JawSlot {
  /** Номер зуба на этом месте: постоянный или молочный (55 на месте 15); null — на месте зуба нет (молочный прикус, моляры 6–8). */
  number: number | null
  look: JawLook
  /** Каналы лечили — видно красные каналы этого зуба и без режима «Корни». */
  canals: boolean
  /** На месте молочный зуб (51–85): на 3D он меньше, на местах 4–5 — молочный моляр (форма «шестёрки»). */
  primary: boolean
  /** Самая большая глубина зондирования у зуба, мм (пародонтальная карта); нет осмотра — не задано. */
  perioMm?: number
}

/** Вид зуба по состоянию карты; «под наблюдением» — только у здорового (у кариеса важнее кариес). */
export function lookOf(state: ToothState | null | undefined, endo: ToothEndo | null | undefined, watched = false): JawLook {
  switch (state) {
    case 'CARIES': return 'caries'
    case 'TREATING': return 'treating'
    case 'FILLING': return 'treated'
    case 'CROWN': return 'crown'
    case 'IMPLANT': return 'implant'
    case 'MISSING': return 'missing'
    default:
      if (watched) return 'watch'
      return endo && endo !== 'NONE' ? 'treated' : 'healthy'
  }
}

/**
 * 32 места челюсти → зуб и вид. Сменный и молочный прикус — как на карте (`toothAt`): молочный зуб стоит на месте
 * постоянного, на 3D — уменьшенный постоянный аналог (`primary`, см. primaryShape в atlas/geometry/realJaw.ts).
 */
export function jawSlots(teeth: readonly JawChartTooth[], dentition: Dentition, watched: ReadonlySet<number> = new Set(),
  planned: ReadonlySet<number> = new Set(), perio: ReadonlyMap<number, number> = new Map()): Map<number, JawSlot> {
  const byNumber = new Map(teeth.map((t) => [t.number, t]))
  const charted = teeth.map((t) => ({ number: t.number, state: t.state ?? undefined }))
  const out = new Map<number, JawSlot>()
  for (const slot of ALL_FDI) {
    const number = toothAt(slot, dentition, charted)
    if (number == null) { out.set(slot, { number: null, look: 'missing', canals: false, primary: false }); continue }
    const t = byNumber.get(number)
    let look = lookOf(t?.state, t?.endo, watched.has(number))
    // Зуб здоров на карте, но в плане есть работа — «В плане» (текущее состояние до лечения); больной зуб остаётся как есть
    if (look === 'healthy' && planned.has(number)) look = 'planned'
    const canals = Boolean(t?.endo && t.endo !== 'NONE') && look !== 'missing' && look !== 'implant'
    const perioMm = perio.get(number)
    out.set(slot, { number, look, canals, primary: isPrimaryTooth(number), ...(perioMm != null ? { perioMm } : {}) })
  }
  return out
}

/** Покраска для движка 3D: место челюсти → цвет, металл, спрятан ли зуб и видны ли каналы; не из слоя — бледный. */
export function jawPaint(slots: ReadonlyMap<number, JawSlot>, layer: JawLayer = 'all'): Map<number, JawPaint> {
  return new Map([...slots].map(([slot, s]) => {
    const paint: JawPaint = { ...JAW_PAINT[s.look], canals: s.canals }
    if (s.primary) paint.primary = true
    if (layer === 'canals' && s.canals) paint.glass = true
    if (layer !== 'all' && s.look !== 'missing' && !inLayer(s, layer)) paint.faded = true
    // Слой «Пародонт»: карман 4–5 мм — янтарный зуб, 6 мм и глубже — красный; остальные приглушены
    if (layer === 'perio' && (s.perioMm ?? 0) >= PERIO_PROBLEM_MM) paint.color = (s.perioMm ?? 0) >= 6 ? '#D3301F' : '#E3A21A'
    return [slot, paint]
  }))
}

/** Легенда: виды, которые есть у этого пациента, с числом зубов — «Кариес · 2». Пустые места молочного прикуса не считаем. */
export function jawLegend(slots: ReadonlyMap<number, JawSlot>): { look: JawLook; count: number }[] {
  const counts = new Map<JawLook, number>()
  for (const s of slots.values()) if (s.number != null) counts.set(s.look, (counts.get(s.look) ?? 0) + 1)
  return JAW_LOOKS.filter((l) => counts.has(l)).map((look) => ({ look, count: counts.get(look)! }))
}
