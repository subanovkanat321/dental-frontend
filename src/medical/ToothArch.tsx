import { memo, useCallback, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'

import { hapticTick } from '../lib/telegram'
import { layoutJaw, TOP_BOX, type ArchJaw, type ArchTooth } from './archLayout'
import { isPrimaryTooth, LOWER_ROW, toothAt, UPPER_ROW, type Dentition } from './dentition'
import { afterPlan, type PlanPart, type ToothWork } from './planKinds'
import { useTeethView } from './teethView'
import type { Implant, ProsthesisKind } from './implants'
import './implants.css'
import { hasCanals, hasSurfaces, type Surface, type ToothEndo, type ToothState } from './toothStates'
import { isUpperJaw, spriteIndex, spriteShape, SPRITE_COUNT, TOP_CELL, TOP_URL, useSpritesOk } from './toothSprites'
import './toothArch.css'

/**
 * «Дуга» — зубная формула видом сверху: зубы-картинки жевательной поверхностью (тот же 3D-атлас, что кружок
 * поверхностей в редакторе, top.webp) стоят вдоль челюсти подковой, повёрнуты по дуге, щёчной стороной наружу;
 * моляры сзади, резцы спереди, номера снаружи дуги. Под зубами — мягкая десна и нёбо.
 *
 * Что делает зуб — решает хозяин, как и у «Рядов» (ToothFormula): {@link ArchInfo} — что нарисовать и прочитать
 * диктору, onTap — нажали зуб, onSweep — провели пальцем по нескольким зубам или нажали «Быстро: …» (нет — нельзя).
 * Клавиатура: Tab — на дугу, стрелки — по дуге, ↑/↓ при двух челюстях — на другую челюсть, Пробел/Enter — как нажатие.
 *
 * Чистый SVG и одна картинка-полоса (без three.js): 32 зуба — 32 вложенных svg с viewBox на свою клетку полосы.
 */

export type ArchInfo = {
  state?: ToothState
  surfaces?: readonly Surface[]
  endo?: ToothEndo | null
  /** то, что прочитает диктор: «Зуб 16: Пломба (МО), по плану» */
  label: string
  /** подсказка мышью */
  title?: string
  /** уголок плана: по плану / в процессе */
  plan?: 'planned' | 'progress' | null
  /** синяя точка: у зуба есть записи */
  records?: boolean
  /** оранжевая точка: есть заметка */
  note?: boolean
  /** число на зубе: несделанные этапы плана (план лечения у врача) или номер этапа (план у пациента) */
  count?: number
  /** зуб в плане: номер цветом плана, даже без числа (план пациента из одного этапа) */
  highlight?: boolean
  /** нельзя нажать (план только для просмотра — зуб без этапов) */
  disabled?: boolean
  /** работа по плану (planKinds): зуб рисуем «каким станет» — несделанное красным, сделанное обычным цветом и ✓ */
  work?: ToothWork | null
  /** имплант подробно (V442): наклонный — винт наклонно, мультиюнит — кольцо, скуловой/птеригоидный — своим цветом */
  implant?: Implant | null
  /** протез на дугу, в который входит зуб (V442): полоса вдоль дуги цветом вида */
  prosthesis?: { id: number; kind: ProsthesisKind } | null
  /** зуб — промежуточная часть протеза (понтик): пунктирная коронка */
  pontic?: boolean
  /** своё «нажато» для диктора (форма протеза: опора — да, остальное — нет); нет — по выбору */
  pressed?: boolean
}

export type ArchJawView = 'upper' | 'lower' | 'both'
type Jaw = ArchJawView

/** Подписи дуги: у врача — по-русски (по умолчанию), у пациента — из его i18n (ru/ky). */
export type ArchTexts = {
  /** подпись переключателя челюстей для скринридера */
  jaw: string
  upper: string
  lower: string
  both: string
  /** подсказка внутри дуги, когда зубы просто нажимают */
  hint: string
  right: string
  left: string
  /** выбор нескольких зубов: подсказки внутри дуги и строка «Быстро: …»; нет — по-русски */
  pick?: ArchPickTexts
}
export type ArchPickTexts = Record<'tap' | 'sweep' | 'quick' | 'quickName' | 'all' | 'rightSide' | 'leftSide' | 'front' | 'back' | 'picked', string>

const RU_PICK: ArchPickTexts = {
  tap: 'Нажимайте зубы — отметятся ✓', sweep: 'или проведите пальцем по нескольким', quick: 'Быстро:', quickName: 'Быстрый выбор',
  all: 'Вся челюсть', rightSide: 'Правая сторона', leftSide: 'Левая сторона', front: 'Передние', back: 'Жевательные', picked: 'Отмечено',
}
const RU_TEXTS: ArchTexts = {
  jaw: 'Челюсть', upper: 'Верхняя', lower: 'Нижняя', both: 'Обе', hint: 'Нажмите на зуб — откроется карточка', right: 'ПРАВАЯ', left: 'ЛЕВАЯ',
}
type Charted = { number?: number; state?: string }

const QUICK: [keyof ArchPickTexts, (n: number) => boolean][] = [
  ['all', () => true],
  ['rightSide', (n) => [1, 4, 5, 8].includes(Math.floor(n / 10))],
  ['leftSide', (n) => [2, 3, 6, 7].includes(Math.floor(n / 10))],
  ['front', (n) => n % 10 <= 3],
  ['back', (n) => n % 10 >= 4],
]

function wide(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(min-width: 900px)').matches
}

/**
 * @param picked выбранные зубы (несколько) — подсвечены бирюзовым
 * @param active зуб, открытый в редакторе, — подсвечен синим
 * @param multi идёт выбор нескольких зубов: aria-pressed — выбран ли зуб, можно провести пальцем
 * @param onSweep провели по зубам / «Быстро: …»: add — добавить к выбору (false — снять)
 * @param schematic схематичные зубы вместо картинок (план лечения — там зубы нарочно схемой)
 * @param initialJaw с какой челюсти начать (план пациента — там, где зубы плана); нет — на телефоне верхняя, на компьютере обе
 * @param texts подписи (план пациента — ru/ky); нет — по-русски
 * @param swipe можно ли выбирать проведением пальца (план лечения: включается кнопкой, иначе палец листает страницу — как в медкарте)
 * @param quickExtra свой чип последним в строке «Быстро:» (план лечения — «☐ Провести по нескольким»)
 * @param jawLock только эта челюсть, без переключателя (форма «Протез на имплантах» — челюсть выбирают в ней)
 */
export function ToothArch({ dentition = 'PERMANENT', teeth, info, picked, active, multi, onTap, onSweep, schematic = false,
  jawLabels = ['Верхняя челюсть', 'Нижняя челюсть'], initialJaw, texts = RU_TEXTS, swipe = true, quickExtra, jawLock }: {
  dentition?: Dentition
  teeth?: readonly Charted[]
  info: (n: number) => ArchInfo
  picked: readonly number[]
  active?: number | null
  multi: boolean
  onTap: (n: number) => void
  onSweep?: (numbers: number[], add: boolean) => void
  schematic?: boolean
  jawLabels?: readonly [string, string]
  initialJaw?: ArchJawView
  texts?: ArchTexts
  swipe?: boolean
  quickExtra?: ReactNode
  jawLock?: 'upper' | 'lower'
}) {
  const dragOn = Boolean(onSweep && multi && swipe)
  const [chosenJaw, setJaw] = useState<Jaw>(() => initialJaw ?? (wide() ? 'both' : 'upper'))
  const jaw: Jaw = jawLock ?? chosenJaw
  const row = (numbers: number[]) => numbers.map((n) => toothAt(n, dentition, teeth)).filter((n): n is number => n != null)
  const upperRow = row(UPPER_ROW)
  const lowerRow = row(LOWER_ROW)
  const key = `${upperRow.join()}|${lowerRow.join()}`
  // eslint-disable-next-line react-hooks/exhaustive-deps -- раскладка зависит только от набора номеров (key)
  const layout = useMemo(() => ({ upper: layoutJaw(upperRow, true), lower: layoutJaw(lowerRow, false) }), [key])
  // Эталон — постоянные зубы: молочная дуга рисуется мельче в той же рамке, а не растянутой на всю ширину
  const reference = useMemo(() => ({ upper: layoutJaw(UPPER_ROW, true), lower: layoutJaw(LOWER_ROW, false) }), [])
  const spritesOk = useSpritesOk()
  const photo = !schematic && spritesOk

  const shown: ('upper' | 'lower')[] = jaw === 'both' ? ['upper', 'lower'] : [jaw]
  const visible = shown.flatMap((j) => layout[j].teeth.map((t) => t.n))

  // Протянули палец по зубам — предпросмотр выбора, пока палец на экране
  const drag = useRef<{ id: number; start: number; set: number[]; add: boolean } | null>(null)
  const suppressClick = useRef(false)
  const [preview, setPreview] = useState<{ set: number[]; add: boolean } | null>(null)
  const isPicked = (n: number) => {
    const base = picked.includes(n)
    if (!preview || preview.set.length < 2 || !preview.set.includes(n)) return base
    return preview.add
  }

  const toothFromPoint = (e: ReactPointerEvent): number | null => {
    const el = (typeof document.elementFromPoint === 'function' ? document.elementFromPoint(e.clientX, e.clientY) : null) ?? (e.target as Element)
    const g = el instanceof Element ? el.closest('[data-tooth]') : null
    const n = g ? Number(g.getAttribute('data-tooth')) : NaN
    return Number.isFinite(n) ? n : null
  }
  const onDown = (n: number) => (e: ReactPointerEvent) => {
    // Проведение пальцем — только когда идёт выбор (multi): иначе палец на дуге листает страницу
    if (!dragOn || (e.pointerType === 'mouse' && e.button !== 0) || info(n).disabled) return
    // Палец «прилипает» к зубу, на котором начал (неявный захват у касания) — отпускаем: ведём по тем, что под пальцем
    const target = e.currentTarget as Element & { releasePointerCapture?: (id: number) => void; hasPointerCapture?: (id: number) => boolean }
    try {
      if (target.hasPointerCapture?.(e.pointerId)) target.releasePointerCapture?.(e.pointerId)
    } catch {
      /* нет захвата */
    }
    // С выбранного зуба ведут — снимать; но если выбран только он (нажали и повели дальше) — добавлять соседние
    const only = picked.length === 1 && picked[0] === n
    drag.current = { id: e.pointerId, start: n, set: [n], add: only || !(multi && picked.includes(n)) }
  }
  const onMove = (e: ReactPointerEvent) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const n = toothFromPoint(e)
    if (n == null || d.set.includes(n) || !visible.includes(n) || info(n).disabled) return
    d.set = [...d.set, n]
    hapticTick()
    setPreview({ set: d.set, add: d.add })
  }
  const onUp = (e: ReactPointerEvent) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    drag.current = null
    setPreview(null)
    if (d.set.length >= 2 && onSweep) {
      onSweep(d.set, d.add)
      // Отпустили палец — браузер пришлёт «нажатие» по зубу под ним: оно не считается
      suppressClick.current = true
      setTimeout(() => { suppressClick.current = false }, 0)
    }
  }
  const tap = (n: number) => {
    if (suppressClick.current) {
      suppressClick.current = false
      return
    }
    if (info(n).disabled) return
    onTap(n)
  }

  // Клавиатура: одна точка входа Tab (roving tabindex), стрелки — по дуге
  const refs = useRef(new Map<number, SVGGElement>())
  const setRef = useCallback((n: number, el: SVGGElement | null) => {
    if (el) refs.current.set(n, el)
    else refs.current.delete(n)
  }, [])
  const [focusN, setFocusN] = useState<number | null>(null)
  const tabStop = focusN != null && visible.includes(focusN) ? focusN : (active != null && visible.includes(active) ? active : visible[0])
  const move = (n: number) => {
    setFocusN(n)
    refs.current.get(n)?.focus()
  }
  const onKey = (n: number, j: 'upper' | 'lower') => (e: KeyboardEvent) => {
    const list = layout[j].teeth.map((t) => t.n)
    const i = list.indexOf(n)
    const other = j === 'upper' ? 'lower' : 'upper'
    const two = jaw === 'both'
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault()
      tap(n)
    } else if (e.key === 'ArrowRight' || (!two && e.key === 'ArrowDown')) {
      e.preventDefault()
      if (i < list.length - 1) move(list[i + 1]!)
    } else if (e.key === 'ArrowLeft' || (!two && e.key === 'ArrowUp')) {
      e.preventDefault()
      if (i > 0) move(list[i - 1]!)
    } else if (two && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && (e.key === 'ArrowDown') === (j === 'upper')) {
      e.preventDefault()
      const olist = layout[other].teeth.map((t) => t.n)
      const target = olist[Math.round((i / Math.max(1, list.length - 1)) * (olist.length - 1))]
      if (target != null) move(target)
    } else if (e.key === 'Home') {
      e.preventDefault()
      move(list[0]!)
    } else if (e.key === 'End') {
      e.preventDefault()
      move(list[list.length - 1]!)
    }
  }

  // Рамка рисунка: челюсти одна над другой (верхняя «∩» над нижней «U», как открытый рот)
  const frame = (j: 'upper' | 'lower') => {
    const b = layout[j].box
    const r = reference[j].box
    // Молочная дуга короче — рамка не уже 82 % постоянной: зубы мельче, а не растянуты на всю ширину
    const w = Math.max(b.w, r.w * 0.82)
    const h = b.h
    return { x: b.x + b.w / 2 - w / 2, y: b.y + b.h / 2 - h / 2, w, h }
  }
  const frames = shown.map(frame)
  const GAP = 2
  let y = 0
  const placed = shown.map((j, i) => {
    const f = frames[i]!
    const dy = y - f.y
    y += f.h + GAP
    return { j, f, dy }
  })
  const vx = Math.min(...frames.map((f) => f.x))
  const vw = Math.max(...frames.map((f) => f.x + f.w)) - vx
  const vh = y - GAP

  const pickedCount = picked.length
  const pick = texts.pick ?? RU_PICK
  const visibleQuick = QUICK.map(([key, test]) => {
    const set = visible.filter((n) => test(n) && !info(n).disabled)
    const all = set.length > 0 && set.every((n) => picked.includes(n))
    return { title: pick[key], set, all }
  })

  return (
    <div className="tooth-arch" data-jaw={jaw} data-dentition={dentition}>
      {!jawLock && (
        <div className="segments arch-jaws" role="group" aria-label={texts.jaw}>
          <button type="button" aria-pressed={jaw === 'upper'} onClick={() => setJaw('upper')}>{texts.upper}</button>
          <button type="button" aria-pressed={jaw === 'lower'} onClick={() => setJaw('lower')}>{texts.lower}</button>
          <button type="button" aria-pressed={jaw === 'both'} onClick={() => setJaw('both')}>{texts.both}</button>
        </div>
      )}
      <svg className="arch-svg" viewBox={`${vx} 0 ${vw} ${vh}`} data-photo={photo || undefined} data-drag={dragOn || undefined}
        onPointerMove={dragOn ? onMove : undefined} onPointerUp={dragOn ? onUp : undefined} onPointerCancel={dragOn ? onUp : undefined}
        onPointerLeave={dragOn ? onUp : undefined}>
        {placed.map(({ j, dy }) => (
          <JawView key={j} jaw={layout[j]} dy={dy} label={jawLabels[j === 'upper' ? 0 : 1]} texts={texts} drag={dragOn} photo={photo}
            info={info} isPicked={isPicked} active={active} multi={multi} tabStop={tabStop}
            setRef={setRef} onTap={tap} onDown={onDown} onKey={(n) => onKey(n, j)} onFocus={setFocusN} />
        ))}
      </svg>
      {onSweep && (
        <div className="arch-quick" role="group" aria-label={pick.quickName}>
          <span className="arch-quick-label">{pick.quick}</span>
          {visibleQuick.map(({ title, set, all }) => (
            <button key={title} type="button" className="source-chip" aria-pressed={all} disabled={set.length === 0}
              onClick={() => onSweep(set, !all)}>{title}</button>
          ))}
          {quickExtra}
        </div>
      )}
      {onSweep && <p className="arch-count" aria-live="polite">{pick.picked} · <b className="num">{pickedCount}</b></p>}
    </div>
  )
}

