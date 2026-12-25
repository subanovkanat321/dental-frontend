import { useCallback, useEffect, useState } from 'react'

import type { Schemas } from '../api/client'
import { shortDate, somText, todayIn } from '../lib/time'
import { dayText, teamText } from './labTeamTexts'
import { LabWork } from './LabWork'
import type { LinkLang } from './linkPage'
import { getJson, sendSite } from './web'

export type LabTask = Schemas['LabTeamViewsTask']
type Mine = Schemas['LabTeamViewsMyTasks']
type One = Schemas['LabTeamViewsMyTask']

/** Задание строкой: что сделать, количество и сумма, срок, состояние. Общий вид для техника и руководителя лаборатории. */
export function TaskText({ task, lang, title }: { task: LabTask; lang: LinkLang; title: string }) {
  const tr = teamText(lang)
  const off = !task.live && task.status !== 'DONE'
  const late = !off && task.status !== 'DONE' && task.dueOn != null && task.dueOn < todayIn()
  return (
    <>
      <span className="lab-board-top">
        <strong>{title}</strong>
        <span className={off ? 'supplier-badge is-off' : 'supplier-badge'}>{tr(off ? 'cancelled' : task.status)}</span>
      </span>
      <span className="lab-board-work">{task.operation ? `${task.operation} · ${task.work}` : task.work}</span>
      <span className="hint">
        {[task.amountSom == null ? tr('noSum') : task.units > 1 ? `${task.units} × ${somText(task.rateSom!)} = ${somText(task.amountSom)}` : somText(task.amountSom),
          task.dueOn && tr('dueBy', { date: dayText(lang, task.dueOn) })].filter(Boolean).join(' · ')}
        {late && <span className="error"> · {tr('late')}</span>}
      </span>
    </>
  )
}

/** Выплаты списком; onUndo — только руководителю. */
export function Payouts({ lang, payouts, onUndo }: { lang: LinkLang; payouts: Schemas['LabTeamViewsPayout'][]; onUndo?: (p: Schemas['LabTeamViewsPayout']) => void }) {
  const tr = teamText(lang)
  if (payouts.length === 0) return null
  return (
    <section className="supplier-card" aria-label={tr('payouts')}>
      <h2>{tr('payouts')}</h2>
      <ul className="lab-board">
        {payouts.map((p) => (
          <li key={p.paidAt} className="lab-payout">
            <span><strong>{somText(p.som)}</strong> <span className="hint">{shortDate(p.paidAt)} · {tr('payout', { n: p.tasks })}</span></span>
            {onUndo && <button type="button" className="btn small" onClick={() => onUndo(p)}>{tr('undo')}</button>}
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * «Мои задания» техника (V554 бэкенда): что делать, к какому сроку и сколько заработано. Наряд — без цены лаборатории и телефонов
 * клиники (их не отдаёт сервер), пациентов нет.
 */
export function LabTasks({ lang }: { lang: LinkLang }) {
  const tr = teamText(lang)
  const [mine, setMine] = useState<Mine | null>(null)
  const [offline, setOffline] = useState(false)
  const [open, setOpen] = useState<number | null>(null)
  const load = useCallback(() => getJson<Mine>('/web/l/tasks').then(({ data }) => {
    setOffline(!data)
    if (data) setMine(data)
  }), [])
  useEffect(() => { void load() }, [load])
  const show = (id: number | null) => {
    setOpen(id)
    window.scrollTo(0, 0)
    if (id == null) void load()
  }
  if (open != null) return <LabTaskPage key={open} id={open} lang={lang} onBack={() => show(null)} />
  if (!mine) return offline ? <p role="alert">{tr('offline')}</p> : <p className="hint">…</p>
  const group = (label: string, tasks: LabTask[]) => tasks.length > 0 && (
    <section className="supplier-card" aria-label={label}>
      <h2>{label} <span className="hint">{tasks.length}</span></h2>
      <ul className="lab-board">
        {tasks.map((t) => (
          <li key={t.id}>
            <button type="button" className="lab-board-row" onClick={() => show(t.id)}>
              <TaskText task={t} lang={lang} title={`№ ${t.number} · ${t.clinicName}`} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
  const active = mine.tasks.filter((t) => t.status !== 'DONE')
  return (
    <>
      {offline && <p role="alert">{tr('offline')}</p>}
      {mine.earnedSom > 0 && <p className="supplier-card supplier-done">{tr('mineEarned', { som: somText(mine.earnedSom) })}</p>}
      {active.length === 0 && <p className="supplier-card">{tr('mineEmpty')}</p>}
      {group(tr('working'), active)}
      {group(tr('done'), mine.tasks.filter((t) => t.status === 'DONE'))}
      <Payouts lang={lang} payouts={mine.payouts} />
    </>
  )
}

function LabTaskPage({ id, lang, onBack }: { id: number; lang: LinkLang; onBack: () => void }) {
  const tr = teamText(lang)
  const [one, setOne] = useState<One | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    void getJson<One>(`/web/l/tasks/${id}`).then(({ status, data }) => {
      if (data) setOne(data)
      else setError(teamText(lang)(status === 0 ? 'offline' : 'failed'))
    })
  }, [id, lang])
  const mark = async (status: LabTask['status']) => {
    setBusy(true)
    setError(null)
    const r = await sendSite<One>('POST', `/web/l/tasks/${id}/status`, { status })
    setBusy(false)
    if (r.data) setOne(r.data)
    else setError(r.status === 0 ? tr('offline') : r.problem?.detail ?? tr('failed'))
  }
  const task = one?.task
  return (
    <>
      <button type="button" className="btn lab-order-back" onClick={onBack}>← {tr('backMine')}</button>
      {!one && !error && <p className="hint">…</p>}
      {task && (
        <>
          <section className="supplier-card" aria-label={tr('yours')}>
            <h2>{tr('yours')}: {task.operation ?? tr('wholeWork')}</h2>
            <TaskText task={task} lang={lang} title={`№ ${task.number} · ${task.clinicName}`} />
            {task.live ? (
              <div className="lab-task-actions">
                {task.status === 'NEW' && <button type="button" className="btn" disabled={busy} onClick={() => void mark('IN_WORK')}>{tr('start')}</button>}
                {task.status !== 'DONE' && <button type="button" className="btn primary" disabled={busy} onClick={() => void mark('DONE')}>{tr('finish')}</button>}
                {task.status === 'DONE' && !task.paidAt && <button type="button" className="btn" disabled={busy} onClick={() => void mark('IN_WORK')}>{tr('undoFinish')}</button>}
              </div>
            ) : task.status !== 'DONE' && <p role="status">{tr('goneOrder')}</p>}
          </section>
          {one.order && <LabWork page={one.order} lang={lang} />}
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </>
  )
}
