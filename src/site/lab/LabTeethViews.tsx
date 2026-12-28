import { lazy, Suspense, useId, useState, type CSSProperties } from 'react'

import { hasWebGL } from '../../atlas/webgl'
import { ImplantScrew, Sprite } from '../../medical/ToothGlyph'
import { isMirrored, isUpperJaw, spriteIndex, SPRITE_META, spriteScale, spriteShape, useSpritesOk } from '../../medical/toothSprites'
import type { LinkLang } from '../linkPage'
import { shownTeeth } from './labTeethCodes'
import { drawnWorks, layout, segments, WORK_COLOR, type DrawnWork, type TeethWork } from './labTeethModel'
import { teethText } from './labTeethTexts'
import { LabToothMap } from './LabToothMap'
import { LabSwitch } from './LabUi'
import './labTeeth.css'

// three.js — своим чанком и только когда нажали «3D»: кабинет открывают с телефона
const LabTeeth3d = lazy(() => import('./LabTeeth3d'))

type View = 'map' | 'close' | 'solid'

/**
 * Зубы заказа в разном виде (2026-12-28, владелец: «зубы в разном виде показать, 3д штучки добавить»). «Схема» — где они на дуге,
 * «Вблизи» — крупно, чем станут: коронка, винир, вкладка, мост, имплант — цветом из наряда; «3D» — челюсть, которую можно повернуть.
 */
export function LabTeethViews({ lang, works }: { lang: LinkLang; works: readonly TeethWork[] }) {
  const t = teethText(lang)
  const [view, setView] = useState<View>('map')
  const [flat, setFlat] = useState(false)
  const drawn = drawnWorks(works)
  const teeth = shownTeeth(works.map((w) => w.teeth).filter(Boolean).join(', '))
  if (!teeth.length) return null
  const pick = (v: View) => {
    if (v === 'solid') setFlat(!hasWebGL())
    setView(v)
  }
  return (
    <div className="lab-views">
      <LabSwitch label={t('views')} value={view} onChange={pick} options={(['map', 'close', 'solid'] as const).map((value) => ({ value, label: t(value) }))} />
      {view === 'map' && <LabToothMap lang={lang} teeth={teeth} />}
      {view === 'close' && <CloseUp lang={lang} works={drawn} />}
      {view === 'solid' && (flat ? <p className="hint" role="status">{t('noGl')}</p> : (
        <Suspense fallback={<p className="hint" role="status">{t('loading')}</p>}><LabTeeth3d lang={lang} works={drawn} onFail={() => setFlat(true)} /></Suspense>
      ))}
    </div>
  )
}

function CloseUp({ lang, works }: { lang: LinkLang; works: DrawnWork[] }) {
  const t = teethText(lang)
  return (
    <>
      {works.map((w, i) => (
        <figure key={i} className="lab-close">
          <div role="img" aria-label={t('closeOf', { work: w.work, teeth: w.teeth.join(', ') })}>
            {(['upper', 'lower'] as const).map((jaw) => {
              // Вся челюсть в одну строку — номера с горошину: длинный ряд делим по середине, правая сторона и левая
              const teeth = w.teeth.filter((n) => isUpperJaw(n) === (jaw === 'upper'))
              const right = (n: number) => [1, 4].includes(Math.floor(n / 10))
              const rows = teeth.length > 9 ? [teeth.filter(right), teeth.filter((n) => !right(n))] : [teeth]
              return rows.map((row, i) => row.length > 0 && <JawStrip key={`${jaw}${i}`} groups={segments(row, jaw)} work={w} />)
            })}
          </div>
          <figcaption>
            {works.length > 1 && <strong>{w.work}</strong>}
            {/* У капы и пластинки цвета зуба нет — молчим, а не «не указан» */}
            {(w.shade || !['tray', 'ortho'].includes(w.look)) && (
              <span className="lab-close-shade">{w.color && <i style={{ background: w.color }} aria-hidden="true" />}{w.shade ? t('shade', { shade: w.shade }) : t('noShade')}</span>
            )}
            {w.pontics.length > 0 && <span className="hint small">{t('pontic')}</span>}
          </figcaption>
        </figure>
      ))}
      {works.some((w) => w.color) && <p className="hint small">{t('screen')}</p>}
    </>
  )
}

