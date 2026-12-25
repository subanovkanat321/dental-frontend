import { useCallback, useEffect, useId, useState } from 'react'

import type { Schemas } from '../api/client'
import { ask } from '../lib/confirm'
import { addDays, shortDate, somText, todayIn } from '../lib/time'
import { LabStats } from './LabStats'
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
  const active = !off && task.status !== 'DONE'
  const today = todayIn()
  const late = active && task.dueOn != null && task.dueOn < today
  const soon = active && (task.dueOn === today ? 'today' : task.dueOn === addDays(today, 1) ? 'tomorrow' : null)
  return (
    <>
      <span className="lab-board-top">
        <strong>{title}</strong>
        <span className={off ? 'supplier-badge is-off' : 'supplier-badge'}>{tr(off ? 'cancelled' : task.status)}</span>
      </span>
      {((active && task.urgent) || soon || task.proposed) && (
        <span className="lab-flags">
          {active && task.urgent && <span className="lab-flag is-urgent">{tr('urgent')}</span>}
          {soon && <span className="lab-flag">{tr(soon)}</span>}
          {task.proposed && <span className="lab-flag">{tr('waiting')}</span>}
        </span>
      )}
      <span className="lab-board-work">{task.operation ? `${task.operation} · ${task.work}` : task.work}</span>
      <span className="hint">
        {[task.proposed ? tr('unitsN', { n: task.units }) : task.amountSom == null ? tr('noSum') : task.units > 1 ? `${task.units} × ${somText(task.rateSom!)} = ${somText(task.amountSom)}` : somText(task.amountSom),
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
      <LabStats stats={mine.stats} lang={lang} />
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
  const withdraw = async (t: LabTask) => {
    if (!await ask(tr('withdrawAsk', { name: t.operation ?? '' }), { danger: true })) return
    setBusy(true)
    const r = await sendSite('DELETE', `/web/l/tasks/${id}`)
    setBusy(false)
    if (r.data) onBack()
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
            {task.proposed && <p className="hint">{tr('proposedMine')}</p>}
            {task.live ? (
              <div className="lab-task-actions">
                {task.status === 'NEW' && <button type="button" className="btn" disabled={busy} onClick={() => void mark('IN_WORK')}>{tr('start')}</button>}
                {task.status !== 'DONE' && <button type="button" className="btn primary" disabled={busy} onClick={() => void mark('DONE')}>{tr('finish')}</button>}
                {task.status === 'DONE' && !task.paidAt && <button type="button" className="btn" disabled={busy} onClick={() => void mark('IN_WORK')}>{tr('undoFinish')}</button>}
                {task.proposed && <button type="button" className="btn" disabled={busy} onClick={() => void withdraw(task)}>{tr('withdraw')}</button>}
              </div>
            ) : task.status !== 'DONE' && <p role="status">{tr('goneOrder')}</p>}
          </section>
          {task.live && <OwnOperation id={id} lang={lang} onDone={onBack} />}
          {one.order && <LabWork page={one.order} lang={lang} />}
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </>
  )
}

/** Техник сделал в наряде ещё операцию: добавляет сам, а подтверждает и ставит ставку руководитель. */
function OwnOperation({ id, lang, onDone }: { id: number; lang: LinkLang; onDone: () => void }) {
  const tr = teamText(lang)
  const hint = useId()
  const [open, setOpen] = useState(false)
  const [operation, setOperation] = useState('')
  const [units, setUnits] = useState('1')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const n = Number(units)
  const valid = operation.trim() !== '' && Number.isInteger(n) && n >= 1 && n <= 99
  if (!open) return <button type="button" className="btn lab-order-back" onClick={() => setOpen(true)}>＋ {tr('addOwn')}</button>
  const send = async () => {
    setBusy(true)
    const r = await sendSite('POST', `/web/l/tasks/${id}/operation`, { operation: operation.trim(), units: n })
    setBusy(false)
    if (r.data) onDone()
    else setError(r.status === 0 ? tr('offline') : r.problem?.errors?.[0]?.message ?? r.problem?.detail ?? tr('failed'))
  }
  return (
    <section className="supplier-card" aria-label={tr('addOwn')}>
      <h2>{tr('addOwn')}</h2>
      <p className="hint small" id={hint}>{tr('addOwnHint')}</p>
      <form className="lab-task-form" onSubmit={(e) => { e.preventDefault(); if (valid) void send() }}>
        <div className="lab-task-pair is-text">
          <label className="field"><span>{tr('operation')}</span>
            <input required maxLength={60} value={operation} aria-describedby={hint} onChange={(e) => setOperation(e.target.value)} />
          </label>
          <label className="field"><span>{tr('units')}</span>
            <input type="number" inputMode="numeric" min={1} max={99} value={units} onChange={(e) => setUnits(e.target.value)} />
          </label>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="lab-task-actions">
          <button type="submit" className="btn primary" disabled={busy || !valid}>{tr('addOwnSend')}</button>
          <button type="button" className="btn" onClick={() => setOpen(false)}>{tr('cancel')}</button>
        </div>
      </form>
    </section>
  )
}
