import { useState } from 'react'

import { quoteClinic } from '../../lib/clinicName'
import { ask } from '../../lib/confirm'
import { labUrl } from '../../lib/labSite'
import { whatsappUrl } from '../../lib/texts'
import { dateOf, formatPhone, somText } from '../../lib/time'
import { linkDayText } from '../linkPage'
import { patchJson, sendSite } from '../web'
import { useLab } from './labContext'
import { making, unpaid, type Work } from './labData'
import { LabGroup, LabSearch } from './LabList'
import { matches, SEARCH_FROM } from './labListTexts'
import { LabIcon } from './LabIcon'
import { LabOwnPay } from './LabOwnPay'
import { pageText } from './labPageTexts'
import { billMessage, inviteMessage, ownText, type OwnClient } from './labOwnTexts'
import { ownClinicHref, tishClinicHref } from './labRoute'
import { LabCard, LabEmpty, LabPage } from './LabUi'
import { WorkRow } from './LabWorks'

type Row = { key: string; href: string; name: string; phone?: string; own?: OwnClient; works: Work[] }

/** «Клиники»: свои и работающие в Tish. Кто должен — первым: деньги важнее алфавита. */
export function LabClinics() {
  const { lang, tr, data, works } = useLab()
  const own = ownText(lang)
  const [query, setQuery] = useState('')
  const base: Omit<Row, 'works'>[] = [
    ...data.own.clients.map((c) => ({ key: `own-${c.id}`, href: ownClinicHref(c.id), name: c.name, phone: c.phone, own: c })),
    ...data.cabinet.clinics.map(({ labId, board }) => ({ key: `tish-${labId}`, href: tishClinicHref(labId), name: board.clinicName, phone: board.clinicPhone })),
  ]
  const rows: Row[] = base.map((r) => ({ ...r, works: works.filter((w) => w.clinicKey === r.key) }))
    .sort((a, b) => (b.own?.dueSom ?? 0) - (a.own?.dueSom ?? 0) || b.works.filter(making).length - a.works.filter(making).length)
  const found = query.trim() ? rows.filter((r) => matches(query, r.name, r.phone)) : rows
  const connect = <LabCard title={tr('connect')} className="lab-tip"><p className="hint">{tr('connectHint', { phone: formatPhone(data.cabinet.labPhone) })}</p></LabCard>
  if (rows.length === 0) {
    return (
      <LabPage title={tr('clinics')}>
        <LabEmpty icon="clinics" title={tr('clinicsEmpty')} hint={tr('clinicsEmptyHint')}><a className="btn primary" href="#/orders/new"><LabIcon name="plus" size={18} />{tr('add')}</a></LabEmpty>
        {connect}
      </LabPage>
    )
  }
  return (
    <LabPage title={tr('clinics')} actions={<a className="btn primary lab-only-pc" href="#/orders/new"><LabIcon name="plus" size={18} />{tr('add')}</a>}>
      {rows.length >= SEARCH_FROM && <LabSearch lang={lang} value={query} onChange={setQuery} label={tr('findClinic')} />}
      <ul className="lab-clinics">
        {found.map((r) => {
          const n = { NEW: r.works.filter((w) => w.stage === 'NEW').length, open: r.works.filter((w) => making(w) && w.stage !== 'NEW').length, done: r.works.filter((w) => w.stage === 'DONE').length }
          return (
            <li key={r.key}>
              <a className="lab-card lab-clinic" href={r.href}>
                <span className="lab-clinic-top"><strong>{r.name}</strong>{!r.own && <span className="lab-tish">{tr('tishBadge')}</span>}</span>
                <span className="lab-clinic-nums">
                  {n.NEW > 0 && <span className="lab-stage is-NEW">{tr('newN', { n: n.NEW })}</span>}
                  {n.open > 0 && <span className="lab-stage is-IN_WORK">{tr('openN', { n: n.open })}</span>}
                  {n.done > 0 && <span className="lab-stage is-DONE">{tr('readyN', { n: n.done })}</span>}
                  {n.NEW + n.open + n.done === 0 && <span className="hint">{tr('noOpen')}</span>}
                </span>
                <span className="lab-clinic-foot">
                  {!r.own ? <span className="hint">{tr('viaTish')}</span> : r.own.dueSom > 0 ? <b className="is-owed num">{tr('owes', { som: somText(r.own.dueSom) })}</b> : <span className="hint">{tr('noDebt')}</span>}
                  {r.own && !r.own.inTish && <span className="hint small">{r.own.seenAt ? own('seen', { date: linkDayText(lang, dateOf(r.own.seenAt)) }) : own('notSeen')}</span>}
                </span>
              </a>
            </li>
          )
        })}
      </ul>
      {connect}
    </LabPage>
  )
}