/** Одна челюсть: нёбо и десна, зубы, подписи «Верхняя челюсть», «ПРАВАЯ / ЛЕВАЯ». */
function JawView({ jaw, dy, label, texts, drag, photo, info, isPicked, active, multi, tabStop, setRef, onTap, onDown, onKey, onFocus }: {
  jaw: ArchJaw; dy: number; label: string; texts: ArchTexts; drag: boolean; photo: boolean
  info: (n: number) => ArchInfo; isPicked: (n: number) => boolean; active?: number | null; multi: boolean; tabStop?: number
  setRef: (n: number, el: SVGGElement | null) => void
  onTap: (n: number) => void; onDown: (n: number) => (e: ReactPointerEvent) => void; onKey: (n: number) => (e: KeyboardEvent) => void
  onFocus: (n: number) => void
}) {
  // Самая широкая строка подписи — около 46 мм
  const captionScale = Math.min(1, Math.max(0.5, (2 * jaw.inner - 3) / 46))
  const pick = texts.pick ?? RU_PICK
  const sideY = jaw.cy + (jaw.upper ? 8.5 : -8.5)
  return (
    <g role="group" aria-label={label} transform={`translate(0 ${dy})`} data-jaw={jaw.upper ? 'upper' : 'lower'}>
      <path className="arch-palate" d={jaw.palate} />
      <path className="arch-gum" d={jaw.curve} strokeWidth={jaw.gum} />
      {/* Подпись внутри дуги; у короткой молочной дуги — мельче, чтобы не наезжала на зубы */}
      <g className="arch-caption" aria-hidden="true"
        transform={captionScale < 1 ? `translate(${jaw.cx} ${jaw.cy}) scale(${captionScale}) translate(${-jaw.cx} ${-jaw.cy})` : undefined}>
        <text className="arch-title" x={jaw.cx} y={jaw.cy - (jaw.upper ? 2.2 : 4.2)}>{label}</text>
        <text className="arch-hint" x={jaw.cx} y={jaw.cy + (jaw.upper ? 1.8 : -0.2)}>{drag || multi ? pick.tap : texts.hint}</text>
        {drag && <text className="arch-hint" x={jaw.cx} y={jaw.cy + (jaw.upper ? 5 : 3)}>{pick.sweep}</text>}
        <text className="arch-side" x={jaw.cx - 15} y={sideY}>{texts.right}</text>
        <text className="arch-side" x={jaw.cx + 15} y={sideY}>{texts.left}</text>
      </g>
      <ProsthesisBands jaw={jaw} info={info} />
      {jaw.teeth.map((t) => {
        const i = info(t.n)
        const picked = isPicked(t.n)
        return (
          <ArchToothView key={t.n} t={t} info={i} picked={picked} active={active === t.n} photo={photo}
            pressed={i.pressed ?? (multi ? picked : active !== undefined ? active === t.n : undefined)} tabbable={tabStop === t.n}
            setRef={(el) => setRef(t.n, el)}
            onClick={() => onTap(t.n)} onPointerDown={onDown(t.n)} onKeyDown={onKey(t.n)} onFocus={() => onFocus(t.n)} />
        )
      })}
    </g>
  )
}

