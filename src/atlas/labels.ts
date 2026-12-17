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
export function atlasLabels(view: AtlasView, mode: AtlasMode, fdi: number | null, wisdom: WisdomPosition, lang: Lang, roots = false, arch: ArchId = 'all4-lower', anatomy = true): ShownLabel[] {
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
  if (view === 'tooth') return numberedLabels(mode).map((l) => ({ key: `${mode}-${l.part}`, n: l.n, part: l.part, at: l.at }))
  if (view === 'jaw') {
    const out: ShownLabel[] = fdi != null && fdiToIndex(fdi) != null ? [{ key: `fdi-${fdi}`, n: fdi, title: toothTitle(fdi, lang), at: (anatomy ? realToothTip : toothTip)(fdi) }] : []
    if (roots) {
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

