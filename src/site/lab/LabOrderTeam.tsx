import { useCallback, useEffect, useState } from 'react'

import type { Schemas } from '../../api/client'
import { Select } from '../../layout/Select'
import { ask } from '../../lib/confirm'
import { somText } from '../../lib/time'
import type { LinkLang } from '../linkPage'
import { getJson, patchJson, sendSite, type SiteProblem } from '../web'
import { useMoney } from './labContext'
import { LabIcon } from './LabIcon'
import { stageText, taskTime } from './labStageTexts'
import { LabTaskForm, type TaskDraft } from './LabTaskForm'
import { TaskBadge, TaskText, type LabTask } from './LabTaskText'
import { teamError, teamText } from './labTeamTexts'
import { LabCard, LabDots } from './LabUi'

type Result = { status: number; problem: SiteProblem | null }
type Choice = Pick<Schemas['LabTeamViewsChoice'], 'id' | 'name' | 'courier'>
/** Доставку передают курьеру, работу — технику. */
const suited = (techs: Choice[], t: LabTask) => techs.filter((x) => x.courier === (t.kind === 'DELIVERY'))
type OrderTasks = Schemas['LabTeamViewsOrderTasks']
type TaskProps = { task: LabTask; lang: LinkLang; techs: Choice[]; rates: Schemas['LabTeamViewsRate'][]; onChanged: () => unknown }

/** Действия руководителя с одним заданием: отметить, поправить, убрать. Получилось — свежие данные, нет — почему. */
function useTask({ task, lang, onChanged }: Pick<TaskProps, 'task' | 'lang' | 'onChanged'>) {
  const tr = teamText(lang)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = async (action: () => Promise<Result>) => {
    setBusy(true)
    const failed = teamError(await action(), lang)
    setBusy(false)
    setError(failed)
    if (failed) return
    setEditing(false)
    await onChanged()
  }
  return {
    editing, setEditing, busy, error,
    status: (to: LabTask['status']) => void run(() => sendSite('POST', `/web/l/task/${task.id}/status`, { status: to })),
    save: (draft: TaskDraft) => void run(() => patchJson(`/web/l/task/${task.id}`, draft)),
    remove: async (question: string, ok: string) => {
      if (await ask(question, { ok, cancel: tr('cancel'), danger: true })) await run(() => sendSite('DELETE', `/web/l/task/${task.id}`))
    },
  }
}

