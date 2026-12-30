import { CARIES_STAGES, numberedLabels, PARTS, UI, WISDOM, type AtlasMode, type AtlasView, type Lang, type PartId, type WisdomPosition } from './content'
import { fdiToIndex, toothTitle } from './fdi'
import { jawBoneAnchors, wisdomNerveAnchor } from './geometry/boneModel'
import { toothTip, wisdomAnchor } from './geometry/jawModel'
import { realJawAnchors, realToothTip } from './geometry/realJaw'
import { realWisdomAnchors } from './geometry/realWisdom'
import { ARCH_PLANS, archSinus, canalPolyline, liftSinus, type ArchId } from './geometry/archModel'

/** Метка на экране: номер, часть (для подписи) и точка в 3D. */
export interface ShownLabel {
  key: string
  n: number | string
  part?: PartId
  title?: string
  at: readonly [number, number, number]
}

/** Точка нерва на ровной челюсти: под молярами слева (evenNerve; совпадение держит evenRoots.test.ts). */
export const EVEN_NERVE = [2.79, -3.34, -4.95] as const

/** Короткие подписи меток кости и нерва (на кнопке-метке). */
const SHORT: Record<'jawbone' | 'nerve' | 'sinus' | 'bone' | 'gum', Record<Lang, string>> = {
  jawbone: { ru: 'кость', ky: 'сөөк' },
  nerve: { ru: 'нерв', ky: 'нерв' },
  sinus: { ru: 'пазуха', ky: 'көңдөй' },
  bone: { ru: 'кость', ky: 'сөөк' },
  gum: { ru: 'десна', ky: 'бил' },
}

/**
 * Метки текущего вида: на разрезе — части по номерам, на челюсти — номер зуба (и с «Корни и нерв» — нерв,
 * кость, пазуха; номер зуба всегда первый), у мудрости — 38, 47, кость, десна и нерв.
 */
export function atlasLabels(view: AtlasView, mode: AtlasMode, fdi: number | null, wisdom: WisdomPosition, lang: Lang, roots = false, arch: ArchId = 'all4-lower', anatomy = true, stage = 1, even = false): ShownLabel[] {
  if (view === 'braces') return []
  if (view === 'arch') {
    // «Импланты»: что обходят импланты — нерв у выхода из кости (снизу) или пазуха (сверху), слева у пациента
    if (ARCH_PLANS[arch].upper) {
      // Синус-лифтинг — своя пазуха над местом зуба (дно приподнято)
      const s = ARCH_PLANS[arch].site ? liftSinus(1) : archSinus()
      return [{ key: 'asinus', n: SHORT.sinus[lang], part: 'sinus', at: [s.center[0], s.center[1] + s.radii[1] * 0.5, s.center[2]] }]
    }
    const canal = canalPolyline()[0]!
    return [{ key: 'anerve', n: SHORT.nerve[lang], part: 'nerve', at: canal[canal.length - 2]! }]
  }
  if (view === 'tooth') return numberedLabels(mode, stage).map((l) => ({ key: `${mode}-${l.part}`, n: l.n, part: l.part, at: l.at }))
  if (view === 'jaw') {
    const out: ShownLabel[] = fdi != null && fdiToIndex(fdi) != null ? [{ key: `fdi-${fdi}`, n: fdi, title: toothTitle(fdi, lang), at: (anatomy ? realToothTip : toothTip)(fdi) }] : []
    // Ровная челюсть «Для пациента»: кости и пазух в ней нет — подписан только нерв
    if (roots && even) out.push({ key: 'jnerve', n: SHORT.nerve[lang], part: 'nerve', at: EVEN_NERVE })
    else if (roots) {
      const a = anatomy ? realJawAnchors() : jawBoneAnchors()
      for (const part of ['nerve', 'jawbone', 'sinus'] as const) out.push({ key: `j${part}`, n: SHORT[part][lang], part, at: a[part] })
    }
    return out
  }
  if (anatomy) {
    const a = realWisdomAnchors(wisdom)
    return [
      { key: 'w38', n: 38, title: toothTitle(38, lang), at: a.w38 },
      { key: 'w37', n: 37, title: toothTitle(37, lang), at: a.w37 },
      { key: 'wbone', n: SHORT.bone[lang], part: 'bone', at: a.bone },
      { key: 'wnerve', n: SHORT.nerve[lang], part: 'nerve', at: a.nerve },
    ]
  }
  return [
    { key: 'w38', n: 38, title: toothTitle(38, lang), at: wisdomAnchor(wisdom) },
    { key: 'w37', n: 37, title: toothTitle(37, lang), at: [0, 0.62, 0.45] },
    { key: 'wbone', n: SHORT.bone[lang], part: 'bone', at: [-1.75, -1.15, 0.76] },
    { key: 'wgum', n: SHORT.gum[lang], part: 'gum', at: [-1.95, 0.06, 0.78] },
    { key: 'wnerve', n: SHORT.nerve[lang], part: 'nerve', at: wisdomNerveAnchor(wisdom) },
  ]
}

