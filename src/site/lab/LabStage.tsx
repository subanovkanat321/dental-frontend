import type { LinkLang } from '../linkPage'
import { appText, shortDay, weekday } from './labAppTexts'
import { whenOf, type Stage } from './labData'
import { LabIcon } from './LabIcon'
import { ownText, STATUSES, type OwnStatus } from './labOwnTexts'

/** «В работе», «Готово»… — цвет один и тот же в списке, на доске, в карточке заказа и на страницах по ссылке. */
export function StageBadge({ lang, stage }: { lang: LinkLang; stage: Stage }) {
  return <span className={`lab-stage is-${stage}`}>{stage === 'NEW' ? appText(lang)('NEW') : ownText(lang)(stage)}</span>
}

/** Срок: «сегодня», «завтра», «просрочено · 24 дек», дальше — день недели и число. */
export function DueBadge({ lang, today, dueOn }: { lang: LinkLang; today: string; dueOn?: string }) {
  const tr = appText(lang)
  const when = whenOf(dueOn, today)
  if (when === 'none') return <span className="lab-due is-none">{tr('none')}</span>
  const day = shortDay(lang, dueOn!)
  const text = when === 'late' ? `${tr('late')} · ${day}` : when === 'today' || when === 'tomorrow' ? tr(when) : `${weekday(lang, dueOn!).name}, ${day}`
  return <span className={`lab-due is-${when}`}><LabIcon name="clock" size={14} />{text}</span>
}

/** Путь работы шагами: пройденное — с галочкой, нажали любой — состояние сохранилось сразу. */
export function Stepper({ lang, today, busy, stage, dueOn, onPick }: { lang: LinkLang; today: string; busy: boolean; stage: Stage; dueOn?: string; onPick: (status: OwnStatus) => void }) {
  const own = ownText(lang)
  const at = STATUSES.indexOf(stage as OwnStatus)
  return (
    <>
      <div className="lab-steps-row" role="group" aria-label={own('status')}>
        {STATUSES.map((s, i) => (
          <button key={s} type="button" className={`is-${s}${i < at ? ' is-past' : ''}`} aria-pressed={i === at} disabled={busy} onClick={() => onPick(s)}>
            <span className="lab-step-dot" aria-hidden="true">{i < at ? <LabIcon name="check" size={16} /> : i + 1}</span><span>{own(s)}</span>
          </button>
        ))}
      </div>
      {stage !== 'DONE' && stage !== 'SHIPPED' && dueOn && <p className="lab-nowline"><span className="hint">{appText(lang)('due')}:</span><DueBadge lang={lang} today={today} dueOn={dueOn} /></p>}
    </>
  )
}
