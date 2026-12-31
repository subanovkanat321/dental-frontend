import type { Schemas } from '../../api/client'
import { addDays, somNumber, somText, todayIn } from '../../lib/time'
import type { LinkLang } from '../linkPage'
import { shortDay } from './labAppTexts'
import { useMoney } from './labContext'
import { stageText, taskTime } from './labStageTexts'
import { teamText } from './labTeamTexts'

export type LabTask = Schemas['LabTeamViewsTask']

/** «Новое», «В работе», «На паузе», «Готово» — цветом и словом. */
export function TaskBadge({ task: t, lang }: { task: LabTask; lang: LinkLang }) {
  const off = !t.live && t.status !== 'DONE'
  const paused = t.status === 'IN_WORK' && t.startedAt != null && !t.running
  return <span className={`lab-stage is-${off || paused ? 'off' : t.status}`}>{off ? teamText(lang)('cancelled') : paused ? stageText(lang)('PAUSED') : teamText(lang)(t.status)}</span>
}

/** Задание строкой: что сделать, количество и сумма, срок, состояние. Общий вид для техника и руководителя лаборатории. */
export function TaskText({ task, lang, title }: { task: LabTask; lang: LinkLang; title: string }) {
  const tr = teamText(lang)
  const off = !task.live && task.status !== 'DONE'
  const active = !off && task.status !== 'DONE' && !task.waiting
  const today = todayIn()
  const money = useMoney()
  const late = active && task.dueOn != null && task.dueOn < today
  const soon = active && (task.dueOn === today ? 'today' : task.dueOn === addDays(today, 1) ? 'tomorrow' : null)
  const time = off ? null : taskTime(lang, task)
  return (
    <>
      <span className="lab-board-top">
        <strong>{title}</strong>
        {!task.waiting && <TaskBadge task={task} lang={lang} />}
      </span>
      {((active && task.urgent) || soon || task.proposed) && (
        <span className="lab-flags">
          {active && task.urgent && <span className="lab-flag is-urgent">{tr('urgent')}</span>}
          {soon && <span className={`lab-flag is-${soon}`}>{tr(soon)}</span>}
          {task.proposed && <span className="lab-flag">{tr('waiting')}</span>}
        </span>
      )}
      <span className="lab-board-work">{task.operation ? `${task.operation} · ${task.work}` : task.work}</span>
      <span className="hint">
        {[task.proposed ? tr('unitsN', { n: task.units }) : task.amountSom == null ? money && task.kind !== 'DELIVERY' && tr('noSum') : task.units > 1 ? `${task.units} × ${somNumber(task.rateSom!)} = ${somText(task.amountSom)}` : somText(task.amountSom),
          task.dueOn && tr('dueBy', { date: shortDay(lang, task.dueOn) })].filter(Boolean).join(' · ')}
        {late && <span className="error"> · {tr('late')}</span>}
        {time && ` · ${time}`}
      </span>
      {task.waiting && task.waitsFor && <span className="lab-waits">{stageText(lang)('waitsFor', { name: task.waitsFor })}</span>}
    </>
  )
}