/** Одна клиника: её заказы; у своей — деньги, оплаты, ссылка на страницу и контакты. */
export function LabClinicPage({ kind, id }: { kind: 'own' | 'tish'; id: number }) {
  const { lang, tr, data, works } = useLab()
  const own = ownText(lang)
  const back = { href: '#/clinics', label: tr('clinics') }
  const client = kind === 'own' ? data.own.clients.find((c) => c.id === id) : undefined
  const board = kind === 'tish' ? data.cabinet.clinics.find((c) => c.labId === id)?.board : undefined
  if (!client && !board) return <LabPage title={tr('clinics')} back={back}><LabEmpty icon="clinics" title={tr('gone')} /></LabPage>
  const name = client?.name ?? board!.clinicName
  const phone = client?.phone ?? board!.clinicPhone
  const mine = works.filter((w) => w.clinicKey === `${kind}-${id}`)
  const row = (w: Work) => <WorkRow key={w.key} work={w} clinic={false} />
  const group = (label: string, list: Work[], fold = false) => <LabGroup lang={lang} label={label} list={list} row={row} fold={fold} />
  return (
    <LabPage title={name} sub={<>{phone && <a className="num" href={`tel:+${phone}`}>{formatPhone(phone)}</a>}{board && <> · {tr('inTish')}</>}</>} back={back}
      actions={client && <a className="btn primary" href={`#/orders/new?client=${client.id}`}><LabIcon name="plus" size={18} />{tr('add')}</a>}>
      <div className={client ? 'lab-cols is-clinic' : undefined}>
        <div className="lab-col">
          {mine.length === 0 && <LabEmpty icon="orders" title={tr('noClinicOrders')} />}
          {group(tr('NEW'), mine.filter((w) => w.stage === 'NEW'))}
          {group(own('ready'), mine.filter((w) => w.stage === 'DONE'))}
          {group(own('working'), mine.filter((w) => making(w) && w.stage !== 'NEW'))}
          {group(own('closed'), mine.filter((w) => w.stage === 'SHIPPED').reverse(), true)}
        </div>
        {client && <ClientSide key={`${client.name}-${client.phone}`} client={client} />}
      </div>
    </LabPage>
  )
}

