import { useEffect, useId, useState } from 'react'

import type { Schemas } from '../../api/client'
import { ask } from '../../lib/confirm'
import { addDays, shortDate, somText, todayIn } from '../../lib/time'
import { LabStats } from './LabStats'
import { dayText, teamText } from './labTeamTexts'
import { LabWork } from './LabWork'
import type { LinkLang } from '../linkPage'
import { getJson, sendSite } from '../web'
import { dayTitle } from './labAppTexts'
import { useLab } from './labContext'
import { LabIcon } from './LabIcon'
import { LabCard, LabEmpty, LabPage } from './LabUi'

export type LabTask = Schemas['LabTeamViewsTask']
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
        <span className={`supplier-badge is-${off ? 'off' : task.status}`}>{tr(off ? 'cancelled' : task.status)}</span>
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
    <LabCard title={tr('payouts')}>
      <ul className="lab-board">
        {payouts.map((p) => (
          <li key={p.paidAt} className="lab-payout">
            <span><strong>{somText(p.som)}</strong> <span className="hint">{shortDate(p.paidAt)} · {tr('payout', { n: p.tasks })}</span></span>
            {onUndo && <button type="button" className="btn small" onClick={() => onUndo(p)}>{tr('undo')}</button>}
          </li>
        ))}
      </ul>
    </LabCard>
  )
}

/**
 * «Мои задания» техника (V554 бэкенда): что делать и к какому сроку — срочное и просроченное первым. Наряд — без цены лаборатории и
 * телефонов клиники (их не отдаёт сервер), пациентов нет.
 */
export function LabTasks() {
  const { lang, tr: at, data } = useLab()
  const tr = teamText(lang)
  const mine = data.mine
  const tasks = mine?.tasks ?? []
  const today = todayIn()
  const active = tasks.filter((t) => t.status !== 'DONE')
  const rank = (t: LabTask) => t.urgent ? 0 : t.dueOn && t.dueOn <= today ? 1 : 2
  const group = (label: string, list: LabTask[]) => list.length > 0 && (
    <LabCard title={label} count={list.length}>
      <ul className="lab-board is-tasks">
        {list.map((t) => (
          <li key={t.id}><a className="lab-board-row" href={`#/mine/${t.id}`}><TaskText task={t} lang={lang} title={`№ ${t.number} · ${t.clinicName}`} /></a></li>
        ))}
      </ul>
    </LabCard>
  )
  return (
    <LabPage title={at('mine')} sub={dayTitle(lang, today)}>
      {mine != null && mine.earnedSom > 0 && (
        <a className="lab-card lab-earnline" href="#/earned"><span className="lab-tile-ico tone-money"><LabIcon name="earned" /></span><span>{tr('mineEarned', { som: somText(mine.earnedSom) })}</span><LabIcon name="next" size={18} /></a>
      )}
      {active.length === 0 && <LabEmpty icon="mine" title={tr('mineEmpty')} />}
      {group(tr('NEW'), active.filter((t) => t.status === 'NEW').toSorted((a, b) => rank(a) - rank(b)))}
      {group(tr('working'), active.filter((t) => t.status !== 'NEW').toSorted((a, b) => rank(a) - rank(b)))}
      {group(tr('done'), tasks.filter((t) => t.status === 'DONE'))}
    </LabPage>
  )
}

/** «Заработок» техника: сколько ждёт выплаты, как идёт работа и что уже выплатили. */
export function LabEarned() {
  const { lang, tr: at, data } = useLab()
  const tr = teamText(lang)
  const mine = data.mine
  if (!mine) return <LabPage title={at('earned')}><p className="hint">{at('loading')}</p></LabPage>
  return (
    <LabPage title={at('earned')}>
      <div className="lab-cols is-even">
        <div className="lab-col">
          <LabCard title={at('toPay')}><p className="lab-big num">{somText(mine.earnedSom)}</p>{mine.earnedSom === 0 && <p className="hint">{tr('nothing')}</p>}</LabCard>
          <Payouts lang={lang} payouts={mine.payouts} />
        </div>
        <div className="lab-col"><LabStats stats={mine.stats} lang={lang} /></div>
      </div>
    </LabPage>
  )
}

export function LabTaskPage({ id }: { id: number }) {
  const { lang, tr: at, reload, go } = useLab()
  const tr = teamText(lang)
  const onBack = () => { void reload(); go('#/mine', true) }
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
    if (r.data) {
      setOne(r.data)
      void reload()
    } else setError(r.status === 0 ? tr('offline') : r.problem?.detail ?? tr('failed'))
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
    <LabPage title={task ? tr('order', { n: task.number }) : at('mine')} sub={task?.clinicName} back={{ href: '#/mine', label: tr('backMine') }}>
      {!one && !error && <p className="hint">{at('loading')}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {task && (
        <div className="lab-cols is-even">
          <div className="lab-col">
            <LabCard title={tr('yours')}>
              <TaskText task={task} lang={lang} title={task.operation ?? tr('wholeWork')} />
              {task.proposed && <p className="hint">{tr('proposedMine')}</p>}
              {task.live ? (
                <div className="lab-task-actions">
                  {task.status === 'NEW' && <button type="button" className="btn" disabled={busy} onClick={() => void mark('IN_WORK')}>{tr('start')}</button>}
                  {task.status !== 'DONE' && <button type="button" className="btn primary" disabled={busy} onClick={() => void mark('DONE')}>{tr('finish')}</button>}
                  {task.status === 'DONE' && !task.paidAt && <button type="button" className="btn" disabled={busy} onClick={() => void mark('IN_WORK')}>{tr('undoFinish')}</button>}
                  {task.proposed && <button type="button" className="btn" disabled={busy} onClick={() => void withdraw(task)}>{tr('withdraw')}</button>}
                </div>
              ) : task.status !== 'DONE' && <p role="status">{tr('goneOrder')}</p>}
            </LabCard>
            {task.live && <OwnOperation id={id} lang={lang} onDone={onBack} />}
          </div>
          <div className="lab-col">{one.order && <LabWork page={one.order} lang={lang} />}</div>
        </div>
      )}
    </LabPage>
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
  if (!open) return <button type="button" className="btn lab-start-btn" onClick={() => setOpen(true)}><LabIcon name="plus" size={18} />{tr('addOwn')}</button>
  const send = async () => {
    setBusy(true)
    const r = await sendSite('POST', `/web/l/tasks/${id}/operation`, { operation: operation.trim(), units: n })
    setBusy(false)
    if (r.data) onDone()
    else setError(r.status === 0 ? tr('offline') : r.problem?.errors?.[0]?.message ?? r.problem?.detail ?? tr('failed'))
  }
  return (
    <LabCard title={tr('addOwn')}>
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
    </LabCard>
  )
}
