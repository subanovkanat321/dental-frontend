import { useState } from 'react'

import { phoneFromInput, phoneToInput } from '../../clinic/phone'
import { PhoneInput } from '../../clinic/PhoneInput'
import { labCalled, quoteClinic } from '../../lib/clinicName'
import { ask } from '../../lib/confirm'
import { labUrl } from '../../lib/labSite'
import { whatsappUrl } from '../../lib/texts'
import { dateOf, formatPhone, somText } from '../../lib/time'
import { linkDayText } from '../linkPage'
import { patchJson, sendSite, shortName } from '../web'
import { LabClientPrices } from './LabClientPrices'
import { useLab } from './labContext'
import { making, unpaid, type Work } from './labData'
import { LabGroup } from './LabList'
import { LabIcon } from './LabIcon'
import { moneyText, pdfHref } from './labMoneyTexts'
import { LabOwnPay } from './LabOwnPay'
import { pageText } from './labPageTexts'
import { billMessage, inviteMessage, ownText, type OwnClient } from './labOwnTexts'
import { clinicPricesHref, ownClinicHref } from './labRoute'
import { LabCard, LabEmpty, LabFold, LabPage } from './LabUi'
import { WorkRow } from './LabWorks'

/**
 * Одна клиника, сверху вниз: кто это и её врачи, сколько должна, заказы. Что нужно раз в месяц — оплаты, цены, её страница и
 * контакты — ниже, свёрнуто. Врачи — кнопками: нажали — остались его заказы (владелец, 31.12.2026: «почему один врач, а не все»).
 */
export function LabClinicPage({ kind, id, prices = false, pay }: { kind: 'own' | 'tish'; id: number; prices?: boolean; /** Альтрону сказали «Улыбка заплатила 5000»: форма открыта, сумма вписана */ pay?: number }) {
  const { lang, tr, data, works } = useLab()
  const own = ownText(lang)
  const [doctor, setDoctor] = useState<string | null>(null)
  const back = { href: '#/clinics', label: tr('clinics') }
  const client = kind === 'own' ? data.own.clients.find((c) => c.id === id) : undefined
  const board = kind === 'tish' ? data.cabinet.clinics.find((c) => c.labId === id)?.board : undefined
  if (!client && !board) return <LabPage title={tr('clinics')} back={back}><LabEmpty icon="clinics" title={tr('gone')} /></LabPage>
  if (client && prices) return <LabClientPrices client={client} />
  const phone = client?.phone ?? board!.clinicPhone
  const mine = works.filter((w) => w.clinicKey === `${kind}-${id}`)
  const doctors = [...new Set([...(client?.doctors ?? []), ...mine.flatMap((w) => w.doctor ?? [])])]
  const shown = doctor == null ? mine : mine.filter((w) => w.doctor === doctor)
  const row = (w: Work) => <WorkRow key={w.key} work={w} clinic={false} />
  const group = (label: string, list: Work[], fold = false) => <LabGroup lang={lang} label={label} list={list} row={row} fold={fold} />
  const add = client && <a className="btn primary" href={`#/orders/new?client=${client.id}`}><LabIcon name="plus" size={18} />{tr('add')}</a>
  return (
    <LabPage title={client?.name ?? board!.clinicName} back={back}
      sub={<>{phone && <a className="num" href={`tel:+${phone}`}>{formatPhone(phone)}</a>}{(board || client?.link === 'JOINED') && <>{phone && ' · '}{tr('inTish')}</>}</>}
      actions={<>
        {add}
        {phone && <a className="btn" href={`tel:+${phone}`}><LabIcon name="phone" size={18} />{own('call')}</a>}
        {client && <a className="btn" href={whatsappUrl(client.phone, own('hello', { lab: data.own.labName ?? '' }))} target="_blank" rel="noopener noreferrer"><LabIcon name="whatsapp" size={18} />{tr('write')}</a>}
      </>}>
      {client && <Link client={client} />}
      {client && <Due key={`${client.id}-${pay ?? ''}`} client={client} pay={pay} />}
      {doctors.length > 0 && (
        <div className="lab-chips is-doctors" role="group" aria-label={own('doctors')}>
          <button type="button" className="lab-chipbtn" aria-pressed={doctor == null} onClick={() => setDoctor(null)}>{own('allDoctors')}<b className="num">{mine.length}</b></button>
          {doctors.map((d) => <button key={d} type="button" className="lab-chipbtn" title={d} aria-pressed={d === doctor} onClick={() => setDoctor(d === doctor ? null : d)}>{shortName(d)}<b className="num">{mine.filter((w) => w.doctor === d).length}</b></button>)}
        </div>
      )}
      {shown.length === 0 && <LabEmpty icon="orders" title={mine.length > 0 ? own('noDoctorOrders') : tr('noClinicOrders')}>{add}</LabEmpty>}
      {group(tr('NEW'), shown.filter((w) => w.stage === 'NEW'))}
      {group(own('ready'), shown.filter((w) => w.stage === 'DONE'))}
      {group(own('working'), shown.filter((w) => making(w) && w.stage !== 'NEW'))}
      {group(own('closed'), shown.filter((w) => w.stage === 'SHIPPED').reverse(), true)}
      {client && <Rare key={`${client.name}-${client.phone}`} client={client} />}
    </LabPage>
  )
}