function ArchToothView({ t, info, picked, active, photo, pressed, tabbable, setRef, onClick, onPointerDown, onKeyDown, onFocus }: {
  t: ArchTooth; info: ArchInfo; picked: boolean; active: boolean; photo: boolean; pressed?: boolean; tabbable: boolean
  setRef: (el: SVGGElement | null) => void
  onClick: () => void; onPointerDown: (e: ReactPointerEvent) => void; onKeyDown: (e: KeyboardEvent) => void; onFocus: () => void
}) {
  const state = info.state ?? 'HEALTHY'
  const drawn = info.work ? afterPlan(state, info.endo, info.work) : null
  // Касательная вдоль дуги — пометки плана и записей по бокам номера
  const tx = -t.ny, ty = t.nx
  return (
    <g ref={setRef} className={`arch-tooth${picked ? ' picked' : ''}${active ? ' active' : ''}${info.count || info.highlight ? ' planned' : ''}`}
      data-tooth={t.n} data-state={state} role="button" tabIndex={tabbable ? 0 : -1} aria-label={info.label} aria-pressed={pressed}
      aria-disabled={info.disabled || undefined} onClick={onClick} onPointerDown={onPointerDown} onKeyDown={onKeyDown} onFocus={onFocus}>
      {info.title && <title>{info.title}</title>}
      <path className="arch-hit" d={t.hit} />
      <g transform={`translate(${t.x} ${t.y}) rotate(${t.angle})`}>
        {(picked || active) && <ellipse className="arch-halo" rx={t.w / 2 + 1.5} ry={t.d / 2 + 1.5} />}
        <g transform={t.mirror ? 'scale(-1 1)' : undefined}>
          <ArchGlyph n={t.n} w={t.w} d={t.d} state={drawn?.state ?? state} surfaces={info.surfaces} endo={drawn ? drawn.endo : info.endo}
            photo={photo} plan={drawn?.parts} implant={info.implant} pontic={info.pontic} />
        </g>
      </g>
      {(picked || active) && <rect className="arch-num-pill" x={t.lx - 3} y={t.ly - 2.05} width={6} height={4.1} rx={2.05} />}
      <text className="arch-num" x={t.lx} y={t.ly}>{t.n}</text>
      {info.plan && (
        <rect className={`arch-plan ${info.plan}`} data-plan={info.plan} x={t.lx - tx * 3.3 - 0.9} y={t.ly - ty * 3.3 - 0.9} width={1.8} height={1.8} rx={0.35} />
      )}
      {info.records && <circle className="arch-records" cx={t.lx + tx * 3.3} cy={t.ly + ty * 3.3} r={0.8} />}
      {drawn?.done && (
        <g className="arch-done" data-part="done" aria-hidden="true">
          <circle cx={t.lx + t.nx * 3} cy={t.ly + t.ny * 3} r={1.2} />
          <path d={`M${t.lx + t.nx * 3 - 0.6} ${t.ly + t.ny * 3}l.45 .5.85-.95`} />
        </g>
      )}
      {info.note && <circle className="arch-note" cx={t.lx + t.nx * 2.8} cy={t.ly + t.ny * 2.8} r={0.7} />}
      {info.count ? (
        <g className="arch-count-badge" aria-hidden="true">
          <circle cx={t.lx + tx * 3.4} cy={t.ly + ty * 3.4} r={1.5} />
          <text x={t.lx + tx * 3.4} y={t.ly + ty * 3.4}>{info.count}</text>
        </g>
      ) : null}
    </g>
  )
}

