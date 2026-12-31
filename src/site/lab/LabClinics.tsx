import { useState } from 'react'

import { phoneFromInput } from '../../clinic/phone'
import { PhoneInput } from '../../clinic/PhoneInput'
import { formatPhone, somText } from '../../lib/time'
import { sendSite } from '../web'
import { useLab } from './labContext'
import { making, type Work } from './labData'
import { LabSearch } from './LabList'
import { matches, SEARCH_FROM } from './labListTexts'
import { LabClinicPick } from './LabClinicPick'
import { pickedName, type Picked } from './labClinicPick'
import { LabIcon } from './LabIcon'
import { LabPeople } from './LabPeople'
import { ownText, type OwnClient } from './labOwnTexts'
import { ownClinicHref, tishClinicHref } from './labRoute'
import { LabCard, LabEmpty, LabPage } from './LabUi'

type Row = { key: string; href: string; name: string; phone?: string; own?: OwnClient; works: Work[] }

/** «Клиники»: свои и работающие в Tish. Кто должен — первым: деньги важнее алфавита. */
export function LabClinics() {
  const { lang, tr, data, works } = useLab()
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const base: Omit<Row, 'works'>[] = [
    ...data.own.clients.map((c) => ({ key: `own-${c.id}`, href: ownClinicHref(c.id), name: c.name, phone: c.phone, own: c })),
    ...data.cabinet.clinics.map(({ labId, board }) => ({ key: `tish-${labId}`, href: tishClinicHref(labId), name: board.clinicName, phone: board.clinicPhone })),
  ]
  const rows: Row[] = base.map((r) => ({ ...r, works: works.filter((w) => w.clinicKey === r.key) }))
    .sort((a, b) => (b.own?.dueSom ?? 0) - (a.own?.dueSom ?? 0) || b.works.filter(making).length - a.works.filter(making).length)
  const found = query.trim() ? rows.filter((r) => matches(query, r.name, r.phone)) : rows
  const connect = <LabCard title={tr('connect')} className="lab-tip"><p className="hint">{tr('connectHint', { phone: formatPhone(data.cabinet.labPhone) })}</p></LabCard>
  const button = <button type="button" className="btn primary" onClick={() => setAdding(true)}><LabIcon name="plus" size={18} />{tr('addClinic')}</button>
  const about = (list: Work[]) => {
    const fresh = list.filter((w) => w.stage === 'NEW').length
    const open = list.filter((w) => making(w) && w.stage !== 'NEW').length
    const done = list.filter((w) => w.stage === 'DONE').length
    return fresh + open + done === 0 ? tr('noOpen') : (
      <>{fresh > 0 && <b className="is-new">{tr('newN', { n: fresh })}</b>}{open > 0 && <span>{tr('openN', { n: open })}</span>}{done > 0 && <b className="is-done">{tr('readyN', { n: done })}</b>}</>
    )
  }
  return (
    <LabPage title={tr('clinics')} actions={rows.length > 0 && !adding && button}>
      {adding && <LabCard title={tr('addClinic')} hint={tr('newClinicHint')}><NewClinic onCancel={() => setAdding(false)} /></LabCard>}
      {rows.length === 0 ? !adding && <LabEmpty icon="clinics" title={tr('clinicsEmpty')} hint={tr('clinicsEmptyHint')}>{button}</LabEmpty> : (
        <>
          {rows.length >= SEARCH_FROM && <LabSearch lang={lang} value={query} onChange={setQuery} label={tr('findClinic')} />}
          {found.length === 0 ? <LabEmpty icon="search" title={tr('emptyFilter')} /> : (
            <LabPeople people={found.map((r) => ({
              key: r.key, href: r.href, name: r.name, about: about(r.works),
              badge: (!r.own || r.own.link === 'JOINED') && <span className="lab-tish" title={tr('viaTish')}>{tr('tishBadge')}</span>,
              sum: r.own && r.own.dueSom > 0 ? { som: somText(r.own.dueSom), label: tr('debt'), owed: true } : undefined,
            }))} />
          )}
        </>
      )}
      {connect}
    </LabPage>
  )
}

/** Клиника без заказа: завести заранее — с телефоном и страницей; дальше откроется её карточка. */
function NewClinic({ onCancel }: { onCancel: () => void }) {
  const { lang, tr, data, reload, go } = useLab()
  const own = ownText(lang)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [labName, setLabName] = useState('')
  const [clinic, setClinic] = useState<Picked | null>(null)
  const [needPhone, setNeedPhone] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const save = async () => {
    setBusy(true)
    const { status, data: saved, problem } = await sendSite<OwnClient>('POST', '/web/l/own/clients', {
      ...(clinic ? { clinicCode: clinic.clinic.code, name: pickedName(clinic), phone: phone.trim() ? phoneFromInput(phone) : undefined } : { name: name.trim(), phone: phoneFromInput(phone) }), labName: labName.trim() || undefined,
    })
    if (saved) await reload()
    setBusy(false)
    if (saved) return go(ownClinicHref(saved.id))
    setNeedPhone(Boolean(problem?.errors?.some((e) => e.field === 'clientPhone')))
    setError(status === 0 ? tr('noData') : problem?.errors?.[0]?.message ?? problem?.detail ?? tr('failed'))
  }
  return (
    <form className="lab-task-form" onSubmit={(e) => { e.preventDefault(); void save() }}>
      <div className="lab-fields">
        <LabClinicPick lang={lang} name={name} picked={clinic} onName={setName} onPick={setClinic} />
        {(!clinic || needPhone) && <div className="field"><span>{own('phone')}</span><PhoneInput label={own('phone')} locale={lang} value={phone} onChange={setPhone} /><span className="hint small">{own('phoneHint')}</span></div>}
        {!data.own.labName && <label className="field"><span>{own('labName')}</span><input value={labName} maxLength={80} autoComplete="organization" onChange={(e) => setLabName(e.target.value)} /><span className="hint small">{own('labNameHint')}</span></label>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="lab-task-actions">
        <button type="submit" className="btn primary" disabled={busy || (!clinic && (!name.trim() || !phone.trim())) || (!data.own.labName && !labName.trim())}>{own('save')}</button>
        <button type="button" className="btn" onClick={onCancel}>{own('cancel')}</button>
      </div>
    </form>
  )
}
