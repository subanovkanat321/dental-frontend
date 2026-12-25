import { useCallback, useEffect, useState } from 'react'

import type { Schemas } from '../api/client'
import { ask } from '../lib/confirm'
import { formatPhone, somText } from '../lib/time'
import { whatsappUrl } from '../lib/texts'
import { LabTaskForm, type TaskDraft } from './LabTaskForm'
import { LabStats } from './LabStats'
import { Payouts, TaskText, type LabTask } from './LabTasks'
import { teamText } from './labTeamTexts'
import type { LinkLang } from './linkPage'
import { getJson, patchJson, sendSite, type SiteProblem } from './web'

type Tech = Schemas['LabTeamViewsTech']
type TechPageData = Schemas['LabTeamViewsTechPage']
type Result = { status: number; problem: SiteProblem | null }

/** Ошибка запроса словами: сервер пишет, что не так и что делать. */
const errorText = (r: Result, lang: LinkLang): string | null => r.status >= 200 && r.status < 300 ? null
  : r.status === 0 ? teamText(lang)('offline') : r.problem?.errors?.[0]?.message ?? r.problem?.detail ?? teamText(lang)('failed')

/** «Техники» лаборатории (V554 бэкенда): кто сколько делает, что просрочено и сколько кому выплатить. */
export function LabTeam({ lang }: { lang: LinkLang }) {
  const tr = teamText(lang)
  const [techs, setTechs] = useState<Tech[] | null>(null)
  const [open, setOpen] = useState<number | null>(null)
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => getJson<Schemas['LabTeamViewsTeam']>('/web/l/team').then((r) => {
    if (r.data) setTechs(r.data.techs)
    setError(r.data ? null : teamText(lang)(r.status === 0 ? 'offline' : 'failed'))
  }), [lang])
  useEffect(() => { void load() }, [load])
  const show = (id: number | null) => {
    setOpen(id)
    window.scrollTo(0, 0)
    if (id == null) void load()
  }
  if (open != null) return <TechPage key={open} id={open} lang={lang} onBack={() => show(null)} />
  if (!techs) return error ? <p role="alert">{error}</p> : <p className="hint">…</p>
  return (
    <section className="supplier-card" aria-label={tr('tabTeam')}>
      {techs.length === 0 && !adding && <p>{tr('teamEmpty')}</p>}
      {techs.length > 0 && (
        <ul className="lab-board">
          {techs.map((t) => (
            <li key={t.id}>
              <button type="button" className="lab-board-row" onClick={() => show(t.id)}>
                <span className="lab-board-top">
                  <strong>{t.name}</strong>
                  {t.dueSom > 0 && <span className="supplier-badge">{tr('toPay', { som: somText(t.dueSom) })}</span>}
                </span>
                <span className="hint">
                  {t.open > 0 ? tr('open', { n: t.open }) : tr('noOpen')}
                  {t.overdue > 0 && <span className="error"> · {tr('overdue', { n: t.overdue })}</span>}
                  {t.proposed > 0 && ` · ${tr('waitingN', { n: t.proposed })}`}
                  {t.done > 0 && ` · ${tr('inTime', { n: t.inTime, all: t.done })}`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {adding
        ? <TechForm lang={lang} onDone={(saved) => { setAdding(false); if (saved) show(saved.id) }} />
        : <button type="button" className={techs.length ? 'btn' : 'btn primary'} onClick={() => setAdding(true)}>＋ {tr('add')}</button>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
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

function TechPage({ id, lang, onBack }: { id: number; lang: LinkLang; onBack: () => void }) {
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
    if (failed) await load()
    else await then()
  }
  if (!data) return <>{back()}{error ? <p role="alert">{error}</p> : <p className="hint">…</p>}</>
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
    if (await ask(tr('removeAsk', { name: t.name }))) await run(() => sendSite('DELETE', `/web/l/team/${id}`), onBack)
  }
  const invite = t.phone && !t.notified ? whatsappUrl(t.phone, tr('inviteText', { url: `${window.location.host}/l`, phone: formatPhone(t.phone) })) : null
  const group = (label: string, tasks: LabTask[]) => tasks.length > 0 && (
    <section className="supplier-card" aria-label={label}>
      <h2>{label} <span className="hint">{tasks.length}</span></h2>
      <ul className="lab-board">
        {tasks.map((task) => <OwnerTask key={task.id} task={task} lang={lang} title={`№ ${task.number} · ${task.clinicName}`} rates={data.rates} onChanged={load} />)}
      </ul>
    </section>
  )
  function back() {
    return <button type="button" className="btn lab-order-back" onClick={onBack}>← {tr('back')}</button>
  }
  return (
    <>
      {back()}
      <section className="supplier-card" aria-label={t.name}>
        {editing ? <TechForm lang={lang} was={t} onDone={(saved) => { setEditing(false); if (saved) void load() }} /> : (
          <>
            <h2>{t.name}</h2>
            {t.phone && <p><a href={`tel:+${t.phone}`} className="num">{formatPhone(t.phone)}</a></p>}
            {t.phone && <p className="hint small">{tr(t.notified ? 'notified' : 'notYet')}</p>}
            <div className="lab-task-actions">
              {invite && <a className="btn primary" href={invite} target="_blank" rel="noopener noreferrer">{tr('invite')}</a>}
              <button type="button" className="btn" onClick={() => setEditing(true)}>{tr('edit')}</button>
            </div>
          </>
        )}
      </section>
      <section className="supplier-card" aria-label={tr('earned')}>
        <h2>{tr('earned')}: {somText(t.dueSom)}</h2>
        {t.noRate > 0 && <p className="error">{tr('noRate', { n: t.noRate })}</p>}
        {t.dueSom > 0 ? <button type="button" className="btn primary" disabled={busy} onClick={() => void pay()}>{tr('pay', { som: somText(t.dueSom) })}</button>
          : <p className="hint">{tr('nothing')}</p>}
      </section>
      {error && <p className="error" role="alert">{error}</p>}
      {group(tr('waiting'), data.tasks.filter((x) => x.proposed))}
      {group(tr('done'), data.tasks.filter((x) => !x.proposed && x.status === 'DONE'))}
      {group(tr('working'), data.tasks.filter((x) => !x.proposed && x.status !== 'DONE'))}
      <LabStats stats={data.stats} lang={lang} />
      <Payouts lang={lang} payouts={data.payouts} onUndo={(p) => void undo(p)} />
      <button type="button" className="btn lab-order-back" disabled={busy} onClick={() => void remove()}>{tr('remove')}</button>
    </>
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
            : <button type="button" className="btn" disabled={busy} onClick={() => void status('DONE')}>✓ {tr('markDone')}</button>}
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
    <section className="supplier-card" aria-label={tr('who')}>
      <h2>{tr('who')}</h2>
      {data.tasks.length > 0 && (
        <ul className="lab-board">
          {data.tasks.map((t) => <OwnerTask key={t.id} task={t} lang={lang} title={t.techName} rates={data.rates} onChanged={load} />)}
        </ul>
      )}
      {open && data.tasks.length > 0 && data.tasks.every((t) => t.status === 'DONE') && <p className="supplier-done">{tr('allDone')}</p>}
      {open && (data.techs.length === 0
        ? <><p className="hint">{tr('teamEmpty')}</p><button type="button" className="btn" onClick={onTeam}>＋ {tr('add')}</button></>
        : giving
          ? <LabTaskForm lang={lang} techs={data.techs} rates={data.rates} units={units} busy={busy} onSave={(d) => void give(d)} onCancel={() => setGiving(false)} />
          : <button type="button" className="btn" onClick={() => setGiving(true)}>＋ {tr('give')}</button>)}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}