/**
 * Протез на дугу (V442): широкая полупрозрачная полоса по центрам зубов ряда и тонкая кромка снаружи — видно, какие зубы
 * под одним протезом; импланты-опоры — винтами под полосой, понтики — пунктирной коронкой. Нажатия проходят к зубам.
 */
function ProsthesisBands({ jaw, info }: { jaw: ArchJaw; info: (n: number) => ArchInfo }) {
  const runs: { id: number; kind: ProsthesisKind; teeth: ArchTooth[] }[] = []
  for (const t of jaw.teeth) {
    const p = info(t.n).prosthesis
    const last = runs[runs.length - 1]
    if (!p) continue
    if (last && last.id === p.id && last.teeth[last.teeth.length - 1] === jaw.teeth[jaw.teeth.indexOf(t) - 1]) last.teeth.push(t)
    else runs.push({ id: p.id, kind: p.kind, teeth: [t] })
  }
  if (runs.length === 0) return null
  return (
    <g aria-hidden="true">
      {runs.map((r) => {
        const width = Math.max(...r.teeth.map((t) => Math.max(t.w, t.d))) * 1.05
        const mid = r.teeth.map((t) => `${t.x.toFixed(2)} ${t.y.toFixed(2)}`)
        const edge = r.teeth.map((t) => `${(t.x + t.nx * (t.d / 2 + 0.9)).toFixed(2)} ${(t.y + t.ny * (t.d / 2 + 0.9)).toFixed(2)}`)
        return (
          <g key={r.id} data-prosthesis={r.kind} data-part="prosthesis">
            <path className="arch-prosthesis" d={`M${mid.join('L')}`} strokeWidth={width} />
            <path className="arch-prosthesis-edge" d={`M${edge.join('L')}`} />
          </g>
        )
      })}
    </g>
  )
}