const path = (c: OwnClient) => `/web/l/own/clients/${c.id}`

/** Есть ли клиника в Tish и что с этим делать; связаны — говорить не о чем, знак — под названием. */
function Link({ client: c }: { client: OwnClient }) {
  const { lang, busy, act } = useLab()
  const own = ownText(lang)
  if (c.match) {
    return (
      <LabCard title={own('linkTitle')} action={<button type="button" className="btn primary small" disabled={busy} onClick={() => void act(() => sendSite('POST', `${path(c)}/clinic`, { code: c.match!.code }))}>{own('linkIt')}</button>}>
        <p className="hint">{own('linkMatch', { name: quoteClinic(c.match.name) })}</p>
      </LabCard>
    )
  }
  if (!c.link || c.link === 'JOINED') return null
  return (
    <LabCard title={own('linkTitle')} action={c.link === 'ASKED' && <button type="button" className="lab-more" disabled={busy} onClick={() => void act(() => sendSite('DELETE', `${path(c)}/clinic`))}>{own('linkCancel')}</button>}>
      <p className="hint">{own(`link${c.link}`, { name: quoteClinic(c.clinicName ?? c.name) })}</p>
    </LabCard>
  )
}

/** Долг одной строкой: сколько, с какого дня, «Принять оплату» и «Напомнить». */
function Due({ client: c, pay }: { client: OwnClient; pay?: number }) {
  const { lang, tr, data, busy, act, go, can } = useLab()
  const own = ownText(lang)
  const money = moneyText(lang)
  const [paying, setPaying] = useState(pay != null)
  if (!can.money) return null
  // Можно внести и вперёд — за то, что ещё в работе
  const all = unpaid(data.own, c.id)
  const paid = () => {
    setPaying(false)
    if (pay != null) go(ownClinicHref(c.id), true)
  }
  const day = (at: string) => linkDayText(lang, dateOf(at))
  const since = [c.dueSom > 0 && c.dueSince && money('since', { date: day(c.dueSince) }), c.dueSom > 0 && c.remindedAt && money('reminded', { date: day(c.remindedAt) })].filter(Boolean).join(' · ')
  return (
    <section className="lab-card lab-duebar" aria-label={tr('payment')}>
      <div className="lab-duebar-row">
        <p>{c.dueSom > 0 ? <><span className="hint">{tr('tileOwed')}</span> <strong className="num is-owed">{somText(c.dueSom)}</strong></> : <strong>{tr('noDebtHead')}</strong>}{since && <small className="hint">{since}</small>}</p>
        {!paying && (all > 0 || c.dueSom > 0) && (
          <div className="lab-duebar-btns">
            <button type="button" className={c.dueSom > 0 ? 'btn primary' : 'btn'} disabled={busy} onClick={() => setPaying(true)}>{own('takePay')}</button>
            {c.dueSom > 0 && <a className="btn" target="_blank" rel="noopener noreferrer" href={whatsappUrl(c.phone, billMessage(lang, data.own.labName ?? '', data.own.orders, c))} onClick={() => void act(() => sendSite('POST', `${path(c)}/reminded`))}><LabIcon name="whatsapp" size={18} />{tr('remind')}</a>}
          </div>
        )}
      </div>
      {paying && <LabOwnPay lang={lang} som={pay ?? c.dueSom} max={all} hint={own('payHint')} busy={busy} onCancel={paid} onPay={(som) => void act(() => sendSite('POST', `${path(c)}/pay`, { som })).then((ok) => { if (ok) paid() })} />}
    </section>
  )
}

