import { useState } from 'react'

import { phoneFromInput, phoneToInput } from '../../clinic/phone'
import { PhoneInput } from '../../clinic/PhoneInput'
import { labCalled, quoteClinic } from '../../lib/clinicName'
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
import { LabClientPrices } from './LabClientPrices'
import { LabClinicPick } from './LabClinicPick'
import { pickedName, type Picked } from './labClinicPick'
import { LabIcon } from './LabIcon'
import { moneyText, pdfHref } from './labMoneyTexts'
import { LabOwnPay } from './LabOwnPay'
import { LabPeople } from './LabPeople'
import { pageText } from './labPageTexts'
import { billMessage, inviteMessage, ownText, type OwnClient } from './labOwnTexts'
import { clinicPricesHref, ownClinicHref, tishClinicHref } from './labRoute'
import { LabCard, LabEmpty, LabPage } from './LabUi'
import { WorkRow } from './LabWorks'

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
      {adding && <LabCard title={tr('addClinic')} hint={tr('newClinicHint')} className="lab-narrow"><NewClinic onCancel={() => setAdding(false)} /></LabCard>}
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
      <LabClinicPick lang={lang} name={name} picked={clinic} onName={setName} onPick={setClinic} />
      {(!clinic || needPhone) && <div className="field"><span>{own('phone')}</span><PhoneInput label={own('phone')} locale={lang} value={phone} onChange={setPhone} /><span className="hint small">{own('phoneHint')}</span></div>}
      {!data.own.labName && <label className="field"><span>{own('labName')}</span><input value={labName} maxLength={80} autoComplete="organization" onChange={(e) => setLabName(e.target.value)} /><span className="hint small">{own('labNameHint')}</span></label>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="lab-task-actions">
        <button type="submit" className="btn primary" disabled={busy || (!clinic && (!name.trim() || !phone.trim())) || (!data.own.labName && !labName.trim())}>{own('save')}</button>
        <button type="button" className="btn" onClick={onCancel}>{own('cancel')}</button>
      </div>
    </form>
  )
}

/** Одна клиника: её заказы; у своей — деньги, оплаты, ссылка на страницу и контакты. */
export function LabClinicPage({ kind, id, prices = false, pay }: { kind: 'own' | 'tish'; id: number; prices?: boolean; /** Альтрону сказали «Улыбка заплатила 5000»: форма открыта, сумма вписана */ pay?: number }) {
  const { lang, tr, data, works } = useLab()
  const own = ownText(lang)
  const back = { href: '#/clinics', label: tr('clinics') }
  const client = kind === 'own' ? data.own.clients.find((c) => c.id === id) : undefined
  const board = kind === 'tish' ? data.cabinet.clinics.find((c) => c.labId === id)?.board : undefined
  if (!client && !board) return <LabPage title={tr('clinics')} back={back}><LabEmpty icon="clinics" title={tr('gone')} /></LabPage>
  if (client && prices) return <LabClientPrices client={client} />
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
        {client && <ClientSide key={`${client.name}-${client.phone}-${pay ?? ''}`} client={client} pay={pay} />}
      </div>
    </LabPage>
  )
}

