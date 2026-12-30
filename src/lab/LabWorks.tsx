import { useState, type CSSProperties } from 'react'

import type { LabPrice } from '../lib/labSite'
import { perText } from '../lib/labSite'
import { somText } from '../lib/time'
import { toothImage } from '../lib/toothImages'
import { materialOf, pricesFor } from './labPriceList'
import { OrthoFields } from './OrthoFields'
import { KINDS, VITA_SHADES, defaultQuantity, perTooth, teethOf } from './text'
import { quantityOf, type WorkDraft } from './workDraft'

/** Четверти челюстей по FDI — как смотрит врач на пациента: справа налево сверху, потом снизу. */
const QUADRANTS: { label: string; teeth: number[] }[] = [
  { label: 'Верх справа', teeth: [18, 17, 16, 15, 14, 13, 12, 11] },
  { label: 'Верх слева', teeth: [21, 22, 23, 24, 25, 26, 27, 28] },
  { label: 'Низ справа', teeth: [48, 47, 46, 45, 44, 43, 42, 41] },
  { label: 'Низ слева', teeth: [31, 32, 33, 34, 35, 36, 37, 38] },
]

/** Мини-формула: нажали зуб — добавился в «Зубы» (или убрался); номера в поле — по возрастанию. */
export function MiniFormula({ teeth, onChange }: { teeth: string; onChange: (teeth: string) => void }) {
  const picked = teethOf(teeth)
  const toggle = (n: number) => {
    const next = picked.includes(n) ? picked.filter((t) => t !== n) : [...picked, n].sort((a, b) => a - b)
    onChange(next.join(', '))
  }
  return (
    <div className="lab-formula" role="group" aria-label="Зубы на формуле">
      {QUADRANTS.map((q) => (
        <div key={q.label} className={toothImage(q.teeth[0]!).upper ? 'lab-formula-q upper' : 'lab-formula-q'} role="group" aria-label={q.label}>
          {q.teeth.map((n) => (
            <button key={n} type="button" className="lab-tooth" aria-pressed={picked.includes(n)} onClick={() => toggle(n)}>
              <span className="lab-tooth-img" aria-hidden="true">
                <img src={toothImage(n).src} alt="" draggable={false} className={toothImage(n).mirror ? 'mirror' : undefined}
                  style={{ '--edge': toothImage(n).edge } as CSSProperties} onError={(e) => { e.currentTarget.hidden = true }} />
              </span>
              <span>{n}</span>
            </button>
          ))}
        </div>
      ))}
    </div>
  )
}

/** Количество: −/+ по 44px, посередине число. */
export function Stepper({ value, onChange, label, min = 1, max = 99 }: {
  value: number
  onChange: (n: number) => void
  label: string
  min?: number
  max?: number
}) {
  return (
    <div className="lab-stepper" role="group" aria-label={label}>
      <button type="button" aria-label={`${label}: меньше`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}>−</button>
      <output aria-live="polite" aria-label={label}>{value}</output>
      <button type="button" aria-label={`${label}: больше`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))}>＋</button>
    </div>
  )
}

/**
 * Блок одной работы: «Работа 2» и «Убрать» (если работ больше одной), вид кнопками, зубы полем и на мини-формуле, количество
 * степпером, материал и цвет (кнопки VITA в одну строку с прокруткой, своё — полем). У ортодонтии вместо материала — аппарат.
 * short — короткий заказ: вид и зубы; материал — если он уже известен, количество и цвет — в полной форме.
 */
