import { useCallback, useEffect, useState } from 'react'

import type { Schemas } from '../../api/client'
import { ask } from '../../lib/confirm'
import { formatPhone, somText } from '../../lib/time'
import { whatsappUrl } from '../../lib/texts'
import { LabTaskForm, type TaskDraft } from './LabTaskForm'
import { LabStats } from './LabStats'
import { Payouts, TaskText, type LabTask } from './LabTasks'
import { teamText } from './labTeamTexts'
import type { LinkLang } from '../linkPage'
import { useLab } from './labContext'
import { LabIcon } from './LabIcon'
import { techHref } from './labRoute'
import { LabCard, LabEmpty, LabPage } from './LabUi'
import { getJson, patchJson, sendSite, type SiteProblem } from '../web'

type Tech = Schemas['LabTeamViewsTech']
type TechPageData = Schemas['LabTeamViewsTechPage']
type Result = { status: number; problem: SiteProblem | null }

/** Ошибка запроса словами: сервер пишет, что не так и что делать. */
const errorText = (r: Result, lang: LinkLang): string | null => r.status >= 200 && r.status < 300 ? null
  : r.status === 0 ? teamText(lang)('offline') : r.problem?.errors?.[0]?.message ?? r.problem?.detail ?? teamText(lang)('failed')