/** Правая колонка своей клиники: долг и оплаты, её страница, приглашение в Tish, контакты. */
function ClientSide({ client: c }: { client: OwnClient }) {
  const { lang, tr, data, busy, act, toast, go } = useLab()
  const own = ownText(lang)
  const lab = data.own.labName ?? ''
  const path = `/web/l/own/clients/${c.id}`
  const [paying, setPaying] = useState(false)
  const [edit, setEdit] = useState(false)
  const [name, setName] = useState(c.name)
  const [phone, setPhone] = useState(formatPhone(c.phone))
  // Можно внести и вперёд — за то, что ещё в работе
  const all = unpaid(data.own, c.id)
  const payments = data.own.payments.filter((p) => p.clientId === c.id)
  const sure = (text: string, ok: string, run: Parameters<typeof act>[0], danger = false) => ask(text, { ok, cancel: own('cancel'), danger }).then((yes) => yes && act(run))
  const copy = () => void navigator.clipboard.writeText(c.url ?? '').then(() => toast({ text: tr('copied') }), () => toast({ bad: true, text: tr('failed') }))
  return (
    <div className="lab-col">
      <LabCard title={tr('payment')} className="is-pay">
        <p className={c.dueSom > 0 ? 'lab-big num is-owed' : 'lab-big num'}>{c.dueSom > 0 ? somText(c.dueSom) : tr('noDebt')}</p>
        {paying ? (
          <LabOwnPay lang={lang} som={c.dueSom} max={all} hint={own('payHint')} busy={busy} onCancel={() => setPaying(false)} onPay={(som) => void act(() => sendSite('POST', `${path}/pay`, { som })).then((ok) => { if (ok) setPaying(false) })} />
        ) : (all > 0 || c.dueSom > 0) && (
          <div className="lab-task-actions">
            <button type="button" className={c.dueSom > 0 ? 'btn primary' : 'btn'} disabled={busy} onClick={() => setPaying(true)}>{own('takePay')}</button>
            {c.dueSom > 0 && <a className="btn" target="_blank" rel="noopener noreferrer" href={whatsappUrl(c.phone, billMessage(lang, lab, data.own.orders, c))}><LabIcon name="whatsapp" size={18} />{own('bill')}</a>}
          </div>
        )}
        {payments.length > 0 && (
          <div className="lab-payments" role="group" aria-label={own('payments')}>
            <p className="hint small">{own('payments')}</p>
            {payments.map((p) => (
              <div key={p.paidAt} className="lab-payout">
                <span><strong className="num">{somText(p.som)}</strong> <span className="hint">{linkDayText(lang, dateOf(p.paidAt))} · {own('paymentFor', { list: p.orders.map((n) => `№ ${n}`).join(', ') })}</span></span>
                <button type="button" className="btn small" disabled={busy} onClick={() => void sure(own('undoPayAsk', { som: somText(p.som) }), own('undoPay'), () => sendSite('POST', `${path}/unpay`, { paidAt: p.paidAt }))}>{own('undoPay')}</button>
              </div>
            ))}
          </div>
        )}
      </LabCard>
      {c.url && (
        <LabCard title={tr('page')} hint={tr('pageHint')}>
          <p className="hint small lab-cap">{c.seenAt ? own('seen', { date: linkDayText(lang, dateOf(c.seenAt)) }) : own('notSeen')}</p>
          <div className="lab-task-actions">
            <button type="button" className="btn" onClick={copy}><LabIcon name="link" size={18} />{tr('copy')}</button>
            <a className="btn" href={c.url} target="_blank" rel="noopener noreferrer"><LabIcon name="external" size={18} />{tr('openPage')}</a>
            <button type="button" className="btn" disabled={busy} onClick={() => void sure(own('newLinkAsk'), own('newLink'), () => sendSite('POST', `${path}/link`))}>{own('newLink')}</button>
          </div>
          {c.inTish ? <p className="hint">{own('inTish')}</p>
            : <a className="btn lab-start-btn" target="_blank" rel="noopener noreferrer" href={whatsappUrl(c.phone, inviteMessage(lang, lab, c.url))}><LabIcon name="whatsapp" size={18} />{own('invite')}</a>}
        </LabCard>
      )}
      <LabCard title={tr('contacts')}>
        {edit ? (
          <form className="lab-task-form" onSubmit={(e) => { e.preventDefault(); void act(() => patchJson(path, { name, phone })).then((ok) => { if (ok) setEdit(false) }) }}>
            <label className="field"><span>{own('name')}</span><input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></label>
            <label className="field"><span>{own('phone')}</span><input type="tel" inputMode="tel" value={phone} maxLength={20} onChange={(e) => setPhone(e.target.value)} /></label>
            <div className="lab-task-actions">
              <button type="submit" className="btn primary" disabled={busy || !name.trim() || !phone.trim()}>{own('save')}</button>
              <button type="button" className="btn" onClick={() => setEdit(false)}>{own('cancel')}</button>
            </div>
          </form>
        ) : (
          <div className="lab-task-actions">
            <a className="btn" href={`tel:+${c.phone}`}><LabIcon name="phone" size={18} />{own('call')}</a>
            <a className="btn" href={whatsappUrl(c.phone, own('hello', { lab }))} target="_blank" rel="noopener noreferrer"><LabIcon name="whatsapp" size={18} />{tr('write')}</a>
            {data.own.page && <a className="btn" href={whatsappUrl(c.phone, pageText(lang)('shareText', { name: lab, url: labUrl(data.own.page) }))} target="_blank" rel="noopener noreferrer"><LabIcon name="prices" size={18} />{own('sendPrices')}</a>}
            <button type="button" className="btn" onClick={() => setEdit(true)}><LabIcon name="edit" size={18} />{own('edit')}</button>
          </div>
        )}
      </LabCard>
      {c.open === 0 && c.dueSom === 0 && <button type="button" className="btn lab-quiet" disabled={busy}
        onClick={() => void sure(own('removeClientAsk', { name: quoteClinic(c.name) }), own('removeClient'), () => sendSite('DELETE', path), true).then((ok) => { if (ok) go('#/clinics', true) })}>{own('removeClient')}</button>}
    </div>
  )
}
