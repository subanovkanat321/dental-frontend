import type { ReactNode } from 'react'

import { PLAN_KINDS, PLAN_WORK_RU, type PlanKind, type PlanWorkTexts, type ToothWork } from './planKinds'
import './toothGlyph.css'

/** Значок вида работы — тем же красным, что на зубе. */
function KindIcon({ kind }: { kind: PlanKind }) {
  return (
    <svg className="plan-work-icon" data-kind={kind} viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      {kind === 'FILLING' && <rect className="solid" x="4" y="4" width="8" height="8" rx="2.5" />}
      {kind === 'ENDO' && <path d="M5.5 2.5Q6 9 5 13.5M10.5 2.5Q10 9 11 13.5" className="thick" />}
      {kind === 'CROWN' && <path className="soft" d="M2.5 11V6Q2.5 3 5.5 3.5L8 4.5L10.5 3.5Q13.5 3 13.5 6V11Z" />}
      {kind === 'BRIDGE' && <path className="soft" d="M1.5 11V5H14.5V11M1.5 8H14.5M6 5V11M10 5V11" />}
      {kind === 'IMPLANT' && <path className="soft" d="M5 2.5H11V5L10 13.5Q8 15 6 13.5L5 5ZM5 7L11 6M5.3 9.5L10.7 8.5M5.6 12L10.4 11" />}
      {kind === 'EXTRACTION' && <path d="M3.5 3.5L12.5 12.5M12.5 3.5L3.5 12.5" className="thick" />}
      {kind === 'OTHER' && <circle cx="8" cy="8" r="5" strokeDasharray="2.4 1.8" />}
    </svg>
  )
}

/**
 * Легенда под зубами плана: только виды работы, которые есть в плане («Пломба · Каналы · Коронка · Имплант · Удаление»),
 * и «✓ сделано», если что-то уже сделано. Пустой план — ничего.
 */
export function PlanWorkLegend({ work, texts = PLAN_WORK_RU, className, title, children }: {
  work: ReadonlyMap<number, ToothWork>; texts?: PlanWorkTexts; className?: string
  /** подпись перед значками — у врача рядом с легендой карты («По плану:»), чтобы красную пломбу не спутать с бирюзовой */
  title?: string
  /** ещё значки в конце строки (номер этапа на листе плана) */
  children?: ReactNode
}) {
  const kinds = new Set<PlanKind>()
  let done = false
  for (const w of work.values()) {
    w.plan.forEach((k) => kinds.add(k))
    if (w.done.length) done = true
  }
  if (kinds.size === 0 && !done) return null
  return (
    <p className={`plan-work-legend${className ? ` ${className}` : ''}`} data-testid="plan-work-legend">
      {title && <span className="plan-work-title">{title}</span>}
      {PLAN_KINDS.filter((k) => kinds.has(k)).map((k) => (
        <span key={k} className="plan-work-key" data-kind={k}><KindIcon kind={k} />{texts[k]}</span>
      ))}
      {done && (
        <span className="plan-work-key" data-kind="done">
          <svg className="plan-work-icon done" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <circle cx="8" cy="8" r="6.5" /><path d="M5 8.2l2 2.1 4-4.4" />
          </svg>
          {texts.done}
        </span>
      )}
      {children}
    </p>
  )
}