/** Картинка формы из полосы вида сверху: зуб (его рамка TOP_BOX) — в прямоугольник w × d с центром в (0, 0). */
function TopSprite({ n, w }: { n: number; w: number }) {
  const shape = spriteShape(n)
  const [bx, by, bw, bh] = TOP_BOX[shape]
  const k = w / bw
  return (
    <svg x={-(bx + bw / 2) * k} y={-(by + bh / 2) * k} width={TOP_CELL * k} height={TOP_CELL * k}
      viewBox={`${spriteIndex(shape) * TOP_CELL} 0 ${TOP_CELL} ${TOP_CELL}`} preserveAspectRatio="none" overflow="hidden">
      <image href={TOP_URL} width={TOP_CELL * SPRITE_COUNT} height={TOP_CELL} />
    </svg>
  )
}

/**
 * Схематичный зуб сверху (план лечения и запасной рисунок, если картинки не загрузились): контур по группе —
 * резец лопаткой, клык ромбом, премоляр овалом с бороздкой, моляр квадратом с крестом борозд. Единичные координаты
 * (−1…1), щёчная сторона — вверху (как у картинки верхнего зуба); нижние — отражены.
 */
const SCHEMA: Record<'incisor' | 'canine' | 'premolar' | 'molar', { outline: string; grooves: string }> = {
  incisor: {
    outline: 'M-1 -.25Q-1 -1 0 -1Q1 -1 1 -.25Q.92 .55 .35 .95Q0 1.05 -.35 .95Q-.92 .55 -1 -.25Z',
    grooves: 'M-.82 -.42L.82 -.42',
  },
  canine: {
    outline: 'M0 -1Q.92 -.86 1 0Q.86 .86 0 1Q-.86 .86 -1 0Q-.92 -.86 0 -1Z',
    grooves: 'M-.7 -.05L0 -.35L.7 -.05',
  },
  premolar: {
    outline: 'M0 -1C.75 -1 1 -.6 1 0C1 .6 .75 1 0 1C-.75 1 -1 .6 -1 0C-1 -.6 -.75 -1 0 -1Z',
    grooves: 'M-.5 0L.5 0',
  },
  molar: {
    outline: 'M-.72 -1L.72 -1Q1 -1 1 -.72L1 .72Q1 1 .72 1L-.72 1Q-1 1 -1 .72L-1 -.72Q-1 -1 -.72 -1Z',
    grooves: 'M0 -.7L0 .7M-.7 0L.7 0',
  },
}