export function WorkEditor({ index, total, work: w, short = false, prices = [], onChange, onRemove, error }: {
  index: number
  total: number
  /** Прайс выбранной лаборатории, если она его открыла */
  prices?: readonly LabPrice[]
  work: WorkDraft
  short?: boolean
  onChange: (w: WorkDraft) => void
  onRemove: () => void
  /** Ошибка сервера по полю этой работы (kind, kindNote, teeth, shade, quantity) */
  error: (field: string) => string | undefined
}) {
  const [formula, setFormula] = useState(false)
  // Уже известный материал («м.к» из расхода) виден и в короткой форме — и не пропадает, пока его переписывают
  const [material] = useState(Boolean(w.kindNote))
  const set = (patch: Partial<WorkDraft>) => onChange({ ...w, ...patch })
  const name = `Работа ${index + 1}`
  const kindId = `lab-kind-${w.key}`
  const fitting = pricesFor(w.kind, prices)
  const ortho = w.kind === 'ORTHO'
  // «Верх, винт» и «розовый» — об аппарате, «цирконий» и «A2» — о зубе: в другую работу они не переходят
  const kindTo = (kind: WorkDraft['kind']) => set({ kind, priced: undefined, ...((kind === 'ORTHO') !== ortho && { kindNote: '', shade: '' }) })
  const problem = error('kind') ?? error('kindNote') ?? error('teeth') ?? error('quantity') ?? error('shade')
  return (
    <fieldset className="lab-work" aria-label={name}>
      <div className="lab-work-head">
        <strong id={kindId}>{total > 1 ? name : short ? 'Что делает техник' : 'Работа'}</strong>
        {total > 1 && <button type="button" className="btn small" data-tone="bad" onClick={onRemove} aria-label={`Убрать: ${name}`}>Убрать</button>}
      </div>
      <div className="chips-pick" role="group" aria-label="Вид работы">
        {KINDS.map(([k, label]) => (
          <button key={k} type="button" className="chip" aria-pressed={w.kind === k} onClick={() => kindTo(k)}>{label}</button>
        ))}
      </div>
      {ortho && <OrthoFields work={w} prices={fitting} onChange={set} />}
      {!ortho && fitting.length > 0 && (
        <div className="field lab-priced">
          <span>По прайсу лаборатории</span>
          <div className={short ? 'chips-pick lab-shade-row' : 'chips-pick'} role="group" aria-label="По прайсу лаборатории">
            {fitting.map((p) => {
              const on = w.priced?.name === p.name
              return (
                <button key={p.name} type="button" className="chip" aria-pressed={on} onClick={() => set(on ? { priced: null } : { priced: p, kindNote: materialOf(w.kind, p.name) })}>
                  {p.name}{p.priceSom != null && <span className="num hint">{somText(p.priceSom)}{perText(p.per, 'ru') && ` ${perText(p.per, 'ru')}`}</span>}
                </button>
              )
            })}
          </div>
        </div>
      )}
      <div className="lab-work-teeth">
        <label className="field"><span>Зубы <span className="hint">— {ortho ? 'если нужны' : 'пусто: вся челюсть'}</span></span>
          <input aria-label="Зубы" placeholder="Например: 11, 21" value={w.teeth} inputMode="numeric" autoComplete="off"
            onChange={(e) => set({ teeth: e.target.value })} /></label>
        {!short && (
          <div className="field"><span>Количество</span>
            <Stepper label="Количество" value={quantityOf(w)} onChange={(n) => set({ qty: n })} /></div>
        )}
      </div>
      <button type="button" className="link lab-formula-toggle" aria-expanded={formula} onClick={() => setFormula(!formula)}>
        {formula ? 'Скрыть формулу' : 'Выбрать на формуле'}
      </button>
      {formula && <MiniFormula teeth={w.teeth} onChange={(teeth) => set({ teeth })} />}
      {w.qty != null && w.kind && perTooth(w.kind) && w.qty !== defaultQuantity(w.kind, w.teeth) && (
        <p className="hint small">Зубов {teethOf(w.teeth).length}, количество — {w.qty}. <button type="button" className="link" onClick={() => set({ qty: null })}>По зубам</button></p>
      )}
      {!ortho && (!short || material || w.kind === 'OTHER') && <label className="field"><span>{w.kind === 'OTHER' ? 'Какая работа' : 'Материал'} {w.kind !== 'OTHER' && <span className="hint">— необязательно</span>}</span>
        <input aria-label={w.kind === 'OTHER' ? 'Какая работа' : 'Материал'} placeholder={w.kind === 'OTHER' ? 'Временные коронки' : 'Цирконий, е-макс'}
          value={w.kindNote} maxLength={80} required={w.kind === 'OTHER'} autoComplete="off" onChange={(e) => set({ kindNote: e.target.value, priced: null })} /></label>}
      {!ortho && !short && <div className="field lab-shade">
        <span id={`lab-shade-${w.key}`}>Цвет (шкала VITA) <span className="hint">— необязательно</span></span>
        <div className="chips-pick lab-shade-row" role="group" aria-labelledby={`lab-shade-${w.key}`}>
          {VITA_SHADES.map((s) => (
            <button key={s} type="button" className="chip" aria-pressed={w.shade === s} onClick={() => set({ shade: w.shade === s ? '' : s })}>{s}</button>
          ))}
        </div>
        <input aria-label="Цвет (шкала VITA)" placeholder="Или своё: A2/A3, 2M2" value={w.shade} maxLength={20} autoComplete="off"
          onChange={(e) => set({ shade: e.target.value })} />
      </div>}
      {problem && <p className="error">{problem}</p>}
    </fieldset>
  )
}