/** «Техники» лаборатории (V554 бэкенда): кто сколько делает, что просрочено и сколько кому выплатить. */
export function LabTeam() {
  const { lang, tr, data, reload, go } = useLab()
  const tt = teamText(lang)
  const [adding, setAdding] = useState(false)
  const techs = [...data.techs].sort((a, b) => b.open - a.open)
  const most = Math.max(1, ...techs.map((t) => t.open))
  const done = (saved: Tech | null) => {
    setAdding(false)
    if (saved) void reload().then(() => go(techHref(saved.id)))
  }
  const button = <button type="button" className="btn primary" onClick={() => setAdding(true)}><LabIcon name="plus" size={18} />{tt('add')}</button>
  return (
    <LabPage title={tr('team')} actions={techs.length > 0 && !adding && button}>
      {adding && <LabCard title={tt('add')} className="lab-narrow"><TechForm lang={lang} onDone={done} /></LabCard>}
      {techs.length === 0 && !adding && <LabEmpty icon="team" title={tr('teamEmpty')} hint={tt('teamEmpty')}>{button}</LabEmpty>}
      <ul className="lab-clinics">
        {techs.map((t) => (
          <li key={t.id}>
            <a className="lab-card lab-clinic" href={techHref(t.id)}>
              <span className="lab-clinic-top"><strong>{t.name}</strong>{t.done > 0 && <span className="lab-stage is-SHIPPED" title={tt('inTime', { n: t.inTime, all: t.done })}>{Math.round((t.inTime / t.done) * 100)}% {tr('onTime')}</span>}</span>
              <span className="lab-loadline"><span>{t.open > 0 ? tr('load', { n: t.open }) : tr('free')}{t.overdue > 0 && <b className="error"> · {tr('lateN', { n: t.overdue })}</b>}</span><span className="lab-bar" aria-hidden="true"><i style={{ width: `${(t.open / most) * 100}%` }} /></span></span>
              <span className="lab-clinic-foot">
                {t.dueSom > 0 ? <b className="num">{tt('toPay', { som: somText(t.dueSom) })}</b> : <span className="hint">{tt('nothing')}</span>}
                {t.proposed > 0 && <span className="lab-stage is-IN_WORK">{tr('waitN', { n: t.proposed })}</span>}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </LabPage>
  )
}

function TechForm({ lang, was, onDone }: { lang: LinkLang; was?: Tech; onDone: (saved: Tech | null) => void }) {
  const tr = teamText(lang)
  const [name, setName] = useState(was?.name ?? '')
  const [phone, setPhone] = useState(was?.phone ? `+${was.phone}` : '')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    const body = { name, phone: phone.trim() || undefined }
    const r = was ? await patchJson<Tech>(`/web/l/team/${was.id}`, body) : await sendSite<Tech>('POST', '/web/l/team', body)
    setBusy(false)
    if (r.data) onDone(r.data)
    else setError(errorText(r, lang))
  }
  return (
    <form className="lab-task-form" onSubmit={(e) => { e.preventDefault(); void save() }}>
      <label className="field"><span>{tr('name')}</span><input required maxLength={60} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="field"><span>{tr('phone')}</span>
        <input type="tel" inputMode="tel" autoComplete="off" placeholder="0555 123 456" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </label>
      <p className="hint small">{tr('phoneHint')}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="lab-task-actions">
        <button type="submit" className="btn primary" disabled={busy || !name.trim()}>{tr('save')}</button>
        <button type="button" className="btn" onClick={() => onDone(null)}>{tr('cancel')}</button>
      </div>
    </form>
  )
}

/** Один техник: начислено и выплаты, что делает, что ждёт подтверждения, как успевает. */
export function TechPage({ id }: { id: number }) {
  const { lang, tr: at, reload, go } = useLab()
  const tr = teamText(lang)
  const [data, setData] = useState<TechPageData | null>(null)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => getJson<TechPageData>(`/web/l/team/${id}`).then((r) => {
    if (r.data) setData(r.data)
    else setError(teamText(lang)(r.status === 0 ? 'offline' : 'failed'))
  }), [id, lang])
  useEffect(() => { void load() }, [load])
  /** Действие, потом свежие данные: сумму и списки считает сервер. */
  const run = async (action: () => Promise<Result>, then: () => unknown = load) => {
    setBusy(true)
    const failed = errorText(await action(), lang)
    setBusy(false)
    setError(failed)
    await (failed ? load() : then())
    void reload()
  }
  const back = { href: '#/team', label: at('team') }
  if (!data) return <LabPage title={at('team')} back={back}>{error ? <p role="alert">{error}</p> : <p className="hint">{at('loading')}</p>}</LabPage>
  const t = data.tech
  const pay = async () => {
    if (await ask(tr('payAsk', { som: somText(t.dueSom), name: t.name }), { ok: tr('pay', { som: '' }).trim() })) {
      await run(() => sendSite('POST', `/web/l/team/${id}/pay`, { som: t.dueSom }))
    }
  }
  const undo = async (p: Schemas['LabTeamViewsPayout']) => {
    if (await ask(tr('undoAsk', { som: somText(p.som) }))) await run(() => sendSite('POST', `/web/l/team/${id}/unpay`, { paidAt: p.paidAt }))
  }
  const remove = async () => {
    if (await ask(tr('removeAsk', { name: t.name }))) await run(() => sendSite('DELETE', `/web/l/team/${id}`), () => go('#/team', true))
  }
  const invite = t.phone && !t.notified ? whatsappUrl(t.phone, tr('inviteText', { url: `${window.location.host}/l`, phone: formatPhone(t.phone) })) : null
  const group = (label: string, tasks: LabTask[]) => tasks.length > 0 && (
    <LabCard title={label} count={tasks.length}>
      <ul className="lab-board">
        {tasks.map((task) => <OwnerTask key={task.id} task={task} lang={lang} title={`№ ${task.number} · ${task.clinicName}`} rates={data.rates} onChanged={() => load().then(reload)} />)}
      </ul>
    </LabCard>
  )
  return (
    <LabPage title={t.name} sub={t.phone && <a href={`tel:+${t.phone}`} className="num">{formatPhone(t.phone)}</a>} back={back}
      actions={!editing && <button type="button" className="btn" onClick={() => setEditing(true)}><LabIcon name="edit" size={18} />{tr('edit')}</button>}>
      {editing && <LabCard title={tr('edit')} className="lab-narrow"><TechForm lang={lang} was={t} onDone={(saved) => { setEditing(false); if (saved) void load().then(reload) }} /></LabCard>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="lab-cols is-tech">
        <div className="lab-col">
          {group(tr('waiting'), data.tasks.filter((x) => x.proposed))}
          {group(tr('working'), data.tasks.filter((x) => !x.proposed && x.status !== 'DONE'))}
          {group(tr('done'), data.tasks.filter((x) => !x.proposed && x.status === 'DONE'))}
          {data.tasks.length === 0 && <LabEmpty icon="mine" title={tr('noOpen')} />}
        </div>
        <div className="lab-col">
          <LabCard title={tr('earned')} className="is-pay">
            <p className="lab-big num">{somText(t.dueSom)}</p>
            {t.noRate > 0 && <p className="error">{tr('noRate', { n: t.noRate })}</p>}
            {t.dueSom > 0 ? <button type="button" className="btn primary" disabled={busy} onClick={() => void pay()}>{tr('pay', { som: somText(t.dueSom) })}</button>
              : <p className="hint">{tr('nothing')}</p>}
          </LabCard>
          {t.phone && (
            <LabCard title={at('account')} className={t.notified ? undefined : 'is-first'}>
              <p className="hint">{tr(t.notified ? 'notified' : 'notYet')}</p>
              {invite && <a className="btn primary is-wa" href={invite} target="_blank" rel="noopener noreferrer"><LabIcon name="whatsapp" size={18} />{tr('invite')}</a>}
            </LabCard>
          )}
          <LabStats stats={data.stats} lang={lang} />
          <Payouts lang={lang} payouts={data.payouts} onUndo={(p) => void undo(p)} />
          <button type="button" className="btn lab-quiet" disabled={busy} onClick={() => void remove()}>{tr('remove')}</button>
        </div>
      </div>
    </LabPage>
  )
}

/** Задание у руководителя: отметить за техника, поправить ставку, снять. */
function OwnerTask({ task, lang, title, rates, onChanged }: {
  task: LabTask; lang: LinkLang; title: string; rates: Schemas['LabTeamViewsRate'][]; onChanged: () => unknown
}) {
  const tr = teamText(lang)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = async (action: () => Promise<Result>) => {
    setBusy(true)
    const failed = errorText(await action(), lang)
    setBusy(false)
    setError(failed)
    if (failed) return
    setEditing(false)
    await onChanged()
  }
  const status = (to: LabTask['status']) => run(() => sendSite('POST', `/web/l/task/${task.id}/status`, { status: to }))
  const take = async () => {
    if (await ask(task.proposed ? tr('rejectAsk', { name: task.operation ?? '' }) : tr('takeAsk', { name: task.techName }), { danger: true })) await run(() => sendSite('DELETE', `/web/l/task/${task.id}`))
  }
  return (
    <li className="lab-task">
      <TaskText task={task} lang={lang} title={title} />
      {editing ? (
        <LabTaskForm lang={lang} rates={rates} units={task.units} was={task} busy={busy} onCancel={() => setEditing(false)}
          onSave={(draft: TaskDraft) => void run(() => patchJson(`/web/l/task/${task.id}`, draft))} />
      ) : task.proposed ? (
        <>
          <span className="hint">{tr('proposedBy')}</span>
          <div className="lab-task-actions">
            <button type="button" className="btn primary" disabled={busy} onClick={() => setEditing(true)}>{tr('confirm')}…</button>
            <button type="button" className="btn" disabled={busy} onClick={() => void take()}>{tr('reject')}</button>
          </div>
        </>
      ) : !task.paidAt && (
        <div className="lab-task-actions">
          {task.status === 'DONE'
            ? <button type="button" className="btn" disabled={busy} onClick={() => void status('IN_WORK')}>{tr('reopen')}</button>
            : <button type="button" className="btn" disabled={busy} onClick={() => void status('DONE')}><LabIcon name="check" size={17} />{tr('markDone')}</button>}
          <button type="button" className="btn" disabled={busy} onClick={() => setEditing(true)}>{tr('edit')}</button>
          <button type="button" className="btn" disabled={busy} onClick={() => void take()}>{tr('take')}</button>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </li>
  )
}

/** «Кто делает» в наряде кабинета: отдать работу технику и видеть, что сдано. Техников нет — подсказать, где их завести. */
export function OrderTeam({ path, lang, units, open, onTeam }: { path: string; lang: LinkLang; units: number; open: boolean; onTeam: () => void }) {
  const tr = teamText(lang)
  const [data, setData] = useState<Schemas['LabTeamViewsOrderTasks'] | null>(null)
  const [giving, setGiving] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => getJson<Schemas['LabTeamViewsOrderTasks']>(`${path}/tasks`).then((r) => { if (r.data) setData(r.data) }), [path])
  useEffect(() => { void load() }, [load])
  if (!data || (!open && data.tasks.length === 0)) return null
  const give = async (draft: TaskDraft) => {
    setBusy(true)
    const r = await sendSite<Schemas['LabTeamViewsOrderTasks']>('POST', `${path}/tasks`, draft)
    setBusy(false)
    setError(errorText(r, lang))
    if (!r.data) return
    setData(r.data)
    setGiving(false)
  }
  return (
    <LabCard title={tr('who')}>
      {data.tasks.length > 0 && (
        <ul className="lab-board">
          {data.tasks.map((t) => <OwnerTask key={t.id} task={t} lang={lang} title={t.techName} rates={data.rates} onChanged={load} />)}
        </ul>
      )}
      {open && data.tasks.length > 0 && data.tasks.every((t) => t.status === 'DONE') && <p className="supplier-done">{tr('allDone')}</p>}
      {open && (data.techs.length === 0
        ? <><p className="hint">{tr('teamEmpty')}</p><button type="button" className="btn lab-start-btn" onClick={onTeam}><LabIcon name="plus" size={18} />{tr('add')}</button></>
        : giving
          ? <LabTaskForm lang={lang} techs={data.techs} rates={data.rates} units={units} busy={busy} onSave={(d) => void give(d)} onCancel={() => setGiving(false)} />
          : <button type="button" className="btn lab-start-btn" onClick={() => setGiving(true)}><LabIcon name="plus" size={18} />{tr('give')}</button>)}
      {error && <p className="error" role="alert">{error}</p>}
    </LabCard>
  )
}
