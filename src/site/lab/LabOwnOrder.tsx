import { useState } from 'react'

import { ask } from '../../lib/confirm'
import { whatsappUrl } from '../../lib/texts'
import { dateOf, somText } from '../../lib/time'
import { linkDayText } from '../linkPage'
import { patchJson, sendSite, type SiteProblem } from '../web'
import { useLab } from './labContext'
import { making, whenOf, type Work } from './labData'
import { LabIcon } from './LabIcon'
import { LabOwnForm, type OrderDraft } from './LabOwnForm'
import { LabOwnPay } from './LabOwnPay'
import { LabOwnRework } from './LabOwnRework'
import { orderMessage, ownText, rest, STATUSES, type OwnOrder, type OwnStatus } from './labOwnTexts'
import { ownClinicHref, ownOrderHref } from './labRoute'
import { OrderTeam } from './LabTeam'
import { LabToothMap } from './LabToothMap'
import { teethOf } from './labTeethCodes'
import { LabCard, LabEmpty, LabPage } from './LabUi'
import { unitsOf } from './labUnits'
import { DueChip, StageChip } from './LabWorks'

/** «Новый заказ» и правка: одна форма (LabOwnForm). ?like=12 — повторить заказ, ?client=5 — сразу эта клиника. */
export function LabNewOrder({ query, was }: { query?: URLSearchParams; was?: OwnOrder }) {
  const { lang, tr, data, reload, go } = useLab()
  const own = ownText(lang)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<SiteProblem | null>(null)
  const like = data.own.orders.find((o) => o.id === Number(query?.get('like')))
  const client = data.own.clients.find((c) => c.id === Number(query?.get('client')))
  const back = was ?? like ? ownOrderHref((was ?? like)!.id) : client ? ownClinicHref(client.id) : '#/orders'
  const save = async (draft: OrderDraft) => {
    setBusy(true)
    const { status, data: saved, problem: bad } = was ? await patchJson<OwnOrder>(`/web/l/own/orders/${was.id}`, draft) : await sendSite<OwnOrder>('POST', '/web/l/own/orders', draft)
    if (saved) await reload()
    setBusy(false)
    if (saved) return go(ownOrderHref(saved.id), true)
    setProblem(status === 0 ? { detail: own('offline') } : bad ?? {})
  }
  return (
    <LabPage title={was ? own('order', { n: was.number }) : tr('add')} back={{ href: back, label: tr('back') }}>
      <LabOwnForm lang={lang} own={data.own} was={was} like={like} client={client?.id} busy={busy} problem={problem} onSave={(d) => void save(d)} onCancel={() => go(back, true)} />
    </LabPage>
  )
}