/** Задание, отданное руками. «Готово» — сразу в строке, а поправить ставку, передать другому или снять — под «⋯», как у этапов. */
export function OwnerTask({ title, ...props }: TaskProps & { title: string }) {
  const { task, lang, techs, rates } = props
  const tr = teamText(lang)
  const details = stageText(lang)('details', { name: title })
  const { editing, setEditing, busy, error, status, save, remove } = useTask(props)
  const [more, setMore] = useState(false)
  const done = task.status === 'DONE'
  const acts = !editing && !task.proposed && !task.paidAt
  const take = () => void (task.proposed ? remove(tr('rejectAsk', { name: task.operation ?? '' }), tr('reject')) : remove(tr('takeAsk', { name: task.techName ?? '' }), tr('take')))
  return (
    <li className="lab-task">
      <div className="lab-task-row">
        <div className="lab-task-text"><TaskText task={task} lang={lang} title={title} /></div>
        {acts && (
          <div className="lab-task-side">
            {!done && <button type="button" className="btn small" disabled={busy} onClick={() => status('DONE')}><LabIcon name="check" size={17} />{tr('markDone')}</button>}
            <button type="button" className="lab-iconbtn" aria-expanded={more} aria-label={details} title={details} onClick={() => setMore(!more)}><LabIcon name="more" /></button>
          </div>
        )}
      </div>
      {editing ? <LabTaskForm lang={lang} techs={suited(techs, task)} rates={rates} units={task.units} was={task} busy={busy} onCancel={() => setEditing(false)} onSave={save} /> : task.proposed ? (
        <>
          <span className="hint">{tr('proposedBy')}</span>
          <div className="lab-task-actions">
            <button type="button" className="btn primary" disabled={busy} onClick={() => setEditing(true)}>{tr('confirm')}…</button>
            <button type="button" className="btn" disabled={busy} onClick={take}>{tr('reject')}</button>
          </div>
        </>
      ) : acts && more && (
        <div className="lab-task-actions">
          {done && <button type="button" className="btn" disabled={busy} onClick={() => status('IN_WORK')}>{tr('reopen')}</button>}
          <button type="button" className="btn" disabled={busy} onClick={() => setEditing(true)}>{tr('edit')}</button>
          <button type="button" className="btn" disabled={busy} onClick={take}>{tr('take')}</button>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </li>
  )
}

/** Этап работы: точка пути, кто делает, сколько ушло. «Готово» — у того, что делают сейчас; остальное — под «⋯». */
function StepTask({ n, ...props }: TaskProps & { n: number }) {
  const { task: t, lang, techs, rates } = props
  const tr = teamText(lang)
  const st = stageText(lang)
  const { editing, setEditing, busy, error, status, save, remove } = useTask(props)
  const [more, setMore] = useState(false)
  const money = useMoney()
  const done = t.status === 'DONE'
  const fitting = t.kind === 'FITTING'
  const name = t.operation ?? t.work
  const time = taskTime(lang, t)
  const step = !editing && !done && !t.waiting && !t.paidAt
  return (
    <li className={`lab-path-step is-${done ? 'done' : t.waiting ? 'wait' : 'now'}`}>
      <span className="lab-step-dot" role="img" aria-label={done ? tr('DONE') : String(n)}>{done ? <LabIcon name="check" size={16} /> : n}</span>
      <div className="lab-path-body">
        <div className={step ? 'lab-path-head has-do' : 'lab-path-head'}>
          <span className="lab-stage-text"><strong>{name}</strong><LabDots as="small" parts={fitting ? [st('atClinic'), time] : [t.techName ?? st('free'), t.amountSom != null ? somText(t.amountSom) : money && tr('noSum'), time]} /></span>
          {/* Начали — «в работе 3 ч» или «пауза · 40 мин» уже написано строкой: плашка повторяла бы то же */}
          {!t.waiting && !fitting && !done && !time && <TaskBadge task={t} lang={lang} />}
          {step && <button type="button" className="btn small lab-path-do" disabled={busy} onClick={() => status('DONE')}><LabIcon name="check" size={17} />{fitting ? st('fitted') : tr('markDone')}</button>}
          {!t.paidAt && <button type="button" className="lab-iconbtn" aria-expanded={more} aria-label={st('details', { name })} title={st('details', { name })} onClick={() => setMore(!more)}><LabIcon name="more" /></button>}
        </div>
        {editing ? <LabTaskForm lang={lang} techs={suited(techs, t)} rates={rates} units={t.units} was={t} busy={busy} onCancel={() => setEditing(false)} onSave={save} /> : more && !t.paidAt && (
          <div className="lab-task-actions">
            {done && <button type="button" className="btn small" disabled={busy} onClick={() => status('IN_WORK')}>{tr('reopen')}</button>}
            {!done && !fitting && <button type="button" className="btn small" disabled={busy} onClick={() => setEditing(true)}>{tr('edit')}</button>}
            {!done && <button type="button" className="btn small" disabled={busy} onClick={() => void remove(st('dropAsk', { name }), st('drop'))}>{st('drop')}</button>}
          </div>
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    </li>
  )
}

/** Разложить работу заказа по этапам: подходящая работа прайса уже выбрана, если Tish её узнал. */
function LayOut({ line, works, lang, busy, onStart }: { line: OrderTasks['unstaged'][number]; works: Choice[]; lang: LinkLang; busy: boolean; onStart: (priceId: number) => void }) {
  const st = stageText(lang)
  const [price, setPrice] = useState(line.priceId != null && works.some((w) => w.id === line.priceId) ? line.priceId : works.length === 1 ? works[0]!.id : null)
  return (
    <form className="lab-layout" onSubmit={(e) => { e.preventDefault(); if (price != null) onStart(price) }}>
      <div className="field"><span>{st('layOutWork', { work: line.work })}</span>
        <Select aria-label={st('layOutWork', { work: line.work })} locale={lang} value={price ?? ''} onChange={(e) => setPrice(e.target.value === '' ? null : Number(e.target.value))}>
          {price == null && <option value="">{st('copyPick')}</option>}
          {works.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </Select>
      </div>
      <button type="submit" className="btn" disabled={busy || price == null}><LabIcon name="layers" size={18} />{st('layOut')}</button>
    </form>
  )
}

/**
 * «Кто делает» в заказе: этапы работы по порядку — у кого она сейчас и кто ждёт, и задания, отданные руками. stamp — сменилось
 * состояние заказа: этапы могли открыться или закрыться сами, перечитываем.
 */
export function OrderTeam({ path, lang, units, open, marked = false, stamp, onTeam }: { path: string; lang: LinkLang; units: number; open: boolean; /** Клинике уже сказали «Готово»: напоминать про статус незачем */ marked?: boolean; stamp?: string; onTeam: () => void }) {
  const tr = teamText(lang)
  const st = stageText(lang)
  const [data, setData] = useState<OrderTasks | null>(null)
  const [adding, setAdding] = useState<'give' | 'courier' | 'stages' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => getJson<OrderTasks>(`${path}/tasks`).then((r) => { if (r.data) setData(r.data) }), [path])
  useEffect(() => { void load() }, [load, stamp])
  if (!data || (!open && data.tasks.length === 0)) return null
  const send = async (what: 'tasks' | 'stages', body: unknown) => {
    setBusy(true)
    const r = await sendSite<OrderTasks>('POST', `${path}/${what}`, body)
    setBusy(false)
    setError(teamError(r, lang))
    if (!r.data) return
    setData(r.data)
    setAdding(null)
  }
  const staged = data.tasks.filter((t) => t.step != null)
  const byHand = data.tasks.filter((t) => t.step == null)
  const lines = [...new Set(staged.map((t) => t.line))]
  const task = { lang, techs: data.techs, rates: data.rates, onChanged: load }
  const makers = data.techs.filter((t) => !t.courier)
  const couriers = data.techs.filter((t) => t.courier)
  const canLay = data.unstaged.length > 0 && data.works.length > 0
  return (
    <LabCard title={tr('who')} className={data.tasks.length > 0 ? 'lab-who is-going' : 'lab-who'}>
      {lines.map((line) => {
        const steps = staged.filter((t) => t.line === line)
        return (
          <section key={line} className="lab-path-work" aria-label={steps[0]!.work}>
            {lines.length + data.unstaged.length > 1 && <h3>{steps[0]!.work}</h3>}
            <ol className="lab-path">{steps.map((t, i) => <StepTask key={t.id} {...task} task={t} n={i + 1} />)}</ol>
          </section>
        )
      })}
      {byHand.length > 0 && (
        <>
          {lines.length > 0 && <h3>{st('more')}</h3>}
          <ul className="lab-board">{byHand.map((t) => <OwnerTask key={t.id} {...task} task={t} title={t.techName ?? st('free')} />)}</ul>
        </>
      )}
      {open && !marked && data.tasks.length > 0 && data.tasks.every((t) => t.status === 'DONE') && <p className="lab-ok">{tr('allDone')}</p>}
      {open && adding === 'stages' && data.unstaged.map((line) => <LayOut key={line.line} line={line} works={data.works} lang={lang} busy={busy} onStart={(priceId) => void send('stages', { line: line.line, priceId })} />)}
      {open && (adding === 'give' || adding === 'courier') && <LabTaskForm key={adding} delivery={adding === 'courier'} lang={lang} techs={adding === 'courier' ? couriers : makers} rates={data.rates} units={units} busy={busy} onSave={(d) => void send('tasks', d)} onCancel={() => setAdding(null)} />}
      {open && adding !== 'give' && adding !== 'courier' && (
        <>
          {data.tasks.length === 0 && data.techs.length === 0 && <p className="hint">{tr('teamEmpty')}</p>}
          <div className="lab-task-actions">
            {canLay && adding === null && <button type="button" className="btn" onClick={() => setAdding('stages')}><LabIcon name="layers" size={18} />{st('layOut')}</button>}
            {makers.length > 0 && <button type="button" className="btn" onClick={() => setAdding('give')}><LabIcon name="plus" size={18} />{tr('give')}</button>}
            {couriers.length > 0 && <button type="button" className="btn" onClick={() => setAdding('courier')}><LabIcon name="truck" size={18} />{tr('byCourier')}</button>}
            {data.techs.length === 0 && data.tasks.length === 0 && <button type="button" className="btn" onClick={onTeam}><LabIcon name="plus" size={18} />{tr('add')}</button>}
          </div>
          {data.tasks.length === 0 && data.techs.length > 0 && data.works.length === 0 && <p className="hint small">{st('layOutTip')} <a className="lab-textlink" href="#/prices">{st('toPrices')}</a></p>}
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </LabCard>
  )
}