function kind(n: number): keyof typeof SCHEMA {
  const pos = n % 10
  if (pos <= 2) return 'incisor'
  if (pos === 3) return 'canine'
  if (pos <= 5 && !isPrimaryTooth(n)) return 'premolar'
  return 'molar'
}

function SchemaTooth({ n, w, d, outlineOnly }: { n: number; w: number; d: number; outlineOnly?: boolean }) {
  const s = SCHEMA[kind(n)]
  const flip = isUpperJaw(n) ? 1 : -1
  return (
    <g transform={`scale(${w / 2} ${(flip * d) / 2})`}>
      <path className="arch-schema" d={s.outline} />
      {!outlineOnly && <path className="arch-schema-groove" d={s.grooves} />}
    </g>
  )
}

/**
 * Зуб сверху с пометками состояния — в «родной» системе картинки: у верхнего зуба щёчная сторона вверху и
 * мезиальная справа, у нижнего щёчная внизу и мезиальная слева (поворот и зеркало — снаружи, у группы).
 */
const ArchGlyph = memo(function ArchGlyph({ n, w, d, state, surfaces, endo, photo, plan, implant, pontic }: {
  n: number; w: number; d: number; state: ToothState; surfaces?: readonly Surface[]; endo?: ToothEndo | null; photo: boolean
  /** что из плана — красным (data-plan="crown endo") */
  plan?: readonly PlanPart[]
  implant?: Implant | null
  pontic?: boolean
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const upper = isUpperJaw(n)
  const parts = hasSurfaces(state) && surfaces?.length ? surfaces : null
  const canals = endo && endo !== 'NONE' && hasCanals(state) ? endo : null
  const body = photo ? <TopSprite n={n} w={w} /> : <SchemaTooth n={n} w={w} d={d} />
  const hw = w / 2, hd = d / 2
  const mx = upper ? 1 : -1 // где мезиальная: справа у верхней картинки, слева у нижней
  const by = upper ? -1 : 1 // где щёчная
  const marks: ReactNode[] = []
  if (parts) {
    const sw = w * 0.26, sh = d * 0.26
    marks.push(
      <g key="s" className="arch-surf" data-part="surfaces">
        {parts.includes('O') && <ellipse data-surface="O" rx={w * 0.22} ry={d * 0.2} />}
        {parts.includes('M') && <rect data-surface="M" x={mx > 0 ? hw - sw : -hw} y={-hd} width={sw} height={d} />}
        {parts.includes('D') && <rect data-surface="D" x={mx > 0 ? -hw : hw - sw} y={-hd} width={sw} height={d} />}
        {parts.includes('B') && <rect data-surface="B" x={-hw} y={by < 0 ? -hd : hd - sh} width={w} height={sh} />}
        {parts.includes('L') && <rect data-surface="L" x={-hw} y={by < 0 ? hd - sh : -hd} width={w} height={sh} />}
      </g>,
    )
  }
  if (state === 'CARIES' && !parts) {
    marks.push(
      <g key="c" data-part="caries" className="arch-caries">
        <ellipse cx={w * 0.08} cy={d * 0.04} rx={w * 0.16} ry={d * 0.13} />
        <circle cx={-w * 0.2} cy={-d * 0.16} r={Math.min(w, d) * 0.07} />
      </g>,
    )
  }
  if (state === 'FILLING' && !parts) marks.push(<ellipse key="f" className="arch-filling" data-part="filling" rx={w * 0.27} ry={d * 0.23} />)
  if (state === 'CROWN') marks.push(<rect key="k" className="arch-crown-tint" data-part="crown-cap" x={-hw - 2} y={-hd - 2} width={w + 4} height={d + 4} />)
  const missing = state === 'MISSING'
  return (
    <g className="arch-glyph" data-state={state} data-plan={plan?.length ? plan.join(' ') : undefined} data-shape={spriteShape(n)} data-primary={isPrimaryTooth(n) || undefined}>
      {marks.length > 0 && (
        <defs>
          <mask id={`am${uid}`} maskUnits="userSpaceOnUse" x={-w} y={-d} width={2 * w} height={2 * d} style={{ maskType: 'alpha' }}>
            {body}
          </mask>
        </defs>
      )}
      <g className="arch-body" data-part="tooth">{body}</g>
      {missing && <g className="arch-missing" data-part="missing"><SchemaTooth n={n} w={w * 0.92} d={d * 0.92} outlineOnly /></g>}
      {marks.length > 0 && <g className="arch-marks" mask={`url(#am${uid})`}>{marks}</g>}
      {state === 'CROWN' && <ellipse className="arch-crown-line" data-part="crown" rx={hw * 0.98} ry={hd * 0.98} />}
      {state === 'IMPLANT' && <ImplantScrew w={w} d={d} implant={implant} />}
      {pontic && <ellipse className="arch-pontic" data-part="pontic" rx={hw * 0.9} ry={hd * 0.9} />}
      {state === 'TREATING' && !parts && <circle className="arch-treat" data-part="treating" r={Math.min(w, d) * 0.16} />}
      {canals && <Orifices n={n} w={w} d={d} endo={canals} />}
      {plan?.includes('other') && <circle className="arch-plan-other" data-part="plan-other" r={Math.min(w, d) * 0.3} />}
      {plan?.includes('extract') && (
        <path className="arch-plan-extract" data-part="plan-extract" d={`M${-hw * 0.8} ${-hd * 0.8}L${hw * 0.8} ${hd * 0.8}M${hw * 0.8} ${-hd * 0.8}L${-hw * 0.8} ${hd * 0.8}`} />
      )}
    </g>
  )
})

/**
 * Имплант сверху — винт во всю клетку зуба (владелец 2026-12-10: «кружок-мишень непонятен»): головка с шестигранником,
 * тело сужается к скруглённой верхушке, косые линии резьбы. Коронка над ним — бледной тенью (CSS, data-state=IMPLANT).
 * По плану — красным (data-plan~=implant), иначе металлом.
 */
function ImplantScrew({ w, d, implant }: { w: number; d: number; implant?: Implant | null }) {
  const s = Math.min(w, d)
  const len = s * 0.92
  const top = -len / 2, bottom = len / 2
  const headH = len * 0.18, headW = s * 0.62
  const b0 = s * 0.25, b1 = s * 0.14 // полуширина тела у головки и у верхушки
  const y0 = top + headH
  const body = `M${-b0} ${y0}L${-b1} ${bottom - b1}Q0 ${bottom + b1 * 0.6} ${b1} ${bottom - b1}L${b0} ${y0}Z`
  const threads = Array.from({ length: 4 }, (_, i) => {
    const y = y0 + (bottom - b1 - y0) * ((i + 0.6) / 4.4)
    const k = (y - y0) / (bottom - b1 - y0)
    const half = b0 + (b1 - b0) * k
    return `M${-half - 0.35} ${y + 0.45}L${half + 0.35} ${y - 0.45}`
  }).join('')
  // Наклонный (V442) — винт под углом ~30°, как дистальные импланты All-on-4; мультиюнит — кольцо вокруг головки
  const tilted = implant?.axis === 'TILTED'
  return (
    <g data-part="implant" className="arch-implant" data-kind={implant?.kind} data-axis={implant?.axis} data-top={implant?.top}
      transform={tilted ? 'rotate(30)' : undefined}>
      <path className="arch-screw" d={body} />
      <path className="arch-thread" d={threads} />
      <rect className="arch-screw" x={-headW / 2} y={top} width={headW} height={headH} rx={headH * 0.3} />
      <path className="arch-thread" d={hexPath(headH * 0.32, top + headH / 2)} />
      {implant?.top === 'MULTI_UNIT' && <circle className="arch-multi-unit" data-part="multi-unit" cy={top + headH / 2} r={headW * 0.62} />}
    </g>
  )
}

function hexPath(r: number, cy = 0): string {
  const pts = Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i
    return `${(r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`
  })
  return `M${pts.join('L')}Z`
}