export function infoText(view: AtlasView, mode: AtlasMode, stage: number, part: PartId | null, fdi: number | null, wisdom: WisdomPosition, lang: Lang): { name: string; text: string } | null {
  if (view === 'wisdom') {
    const w = WISDOM.find((x) => x.id === wisdom)!
    return part ? PARTS[part][lang] : { name: `${UI[lang].wisdom}: ${w[lang].name}`, text: w[lang].text }
  }
  if (part) return PARTS[part][lang]
  if (view === 'jaw') return fdi != null ? { name: toothTitle(fdi, lang), text: UI[lang].jawHint } : { name: UI[lang].jaw, text: UI[lang].jawHint }
  if (mode === 'caries') {
    const s = CARIES_STAGES[stage]!
    return { name: `${PARTS.caries[lang].name}: ${s[lang].name.toLowerCase()}`, text: s[lang].text }
  }
  if (mode === 'healthy') return { name: UI[lang].tooth, text: UI[lang].hint }
  const main: Record<Exclude<AtlasMode, 'healthy' | 'caries'>, PartId> = { endo: 'gutta', filling: 'filling', crown: 'crown', implant: 'implant' }
  return PARTS[main[mode]][lang]
}


/** Метка на экране для раскладки: точка модели (x, y — CSS-пиксели), размер кружка или плашки и видна ли она. */
export interface LabelBox {
  x: number
  y: number
  w: number
  h: number
  visible: boolean
}

/** Где нарисовать метку: центр и отодвинута ли она от своей точки (тогда к точке ведёт линия-выноска). */
export interface PlacedLabel {
  x: number
  y: number
  moved: boolean
}

/**
 * Раскладка меток без наложения (2026-12-18, владелец: номера «налезают друг на друга кучей»). Метка стоит на своей
 * точке модели; если плашки пересекаются (с зазором gap), их расталкиваем вдоль линии между центрами — по чуть-чуть
 * за проход, пока не разойдутся, — и держим внутри кадра. Сдвинутая метка соединяется со своей точкой выноской.
 * Чистая функция без DOM: одинаковый вход — одинаковый ответ (метки не «дрожат» от кадра к кадру), её проверяют тесты.
 * Скрытые метки не мешают остальным.
 */
export function spreadLabels(items: readonly LabelBox[], width: number, height: number, gap = 6): PlacedLabel[] {
  const pos = items.map((b) => ({ x: b.x, y: b.y }))
  const clamp = (i: number) => {
    const b = items[i]!, p = pos[i]!
    if (width > b.w) p.x = Math.min(width - b.w / 2, Math.max(b.w / 2, p.x))
    if (height > b.h) p.y = Math.min(height - b.h / 2, Math.max(b.h / 2, p.y))
  }
  const live = items.map((b, i) => (b.visible ? i : -1)).filter((i) => i >= 0)
  for (const i of live) clamp(i)
  for (let pass = 0; pass < 80; pass++) {
    let moved = false
    for (let a = 0; a < live.length; a++) {
      for (let c = a + 1; c < live.length; c++) {
        const i = live[a]!, j = live[c]!
        const pi = pos[i]!, pj = pos[j]!
        const ox = (items[i]!.w + items[j]!.w) / 2 + gap - Math.abs(pi.x - pj.x)
        const oy = (items[i]!.h + items[j]!.h) / 2 + gap - Math.abs(pi.y - pj.y)
        if (ox <= 0 || oy <= 0) continue
        moved = true
        // Направление — от одной метки к другой; совпали точно — по порядку (первая вверх-влево), чтобы ответ был один
        let dx = pj.x - pi.x, dy = pj.y - pi.y
        const len = Math.hypot(dx, dy)
        if (len < 0.5) { dx = 0.6; dy = 0.8 } else { dx /= len; dy /= len }
        // Расталкиваем по оси, где разойтись короче (как раздвигают подписи на карте), половину — каждой
        const step = Math.min(ox / Math.max(Math.abs(dx), 0.2), oy / Math.max(Math.abs(dy), 0.2)) / 2 + 0.5
        pi.x -= dx * step; pi.y -= dy * step
        pj.x += dx * step; pj.y += dy * step
        clamp(i); clamp(j)
      }
    }
    if (!moved) break
  }
  return items.map((b, i) => ({ x: pos[i]!.x, y: pos[i]!.y, moved: b.visible && Math.hypot(pos[i]!.x - b.x, pos[i]!.y - b.y) > 2 }))
}
