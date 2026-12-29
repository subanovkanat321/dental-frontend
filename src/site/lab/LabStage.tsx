import type { LinkLang } from '../linkPage'
import { appText, shortDay, stageName, weekday } from './labAppTexts'
import { whenOf, type Stage } from './labData'
import { LabIcon } from './LabIcon'
import { hourOf, ownText, STATUSES, type OwnStatus } from './labOwnTexts'

/** «В работе», «Готово»… — цвет один и тот же в списке, на доске, в карточке заказа и на страницах по ссылке. short — в тесной строке. */
export function StageBadge({ lang, stage, short = false }: { lang: LinkLang; stage: Stage; short?: boolean }) {
  return <span className={`lab-stage is-${stage}`}>{stageName(lang, stage, short)}</span>
}

/** Срок: «сегодня, 15:00», «завтра», «просрочено · 24 дек», дальше — день недели и число. */
export function DueBadge({ lang, today, dueOn, dueAt }: { lang: LinkLang; today: string; dueOn?: string; dueAt?: string }) {
  const tr = appText(lang)
  const when = whenOf(dueOn, today)
  if (when === 'none') return <span className="lab-due is-none">{tr('none')}</span>
  const day = shortDay(lang, dueOn!)
  // На самом узком экране слово «Просрочено» прячет labApp.css: рядом кнопка, а красное число и так понятно
  const text = when === 'late' ? <span><span className="lab-late-word">{tr('late')} · </span>{day}</span>
    : when === 'today' || when === 'tomorrow' ? tr(when) : `${weekday(lang, dueOn!).name}, ${day}`
  // Просрочено — важен день, а не час, к которому не успели
  return <span className={`lab-due is-${when}`}><LabIcon name="clock" size={14} /><span>{text}{dueAt && when !== 'late' && `, ${hourOf(dueAt)}`}</span></span>
}

/** Путь работы шагами: пройденное — с галочкой, нажали любой — состояние сохранилось сразу. */
export function Stepper({ lang, today, busy, stage, dueOn, dueAt, onPick }: { lang: LinkLang; today: string; busy: boolean; stage: Stage; dueOn?: string; dueAt?: string; onPick: (status: OwnStatus) => void }) {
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
      {stage !== 'DONE' && stage !== 'SHIPPED' && dueOn && <p className="lab-nowline"><span className="hint">{appText(lang)('due')}:</span><DueBadge lang={lang} today={today} dueOn={dueOn} dueAt={dueAt} /></p>}
    </>
  )
}
