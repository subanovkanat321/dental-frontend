import { useCallback, useEffect, useState, type ReactNode } from 'react'

import type { Schemas } from '../../api/client'
import { phoneFromInput, phoneToInput } from '../../clinic/phone'
import { PhoneInput } from '../../clinic/PhoneInput'
import { Select } from '../../layout/Select'
import { SomInput } from '../../layout/SomInput'
import { ask } from '../../lib/confirm'
import { hasDigits } from '../../lib/personName'
import { formatPhone, somText } from '../../lib/time'
import { whatsappUrl } from '../../lib/texts'
import { OwnerTask } from './LabOrderTeam'
import { LabPayout } from './LabPayout'
import { LabStats } from './LabStats'
import { Payouts } from './LabEarned'
import type { LabTask } from './LabTaskText'
import { teamError, teamText } from './labTeamTexts'
import type { LinkLang } from '../linkPage'
import { useLab } from './labContext'
import { LabAboutPage } from './LabAboutPage'
import { LabIcon } from './LabIcon'
import { shortClinic } from './labName'
import { LabPeople } from './LabPeople'
import { techHref } from './labRoute'
import { ShiftDays } from './LabShift'
import { clock, shiftText } from './labShiftTexts'
import { LabCard, LabEmpty, LabFold, LabPage } from './LabUi'
import { ownText } from './labOwnTexts'
import { getJson, patchJson, sendSite, type SiteProblem } from '../web'

type Tech = Schemas['LabTeamViewsTech']
type TechPageData = Schemas['LabTeamViewsTechPage']
type Role = Tech['role']
/** Входят в кабинет лаборатории, а не только в свои задания; заводит и меняет их только руководитель. */
const isStaff = (role: Role) => role === 'ADMIN' || role === 'MANAGER'
type Result = { status: number; problem: SiteProblem | null }

/** «Техники» лаборатории (V554 бэкенда), с V583 — и курьер, администратор, управляющий: кто сколько делает, что просрочено и сколько кому выплатить. */
export function LabTeam() {
  const { lang, tr, data, reload, go, can } = useLab()
  const tt = teamText(lang)
  const [adding, setAdding] = useState(false)
  const techs = [...data.techs].sort((a, b) => b.open - a.open)
  const done = (saved: Tech | null) => {
    setAdding(false)
    if (saved) void reload().then(() => go(techHref(saved.id)))
  }
  const button = can.setup && <button type="button" className="btn primary" onClick={() => setAdding(true)}><LabIcon name="plus" size={18} />{tt('add')}</button>
  return (
    <LabAboutPage at="team" actions={techs.length > 0 && !adding && button}>
      {adding && <LabCard title={tt('add')}><TechForm lang={lang} onDone={done} /></LabCard>}
      {techs.length === 0 && !adding && <LabEmpty icon="team" title={tr('teamEmpty')} hint={tt('teamEmpty')}>{button}</LabEmpty>}
      {techs.length > 0 && (
        <LabPeople people={techs.map((t) => ({
          key: String(t.id), href: techHref(t.id), name: t.name,
          badge: <>{t.role !== 'TECHNICIAN' && <span className="lab-stage is-SHIPPED">{tt(t.role)}</span>}{t.proposed > 0 && <span className="lab-stage is-IN_WORK">{tr('waitN', { n: t.proposed })}</span>}</>,
          about: <>{t.hereSince && <span className="is-done">{shiftText(lang)('at', { t: clock(t.hereSince) })}</span>}{(t.open > 0 || !isStaff(t.role)) && <span>{t.open > 0 ? tr('load', { n: t.open }) : tr('free')}</span>}{t.overdue > 0 && <b className="is-late">{tr('lateN', { n: t.overdue })}</b>}{t.done > 0 && <span title={tt('inTime', { n: t.inTime, all: t.done })}>{tr('onTimeOf', { n: Math.round((t.inTime / t.done) * 100) })}</span>}</>,
          sum: t.dueSom > 0 ? { som: somText(t.dueSom), label: tr('payable') } : undefined,
        }))} />
      )}
    </LabAboutPage>
  )
}

