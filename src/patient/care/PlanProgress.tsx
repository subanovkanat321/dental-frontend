import type { Schemas } from '../../api/client'
import { somText } from '../../lib/time'
import type { T } from '../i18n'
import { showsProgress } from './progress'
import './care.css'

type Plan = Schemas['PlanOffersPatientPlan']

/**
 * «Ваше лечение» (2026-12-02): сколько процедур плана сделано (полоса), этапы, сколько осталось к оплате и что дальше —
 * всё с сервера (живой план клиники). Кнопка записи на следующий шаг — с услугой и врачом этапа; нет onBook — без неё
 * (страница плана по ссылке). onOpen — «Открыть план» (на главной и в «Моей улыбке»; в самом плане — нет).
 */
export function PlanProgress({ plan, t, onBook, onOpen, busy = false }: {
  plan: Plan; t: T; onBook?: () => void; onOpen?: () => void; busy?: boolean
}) {
  const p = plan.progress
  if (!p || !showsProgress(plan)) return null
  const percent = Math.round((p.done / p.total) * 100)
  const next = p.next
  const finished = !next
  return (
    <section className={`booking-card care-progress${finished ? ' finished' : ''}`} aria-label={t('progTitle')}>
      <div className="care-progress-head">
        <h2>{finished ? t('progFinished') : t('progTitle')}</h2>
        {plan.forName && <span className="hint">👤 {plan.forName}</span>}
      </div>
      <div className="care-bar" role="progressbar" aria-valuemin={0} aria-valuemax={p.total} aria-valuenow={p.done}
        aria-label={t('progBar', { p: percent })}>
        <span style={{ width: `${percent}%` }} />
      </div>
      <p className="care-progress-count"><strong>{t('progDone', { done: p.done, total: p.total })}</strong>
        {p.stagesTotal > 1 && <span className="hint"> · {t('progStages', { done: p.stagesDone, total: p.stagesTotal })}</span>}</p>
      {finished ? <p className="hint">{t('progFinishedHint')}</p> : (
        <>
          <p>{t('progNext', { what: next.tooth ? t('progNextTooth', { title: next.title ?? '', n: next.tooth }) : next.title ?? '' })}</p>
          {p.leftSom > 0 && <p className="hint">{t('progLeft', { som: somText(p.leftSom) })}</p>}
        </>
      )}
      {(onBook && !finished) || onOpen ? (
        <div className="care-progress-actions">
          {onBook && !finished && <button type="button" className="btn primary" disabled={busy} onClick={onBook}>{t('progBook')}</button>}
          {onOpen && <button type="button" className="btn" onClick={onOpen}>{t('progOpen')}</button>}
        </div>
      ) : null}
    </section>
  )
}