/** Нужно не каждый день: прошлые оплаты, цены для клиники, её страница и контакты. */
function Rare({ client: c }: { client: OwnClient }) {
  const { lang, tr, data, busy, act, toast, go, can } = useLab()
  const own = ownText(lang)
  const money = moneyText(lang)
  const lab = data.own.labName ?? ''
  const [name, setName] = useState(c.name)
  const [phone, setPhone] = useState(phoneToInput(c.phone))
  const payments = data.own.payments.filter((p) => p.clientId === c.id)
  const last = payments[0]
  const day = (at: string) => linkDayText(lang, dateOf(at))
  const sure = (text: string, ok: string, run: Parameters<typeof act>[0], danger = false) => ask(text, { ok, cancel: own('cancel'), danger }).then((yes) => yes && act(run))
  const copy = () => void navigator.clipboard.writeText(c.url ?? '').then(() => toast({ text: tr('copied') }), () => toast({ bad: true, text: tr('failed') }))
  const changed = name.trim() !== c.name || phoneFromInput(phone) !== c.phone
  return (
    <>
      {can.money && last && (
        <LabFold id="clinic-payments" title={own('payments')} count={payments.length} brief={`${somText(last.som)} · ${day(last.paidAt)}`}>
          <ul className="lab-lines">
            {payments.map((p) => (
              <li key={p.paidAt}>
                <span className="lab-line"><span><strong className="num">{somText(p.som)}</strong><small className="hint">{day(p.paidAt)} · {own('paymentFor', { list: p.orders.map((n) => `№ ${n}`).join(', ') })}</small></span></span>
                <button type="button" className="btn small" disabled={busy} onClick={() => void sure(own('undoPayAsk', { som: somText(p.som) }), own('undoPay'), () => sendSite('POST', `${path(c)}/unpay`, { paidAt: p.paidAt }))}>{own('undoPay')}</button>
              </li>
            ))}
          </ul>
        </LabFold>
      )}
      {can.money && data.own.prices.length > 0 && (
        <LabFold id="clinic-prices" title={money('title')} brief={c.prices.length > 0 ? money('some', { n: c.prices.length }) : money('none')}>
          <p className="hint">{c.prices.length > 0 ? money('some', { n: c.prices.length }) : money('none')}</p>
          <div className="lab-btns">
            <a className="btn" href={clinicPricesHref(c.id)}><LabIcon name="edit" size={18} />{money('set')}</a>
            <a className="btn" href={pdfHref(lang, c.id)} target="_blank" rel="noopener noreferrer"><LabIcon name="orders" size={18} />{money('pdf')}</a>
            {data.own.page && <a className="btn" href={whatsappUrl(c.phone, pageText(lang)('shareText', { name: labCalled(lab), url: labUrl(data.own.page) }))} target="_blank" rel="noopener noreferrer"><LabIcon name="whatsapp" size={18} />{own('sendPrices')}</a>}
          </div>
        </LabFold>
      )}
      {c.url && (
        <LabFold id="clinic-page" title={tr('page')} brief={c.seenAt ? own('seen', { date: day(c.seenAt) }) : own('notSeen')}>
          <p className="hint">{tr('pageHint')}</p>
          <div className="lab-btns">
            <button type="button" className="btn" onClick={copy}><LabIcon name="link" size={18} />{tr('copy')}</button>
            <a className="btn" href={c.url} target="_blank" rel="noopener noreferrer"><LabIcon name="external" size={18} />{tr('openPage')}</a>
            {!c.inTish && <a className="btn" target="_blank" rel="noopener noreferrer" href={whatsappUrl(c.phone, inviteMessage(lang, lab, c.url))}><LabIcon name="whatsapp" size={18} />{own('invite')}</a>}
            <button type="button" className="btn" disabled={busy} onClick={() => void sure(own('newLinkAsk'), own('newLink'), () => sendSite('POST', `${path(c)}/link`))}><LabIcon name="refresh" size={18} />{own('newLink')}</button>
          </div>
          {c.inTish && <p className="hint">{own('inTish')}</p>}
        </LabFold>
      )}
      <LabFold id="clinic-contacts" title={tr('contacts')} brief={formatPhone(c.phone)}>
        <form className="lab-task-form" onSubmit={(e) => { e.preventDefault(); void act(() => patchJson(path(c), { name: name.trim(), phone: phoneFromInput(phone) })) }}>
          <div className="lab-fields">
            <label className="field"><span>{own('name')}</span><input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></label>
            <div className="field"><span>{own('phone')}</span><PhoneInput label={own('phone')} locale={lang} value={phone} onChange={setPhone} /></div>
          </div>
          <div className="lab-task-actions">
            <button type="submit" className="btn primary" disabled={busy || !changed || !name.trim() || !phone.trim()}>{own('save')}</button>
            {can.money && c.open === 0 && c.dueSom === 0 && <button type="button" className="btn lab-quiet" disabled={busy}
              onClick={() => void sure(own('removeClientAsk', { name: quoteClinic(c.name) }), own('removeClient'), () => sendSite('DELETE', path(c)), true).then((ok) => { if (ok) go('#/clinics', true) })}>{own('removeClient')}</button>}
          </div>
        </form>
      </LabFold>
    </>
  )
}