function TechForm({ lang, was, onDone }: { lang: LinkLang; was?: Tech; onDone: (saved: Tech | null) => void }) {
  const tr = teamText(lang)
  const [name, setName] = useState(was?.name ?? '')
  const [phone, setPhone] = useState(phoneToInput(was?.phone))
  const [role, setRole] = useState<Role>(was?.role ?? 'TECHNICIAN')
  const [seesMoney, setSeesMoney] = useState(was?.seesMoney ?? false)
  const [salary, setSalary] = useState(was?.salarySom ? String(was.salarySom) : '')
  const { can } = useLab()
  const roles: Role[] = can.owner ? ['TECHNICIAN', 'COURIER', 'ADMIN', 'MANAGER'] : ['TECHNICIAN', 'COURIER']
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Записанное раньше имя править не заставляем
  const digits = hasDigits(name) && name.trim() !== was?.name
  const save = async () => {
    if (digits) return
    setBusy(true)
    const body = { name: name.trim(), phone: phoneFromInput(phone) || undefined, role, seesMoney: isStaff(role) && seesMoney, ...(can.money ? { salarySom: Number(salary) } : {}) } satisfies Schemas['LabTeamViewsTechDraft']
    const r = was ? await patchJson<Tech>(`/web/l/team/${was.id}`, body) : await sendSite<Tech>('POST', '/web/l/team', body)
    setBusy(false)
    if (r.data) onDone(r.data)
    else setError(teamError(r, lang))
  }
  return (
    <form className="lab-task-form" onSubmit={(e) => { e.preventDefault(); void save() }}>
      <div className="lab-fields">
        <label className="field"><span>{tr('name')}</span><input required maxLength={60} autoComplete="off" value={name} onChange={(e) => { setName(e.target.value); setError(null) }} />
          {digits && <span className="error" role="alert">{tr('nameDigits')}</span>}</label>
        <div className="field"><span>{tr('role')}</span>
          <Select aria-label={tr('role')} locale={lang} value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {roles.map((r) => <option key={r} value={r}>{tr(r)}</option>)}
          </Select>
          <span className="hint small">{tr(`role${role}`)}</span>
        </div>
        <div className="field"><span>{tr('phone')}</span>
          <PhoneInput label={tr('phone')} locale={lang} value={phone} onChange={setPhone} />
          <span className="hint small">{tr(isStaff(role) ? 'staffPhone' : 'phoneHint')}</span>
        </div>
        {can.money && <label className="field"><span>{tr('salary')}</span><SomInput value={salary} onChange={setSalary} /><span className="hint small">{tr('salaryHint')}</span></label>}
      </div>
      {isStaff(role) && <label className="lab-urgent"><input type="checkbox" checked={seesMoney} onChange={(e) => setSeesMoney(e.target.checked)} /> <span>{tr('seesMoney')}: <span className="hint">{tr('seesMoneyHint')}</span></span></label>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="lab-task-actions">
        <button type="submit" className="btn primary" disabled={busy || !name.trim() || (isStaff(role) && !phone.trim())}>{tr('save')}</button>
        <button type="button" className="btn" onClick={() => onDone(null)}>{tr('cancel')}</button>
      </div>
    </form>
  )
}

/** Сколько заданий видно сразу: дальше страница техника стала бы простынёй. */
const SHOWN = 6

function Tasks({ list, row }: { list: LabTask[]; row: (task: LabTask) => ReactNode }) {
  const { tr } = useLab()
  const [all, setAll] = useState(false)
  return (
    <>
      <ul className="lab-board">{(all ? list : list.slice(0, SHOWN)).map(row)}</ul>
      {!all && list.length > SHOWN && <button type="button" className="lab-more" onClick={() => setAll(true)}>{tr('moreN', { n: list.length - SHOWN })}</button>}
    </>
  )
}

/**
 * Один техник, сверху вниз: сколько начислено и «Выплатить», что ждёт подтверждения, что делает и что сдал. Как успевает, дни на
 * работе и прошлые выплаты — ниже, свёрнуто: итог виден в заголовке.
 */
export function TechPage({ id }: { id: number }) {
  const { lang, tr: at, data: { techs }, today, reload, go, can } = useLab()
  const tr = teamText(lang)
  const [data, setData] = useState<TechPageData | null>(null)
  const [editing, setEditing] = useState(false)
  const [paying, setPaying] = useState(false)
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
    const failed = teamError(await action(), lang)
    setBusy(false)
    setError(failed)
    await (failed ? load() : then())
    void reload()
    return !failed
  }
  const back = { href: '#/team', label: at('team') }
  if (!data) return <LabPage title={at('team')} back={back}>{error ? <p role="alert">{error}</p> : <p className="hint">{at('loading')}</p>}</LabPage>
  const t = data.tech
  const held = Math.min(t.dueSom, data.advanceSom)
  const net = t.dueSom - held
  const pay = async () => {
    if (await ask(tr('payAsk', { som: somText(net), name: t.name }), { ok: tr('pay', { som: '' }).trim() })) {
      await run(() => sendSite('POST', `/web/l/team/${id}/pay`, { som: t.dueSom, advanceSom: held }))
    }
  }
  const undo = async (p: Schemas['LabTeamViewsPayout']) => {
    if (p.id != null) {
      if (await ask(tr('undoPayout', { kind: tr(p.kind), som: somText(p.som) }))) await run(() => sendSite('DELETE', `/web/l/team/${id}/payouts/${p.id}`))
    } else if (await ask(tr('undoAsk', { som: somText(p.som + p.advanceSom) }))) await run(() => sendSite('POST', `/web/l/team/${id}/unpay`, { paidAt: p.paidAt }))
  }
  const remove = async () => {
    if (await ask(tr('removeAsk', { name: t.name }))) await run(() => sendSite('DELETE', `/web/l/team/${id}`), () => go('#/team', true))
  }
  const invite = t.phone && !t.notified ? whatsappUrl(t.phone, tr(isStaff(t.role) ? 'staffInvite' : 'inviteText', { url: `${window.location.origin}/l`, phone: formatPhone(t.phone) })) : null
  // Управляющий не меняет себя и других, кому открыт кабинет
  const mayEdit = can.setup && (can.owner || !isStaff(t.role))
  const choices = techs.map((x) => ({ id: x.id, name: x.name, courier: x.role === 'COURIER' }))
  const row = (task: LabTask) => <OwnerTask key={task.id} task={task} lang={lang} title={`№ ${task.number} · ${shortClinic(task.clinicName)}`} techs={choices} rates={data.rates} onChanged={() => load().then(reload)} />
  const asked = data.tasks.filter((x) => x.proposed)
  const making = data.tasks.filter((x) => !x.proposed && x.status !== 'DONE')
  const done = data.tasks.filter((x) => !x.proposed && x.status === 'DONE')
  const about = [data.advanceSom > 0 && tr('openAdvance', { som: somText(data.advanceSom) }), t.dueSom === 0 && data.advanceSom === 0 && tr('nothing'), t.salarySom && tr('mySalary', { som: somText(t.salarySom) })].filter(Boolean).join(' · ')
  return (
    <LabPage title={t.name} sub={<>{t.role !== 'TECHNICIAN' && tr(t.role)}{t.role !== 'TECHNICIAN' && t.phone && ' · '}{t.phone && <a href={`tel:+${t.phone}`} className="num">{formatPhone(t.phone)}</a>}</>} back={back}
      actions={<>
        {t.phone && <a className="btn" href={`tel:+${t.phone}`}><LabIcon name="phone" size={18} />{ownText(lang)('call')}</a>}
        {mayEdit && !editing && <button type="button" className="btn" onClick={() => setEditing(true)}><LabIcon name="edit" size={18} />{tr('edit')}</button>}
      </>}>
      {editing && <LabCard title={tr('edit')}><TechForm lang={lang} was={t} onDone={(saved) => { setEditing(false); if (saved) void load().then(reload) }} /></LabCard>}
      {error && !paying && <p className="error" role="alert">{error}</p>}
      {t.phone && !t.notified && (
        <section className="lab-card lab-duebar is-first" aria-label={at('account')}>
          <div className="lab-duebar-row"><p>{tr('notYet')}</p>{invite && <a className="btn primary is-wa" href={invite} target="_blank" rel="noopener noreferrer"><LabIcon name="whatsapp" size={18} />{tr('invite')}</a>}</div>
        </section>
      )}
      {can.money && (
        <section className="lab-card lab-duebar" aria-label={tr('earned')}>
          <div className="lab-duebar-row">
            <p><span className="hint">{tr('earned')}</span> <strong className="num">{somText(t.dueSom)}</strong>{about && <small className="hint">{about}</small>}</p>
            {mayEdit && !paying && (
              <div className="lab-duebar-btns">
                {t.dueSom > 0 && <button type="button" className="btn primary" disabled={busy} onClick={() => void pay()}>{net > 0 ? tr('pay', { som: somText(net) }) : tr('closeAdvance')}</button>}
                <button type="button" className="btn" onClick={() => setPaying(true)}><LabIcon name="plus" size={18} />{tr('other')}</button>
              </div>
            )}
          </div>
          {t.noRate > 0 && <p className="error">{tr('noRate', { n: t.noRate })}</p>}
          {paying && <LabPayout lang={lang} page={data} today={today} busy={busy} error={error} onCancel={() => setPaying(false)}
            onSave={(draft) => void run(() => sendSite('POST', `/web/l/team/${id}/payouts`, draft)).then((ok) => { if (ok) setPaying(false) })} />}
        </section>
      )}
      {asked.length > 0 && <LabCard title={tr('waiting')} count={asked.length}><ul className="lab-board">{asked.map(row)}</ul></LabCard>}
      {making.length > 0 && <LabCard title={tr('working')} count={making.length}><Tasks list={making} row={row} /></LabCard>}
      {done.length > 0 && <LabFold id="tech-done" title={tr('done')} count={done.length} brief={can.money ? somText(done.reduce((sum, x) => sum + (x.amountSom ?? 0), 0)) : undefined}><Tasks list={done} row={row} /></LabFold>}
      {data.tasks.length === 0 && !isStaff(t.role) && (
        <section className="lab-card lab-duebar" aria-label={tr('working')}><div className="lab-duebar-row"><p>{tr('noOpen')}</p><a className="btn" href="#/orders?show=making">{tr('giveFrom')}</a></div></section>
      )}
      <LabStats stats={data.stats} lang={lang} fold />
      <ShiftDays days={data.shifts} />
      <Payouts lang={lang} payouts={data.payouts} onUndo={mayEdit ? (p) => void undo(p) : undefined} />
      {t.notified && <p className="hint small">{tr('notified')}</p>}
      {mayEdit && <button type="button" className="btn lab-quiet" disabled={busy} onClick={() => void remove()}>{tr('remove')}</button>}
    </LabPage>
  )
}