const H = 72
/** Зубы одной челюсти: подряд — вплотную, через пропуск — с зазором. */
function JawStrip({ groups, work: w }: { groups: number[][]; work: DrawnWork }) {
  const ok = useSpritesOk()
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
  const upper = isUpperJaw(groups[0]![0]!)
  const { spans, width } = layout(groups)
  const neck = upper ? 42.6 : 29.4
  // Линия середины коронок — для балки моста, дуги и капы
  const mid = upper ? 54 : 18
  return (
    <svg className="lab-strip" viewBox={`0 ${upper ? 0 : -11} ${width} ${H + 11}`} style={{ '--w': width } as CSSProperties} data-look={w.look}>
      {w.look === 'denture' && spans.map((s, i) => <rect key={i} className="lt-gum" x={s.from - 2} y={upper ? neck - 11 : neck - 5} width={s.to - s.from + 4} height={16} rx={7} />)}
      {w.look === 'bridge' && spans.map((s, i) => s.teeth.length > 1 && <rect key={i} className="lt-bar" x={s.teeth[0]!.at} y={mid - 4} width={s.teeth[s.teeth.length - 1]!.at - s.teeth[0]!.at} height={8} />)}
      {spans.flatMap((s) => s.teeth.map((t) => <Tooth key={t.n} id={`${id}${t.n}`} n={t.n} at={t.at} work={w} sprite={ok} />))}
      {w.look === 'tray' && spans.map((s, i) => <rect key={i} className="lt-tray" x={s.from - 1.5} y={upper ? neck - 1 : -1} width={s.to - s.from + 3} height={upper ? H - neck : neck + 2} rx={6} />)}
      {w.look === 'ortho' && spans.map((s, i) => <path key={i} className="lt-wire" d={`M${s.from} ${mid}H${s.to}`} />)}
      {spans.flatMap((s) => s.teeth.map((t) => <text key={t.n} x={t.at} y={upper ? H + 8 : -4} textAnchor="middle">{t.n}</text>))}
    </svg>
  )
}

/** Зуб с будущей работой: картинка из 3D-атласа, поверх — сама работа, обрезанная по форме зуба. */
function Tooth({ id, n, at, work: { look, color, pontics }, sprite }: { id: string; n: number; at: number; work: DrawnWork; sprite: boolean }) {
  const shape = spriteShape(n)
  const m = SPRITE_META[shape]
  const upper = isUpperJaw(n)
  const scale = spriteScale(n)
  // Коронка: от шейки до чуть дальше кончика
  const top = upper ? m.neck : m.tip - 3, height = Math.abs(m.tip - m.neck) + 3
  const at01 = (f: number) => m.neck + (m.tip - m.neck) * f
  const implant = look === 'implant'
  const floating = look === 'denture' || pontics.includes(n)
  const fill = color ?? WORK_COLOR
  const whole = !['tray', 'ortho', 'veneer', 'inlay'].includes(look)
  return (
    <g transform={`translate(${at} ${H / 2}) scale(${isMirrored(n) ? -scale : scale} ${scale}) translate(${-m.cx} ${-H / 2})`} data-tooth={n} data-pontic={pontics.includes(n) || undefined}>
      <defs>
        <mask id={`m${id}`} maskUnits="userSpaceOnUse" x="0" y="0" width="40" height={H} style={{ maskType: 'alpha' }}><Sprite index={spriteIndex(shape)} /></mask>
        <clipPath id={`k${id}`}><rect x="0" y={top} width="40" height={height} /></clipPath>
        {implant && <linearGradient id={`g${id}`} x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#5F7378" /><stop offset=".35" stopColor="#fff" /><stop offset=".6" stopColor="#C5D0D3" /><stop offset="1" stopColor="#5F7378" /></linearGradient>}
      </defs>
      {implant && <ImplantScrew m={m} gradient={`g${id}`} />}
      {sprite ? <g clipPath={implant || floating ? `url(#k${id})` : undefined}><Sprite index={spriteIndex(shape)} /></g>
        : <rect className="lt-plain" x={m.cx - m.hw} y={Math.min(m.neck, m.tip)} width={m.hw * 2} height={Math.abs(m.tip - m.neck)} rx={5} />}
      <g className={sprite ? 'lt-paint' : undefined} mask={sprite ? `url(#m${id})` : undefined} clipPath={`url(#k${id})`}>
        {whole && <rect x="0" y={top} width="40" height={height} fill={fill} />}
        {look === 'veneer' && <ellipse className="lt-edge" cx={m.cx} cy={at01(0.55)} rx={m.hw * 0.86} ry={Math.abs(m.tip - m.neck) * 0.47} fill={fill} />}
        {look === 'inlay' && <ellipse className="lt-edge" cx={m.cx} cy={at01(0.95)} rx={m.hw * 0.66} ry={Math.abs(m.tip - m.neck) * 0.36} fill={fill} />}
      </g>
      {whole && !floating && <path className="lt-margin" d={`M${m.cx - m.hw} ${m.neck}Q${m.cx} ${m.neck + (upper ? 2.4 : -2.4)} ${m.cx + m.hw} ${m.neck}`} />}
    </g>
  )
}