/**
 * Каналы сверху — устья каналов: у моляра три точки, у верхнего первого премоляра две, у остальных одна.
 * «Пульпа удалена» — пустые фиолетовые кружки, «Каналы запломбированы» — залитые.
 */
function Orifices({ n, w, d, endo }: { n: number; w: number; d: number; endo: ToothEndo }) {
  const k = kind(n)
  const r = Math.max(0.55, Math.min(w, d) * 0.075)
  const by = isUpperJaw(n) ? -1 : 1
  const pts: [number, number][] = k === 'molar'
    ? [[-w * 0.18, by * d * 0.14], [w * 0.18, by * d * 0.14], [0, -by * d * 0.18]]
    : k === 'premolar' && isUpperJaw(n) && n % 10 === 4 ? [[0, by * d * 0.16], [0, -by * d * 0.16]] : [[0, 0]]
  return (
    <g className="arch-endo" data-part={endo === 'CANALS_FILLED' ? 'canals-filled' : 'pulp-removed'} data-endo={endo}>
      {pts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={r} />)}
    </g>
  )
}

/** Переключатель «Ряды / Дуга» в шапке карты. */
export function TeethViewSwitch({ className }: { className?: string }) {
  const [view, setView] = useTeethView()
  return (
    <div className={`segments teeth-view${className ? ` ${className}` : ''}`} role="group" aria-label="Вид зубов">
      <button type="button" aria-pressed={view === 'rows'} onClick={() => setView('rows')}>Ряды</button>
      <button type="button" aria-pressed={view === 'arch'} onClick={() => setView('arch')}>Дуга</button>
    </div>
  )
}