/** Карточка своего заказа: слева — состояние, работа и кто делает; справа — сообщение клинике, деньги и редкие действия. */
export function OwnOrderPage({ id, edit }: { id: number; edit: boolean }) {
  const { lang, tr, data, works, act, move, busy, go } = useLab()
  const own = ownText(lang)
  const [paying, setPaying] = useState(false)
  const [returning, setReturning] = useState(false)
  const w = works.find((x) => x.own?.id === id)
  const o = w?.own
  const client = data.own.clients.find((c) => c.id === o?.clientId)
  if (!w || !o || !client) return <LabPage title={tr('orders')} back={{ href: '#/orders', label: tr('allOrders') }}><LabEmpty icon="orders" title={tr('gone')} /></LabPage>
  if (edit) return <LabNewOrder was={o} />
  const path = `/web/l/own/orders/${o.id}`
  const facts: [string, string | null | undefined][] = [[own('teeth'), o.teeth], [own('shade'), o.shade], [own('mark'), o.mark], [own('dueLabel'), o.dueOn && linkDayText(lang, o.dueOn)], [tr('created'), linkDayText(lang, dateOf(o.createdAt))]]
  const told = o.told === o.status
  return (
    <LabPage title={own('order', { n: o.number })} sub={<a href={ownClinicHref(client.id)}>{client.name}</a>} back={{ href: '#/orders', label: tr('allOrders') }}
      actions={<>
        <a className="btn" href={`${ownOrderHref(o.id)}/edit`}><LabIcon name="edit" size={18} />{own('edit')}</a>
        <a className="btn" href={`#/orders/new?like=${o.id}`}><LabIcon name="repeat" size={18} />{tr('repeat')}</a>
        <a className="btn" href={`tel:+${client.phone}`}><LabIcon name="phone" size={18} />{own('call')}</a>
      </>}>
      <div className="lab-cols is-even is-order">
        <div className="lab-col">
          <LabCard title={own('status')} className="is-status">
            <Stepper work={w} onPick={(s) => void move(w, s)} />
            {(o.status === 'DONE' || o.status === 'SHIPPED' || o.status === 'FITTING_READY') && (returning
              ? <LabOwnRework lang={lang} busy={busy} onCancel={() => setReturning(false)} onSave={(dueOn) => void act(() => sendSite('POST', `${path}/rework`, { dueOn })).then((ok) => { if (ok) setReturning(false) })} />
              : <button type="button" className="btn lab-start-btn" onClick={() => setReturning(true)}><LabIcon name="comeback" size={18} />{own('rework')}</button>)}
          </LabCard>
          <LabCard title={tr('details')}>
            <p className="lab-worktitle">{o.work}{o.rework && <em className="lab-rework">{own('reworked')}</em>}</p>
            <dl className="lab-facts">{facts.filter((x) => x[1]).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            {teethOf(o.teeth ?? '').length > 0 && <LabToothMap lang={lang} teeth={teethOf(o.teeth ?? '')} />}
          </LabCard>
          <OrderTeam path={path} lang={lang} units={unitsOf(o)} open={o.status !== 'SHIPPED'} onTeam={() => go('#/team')} />
        </div>
        <div className="lab-col">
          <LabCard title={own('message')} className="is-wa">
            <p className="lab-message">{orderMessage(lang, data.own.labName ?? '', o, o.status, client.url)}</p>
            <a className={told ? 'btn' : 'btn primary is-wa'} href={whatsappUrl(client.phone, orderMessage(lang, data.own.labName ?? '', o, o.status, client.url))} target="_blank" rel="noopener noreferrer" onClick={() => void move(w, o.status, true)}>
              <LabIcon name="whatsapp" size={18} />{own(told ? 'again' : 'send')}</a>
            <p className="hint small">{o.told && o.toldAt ? own('told', { status: own(o.told as OwnStatus), date: linkDayText(lang, dateOf(o.toldAt)) }) : own('notTold')}</p>
          </LabCard>
          <LabCard title={tr('payment')} className="is-pay">
            {o.priceSom ? (
              <>
                <div className="lab-pay"><span>{tr('total')}<strong className="num">{somText(o.priceSom)}</strong></span><span>{tr('received')}<strong className="num">{somText(o.paidSom)}</strong></span><span>{tr('left')}<strong className={rest(o) > 0 ? 'num is-owed' : 'num'}>{somText(rest(o))}</strong></span></div>
                <span className="lab-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, (o.paidSom / o.priceSom) * 100)}%` }} /></span>
                {paying ? (
                  <LabOwnPay lang={lang} som={rest(o)} max={rest(o)} busy={busy} onCancel={() => setPaying(false)} onPay={(som) => void act(() => sendSite('POST', `${path}/paid`, { som })).then((ok) => { if (ok) setPaying(false) })} />
                ) : (
                  <div className="lab-task-actions">
                    {!o.paidAt && <button type="button" className="btn primary" disabled={busy} onClick={() => setPaying(true)}>{own('takePay')}</button>}
                    {o.paidSom > 0 && <button type="button" className="btn" disabled={busy} onClick={() => void ask(own('unpayAsk', { n: o.number }), { ok: own('unpay'), cancel: own('cancel') })
                      .then((yes) => { if (yes) void act(() => sendSite('DELETE', `${path}/paid`)) })}>{own('unpay')}</button>}
                  </div>
                )}
              </>
            ) : <><p className="hint">{tr('noPrice')}</p><a className="btn" href={`${ownOrderHref(o.id)}/edit`}>{tr('setPrice')}</a></>}
          </LabCard>
          {!o.paidSom && <button type="button" className="btn lab-quiet" disabled={busy} onClick={() => void ask(own('removeAsk', { n: o.number }), { ok: own('remove'), cancel: own('cancel'), danger: true })
            .then(async (yes) => { if (yes && await act(() => sendSite('DELETE', path))) go('#/orders', true) })}>{own('remove')}</button>}
        </div>
      </div>
    </LabPage>
  )
}

/** Путь работы шагами: пройденное — с галочкой, нажали любой — состояние сохранилось сразу. */
export function Stepper({ work: w, onPick }: { work: Work; onPick: (status: OwnStatus) => void }) {
  const { lang, busy, today } = useLab()
  const own = ownText(lang)
  const at = STATUSES.indexOf(w.stage as OwnStatus)
  return (
    <>
      <div className="lab-steps-row" role="group" aria-label={own('status')}>
        {STATUSES.map((s, i) => (
          <button key={s} type="button" className={`is-${s}${i < at ? ' is-past' : ''}`} aria-pressed={i === at} disabled={busy} onClick={() => onPick(s)}>
            <span className="lab-step-dot">{i < at ? <LabIcon name="check" size={16} /> : i + 1}</span><span>{own(s)}</span>
          </button>
        ))}
      </div>
      {making(w) && w.dueOn && <p className={whenOf(w.dueOn, today) === 'late' ? 'lab-nowline is-late' : 'lab-nowline'}><StageChip stage={w.stage} /><DueChip work={w} /></p>}
    </>
  )
}
