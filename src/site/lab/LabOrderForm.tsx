import { addDays, somText, todayIn } from '../../lib/time'
import { linkDayText, type LinkLang } from '../linkPage'
import { orderText } from './labOrderTexts'
import type { useLabOrder } from './useLabOrder'

/** Свой срок, сумма и комментарий лаборатории; наряд закрыт — только чтение. */
export function LabOrderForm({ order, lang, className = 'supplier-card' }: { order: ReturnType<typeof useLabOrder>; lang: LinkLang; className?: string }) {
  const tr = orderText(lang)
  const { page, due, setDue, price, setPrice, comment, setComment, busy, valid, saved, error, save } = order
  const today = todayIn()
  if (!page) return null
  if (page.state !== 'OPEN') {
    return !page.labDueOn && page.priceSom == null && !page.comment ? null : (
      <section className={className}>
        {page.labDueOn && <p><span className="hint">{tr('labDue')}:</span> {linkDayText(lang, page.labDueOn)}</p>}
        {page.priceSom != null && <p><span className="hint">{tr('price')}:</span> {somText(page.priceSom)}</p>}
        {page.comment && <p className="supplier-comment">{page.comment}</p>}
      </section>
    )
  }
  return (
    <section className={className} aria-label={tr('labDue')}>
      <h2>{tr('labDue')}</h2>
      <div className="supplier-days" role="group" aria-label={tr('labDue')}>
        <button type="button" className="btn" aria-pressed={due === addDays(today, 1)} onClick={() => setDue(addDays(today, 1))}>{tr('tomorrow')}</button>
        <button type="button" className="btn" aria-pressed={due === addDays(today, 3)} onClick={() => setDue(addDays(today, 3))}>{tr('in3')}</button>
        <label className="field supplier-date">
          <span className="sr-only">{tr('otherDay')}</span>
          <input type="date" min={today} value={due} aria-label={tr('otherDay')} onChange={(e) => setDue(e.target.value)} />
        </label>
      </div>
      <label className="field">
        <span>{tr('price')}</span>
        <input type="number" min={0} step={1} inputMode="numeric" value={price} placeholder={tr('optional')} onChange={(e) => setPrice(e.target.value)} />
      </label>
      <label className="field">
        <span>{tr('comment')}</span>
        <textarea rows={3} maxLength={500} value={comment} placeholder={tr('commentHint')} onChange={(e) => setComment(e.target.value)} />
      </label>
      <button type="button" className="btn primary" disabled={busy || !valid} onClick={() => void save()}>{tr('save')}</button>
      {saved && <p className="supplier-saved" role="status">{tr('saved')}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}