/** Правая колонка своей клиники: долг и оплаты, её страница, приглашение в Tish, контакты. */
function ClientSide({ client: c, pay }: { client: OwnClient; pay?: number }) {
  const { lang, tr, data, busy, act, toast, go, can } = useLab()
  const own = ownText(lang)
  const money = moneyText(lang)
  const lab = data.own.labName ?? ''
  const path = `/web/l/own/clients/${c.id}`
  const [paying, setPaying] = useState(pay != null)
  const [edit, setEdit] = useState(false)
  const [name, setName] = useState(c.name)
  const [phone, setPhone] = useState(phoneToInput(c.phone))
  // Можно внести и вперёд — за то, что ещё в работе
  const all = unpaid(data.own, c.id)
  const payments = data.own.payments.filter((p) => p.clientId === c.id)
  const paid = () => {
    setPaying(false)
    if (pay != null) go(ownClinicHref(c.id), true)
  }
  const [allPayments, setAllPayments] = useState(false)
  const sure = (text: string, ok: string, run: Parameters<typeof act>[0], danger = false) => ask(text, { ok, cancel: own('cancel'), danger }).then((yes) => yes && act(run))
  const copy = () => void navigator.clipboard.writeText(c.url ?? '').then(() => toast({ text: tr('copied') }), () => toast({ bad: true, text: tr('failed') }))
  return (
    <div className="lab-col">
      {(c.link || c.match) && (
        <LabCard title={own('linkTitle')}>
          {c.match ? (
            <>
              <p className="hint">{own('linkMatch', { name: quoteClinic(c.match.name) })}</p>
              <button type="button" className="btn primary" disabled={busy} onClick={() => void act(() => sendSite('POST', `${path}/clinic`, { code: c.match!.code }))}>{own('linkIt')}</button>
            </>
          ) : (
            <>
              <p className="hint">{own(`link${c.link!}`, { name: quoteClinic(c.clinicName ?? c.name) })}</p>
              {c.link === 'ASKED' && <button type="button" className="lab-more" disabled={busy} onClick={() => void act(() => sendSite('DELETE', `${path}/clinic`))}>{own('linkCancel')}</button>}
            </>
          )}
        </LabCard>
      )}
      {can.money && <LabCard title={tr('payment')} className="is-pay">
        <p className={c.dueSom > 0 ? 'lab-big num is-owed' : 'lab-big num'}>{c.dueSom > 0 ? somText(c.dueSom) : tr('noDebt')}</p>
        {paying ? (
          <LabOwnPay lang={lang} som={pay ?? c.dueSom} max={all} hint={own('payHint')} busy={busy} onCancel={paid} onPay={(som) => void act(() => sendSite('POST', `${path}/pay`, { som })).then((ok) => { if (ok) paid() })} />
        ) : (all > 0 || c.dueSom > 0) && (
          <div className="lab-btns is-stack">
            <button type="button" className={c.dueSom > 0 ? 'btn primary' : 'btn'} disabled={busy} onClick={() => setPaying(true)}>{own('takePay')}</button>
            {c.dueSom > 0 && <a className="btn" target="_blank" rel="noopener noreferrer" href={whatsappUrl(c.phone, billMessage(lang, lab, data.own.orders, c))} onClick={() => void act(() => sendSite('POST', `${path}/reminded`))}><LabIcon name="whatsapp" size={18} />{own('bill')}</a>}
          </div>
        )}
        {c.dueSom > 0 && c.remindedAt && <p className="hint small">{money('reminded', { date: linkDayText(lang, dateOf(c.remindedAt)) })}</p>}
        {payments.length > 0 && (
          <div className="lab-payments" role="group" aria-label={own('payments')}>
            <p className="hint small">{own('payments')}</p>
            {(allPayments ? payments : payments.slice(0, 1)).map((p) => (
              <div key={p.paidAt} className="lab-payout">
                <span><strong className="num">{somText(p.som)}</strong> <span className="hint">{linkDayText(lang, dateOf(p.paidAt))} · {own('paymentFor', { list: p.orders.map((n) => `№ ${n}`).join(', ') })}</span></span>
                <button type="button" className="btn small" disabled={busy} onClick={() => void sure(own('undoPayAsk', { som: somText(p.som) }), own('undoPay'), () => sendSite('POST', `${path}/unpay`, { paidAt: p.paidAt }))}>{own('undoPay')}</button>
              </div>
            ))}
            {!allPayments && payments.length > 1 && <button type="button" className="lab-more" onClick={() => setAllPayments(true)}>{tr('allPayments', { n: payments.length })}<LabIcon name="next" size={16} /></button>}
          </div>
        )}
      </LabCard>}
      {can.money && data.own.prices.length > 0 && (
        <LabCard title={money('title')}>
          <p className="hint">{c.prices.length > 0 ? money('some', { n: c.prices.length }) : money('none')}</p>
          <div className="lab-btns">
            <a className="btn" href={clinicPricesHref(c.id)}><LabIcon name="edit" size={18} />{money('set')}</a>
            <a className="btn" href={pdfHref(lang, c.id)} target="_blank" rel="noopener noreferrer"><LabIcon name="orders" size={18} />{money('pdf')}</a>
          </div>
        </LabCard>
      )}
      {c.url && (
        <LabCard title={tr('page')} hint={tr('pageHint')}>
          <p className="hint small lab-cap">{c.seenAt ? own('seen', { date: linkDayText(lang, dateOf(c.seenAt)) }) : own('notSeen')}</p>
          <div className="lab-btns">
            <button type="button" className="btn" onClick={copy}><LabIcon name="link" size={18} />{tr('copy')}</button>
            <a className="btn" href={c.url} target="_blank" rel="noopener noreferrer"><LabIcon name="external" size={18} />{tr('openPage')}</a>
            {!c.inTish && <a className="btn is-wide" target="_blank" rel="noopener noreferrer" href={whatsappUrl(c.phone, inviteMessage(lang, lab, c.url))}><LabIcon name="whatsapp" size={18} />{own('invite')}</a>}
          </div>
          {c.inTish && <p className="hint">{own('inTish')}</p>}
          <button type="button" className="lab-more" disabled={busy} onClick={() => void sure(own('newLinkAsk'), own('newLink'), () => sendSite('POST', `${path}/link`))}><LabIcon name="refresh" size={16} />{own('newLink')}</button>
        </LabCard>
      )}
      <LabCard title={tr('contacts')}>
        {edit ? (
          <form className="lab-task-form" onSubmit={(e) => { e.preventDefault(); void act(() => patchJson(path, { name: name.trim(), phone: phoneFromInput(phone) })).then((ok) => { if (ok) setEdit(false) }) }}>
            <label className="field"><span>{own('name')}</span><input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></label>
            <div className="field"><span>{own('phone')}</span><PhoneInput label={own('phone')} locale={lang} value={phone} onChange={setPhone} /></div>
            <div className="lab-task-actions">
              <button type="submit" className="btn primary" disabled={busy || !name.trim() || !phone.trim()}>{own('save')}</button>
              <button type="button" className="btn" onClick={() => setEdit(false)}>{own('cancel')}</button>
            </div>
          </form>
        ) : (
          <>
            <div className="lab-btns">
              <a className="btn" href={`tel:+${c.phone}`}><LabIcon name="phone" size={18} />{own('call')}</a>
              <a className="btn" href={whatsappUrl(c.phone, own('hello', { lab }))} target="_blank" rel="noopener noreferrer"><LabIcon name="whatsapp" size={18} />{tr('write')}</a>
              {data.own.page && <a className="btn is-wide" href={whatsappUrl(c.phone, pageText(lang)('shareText', { name: labCalled(lab), url: labUrl(data.own.page) }))} target="_blank" rel="noopener noreferrer"><LabIcon name="prices" size={18} />{own('sendPrices')}</a>}
            </div>
            <button type="button" className="lab-more" onClick={() => setEdit(true)}><LabIcon name="edit" size={16} />{own('edit')}</button>
          </>
        )}
      </LabCard>
      {can.money && c.open === 0 && c.dueSom === 0 && <button type="button" className="btn lab-quiet" disabled={busy}
        onClick={() => void sure(own('removeClientAsk', { name: quoteClinic(c.name) }), own('removeClient'), () => sendSite('DELETE', path), true).then((ok) => { if (ok) go('#/clinics', true) })}>{own('removeClient')}</button>}
    </div>
  )
}
