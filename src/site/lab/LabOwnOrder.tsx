import { useState } from 'react'

import { Capsule } from '../../layout/Capsule'
import { LabTalk } from '../../labtalk/LabTalk'
import { siteTalk } from '../../labtalk/labTalkIo'
import { talkText } from '../../labtalk/labTalkTexts'
import { ask } from '../../lib/confirm'
import { whatsappUrl } from '../../lib/texts'
import { dateOf, somText } from '../../lib/time'
import { linkDayText } from '../linkPage'
import { patchJson, sendSite, type SiteProblem } from '../web'
import { blankText } from './labBlankTexts'
import { useLab } from './labContext'
import { LabFiles } from './LabFiles'
import { LabIcon } from './LabIcon'
import { LabMissing } from './LabMissing'
import { LabOrderCost, LabPriceChanges } from './LabOrderCost'
import { LabOwnForm, type OrderDraft } from './LabOwnForm'
import { OrderTeam } from './LabOrderTeam'
import { LabOwnPay } from './LabOwnPay'
import { LabOwnRework } from './LabOwnRework'
import { LabOwnWork } from './LabOwnWork'
import { LabReworks } from './LabReworks'
import { orderMessage, ownText, rest, workLine, type OwnOrder, type OwnStatus } from './labOwnTexts'
import { ownClinicHref, ownOrderHref } from './labRoute'
import { Stepper } from './LabStage'
import { LabCard, LabEmpty, LabPage } from './LabUi'
import { ownUnits } from './labUnits'

/** «Новый заказ» и правка: одна форма (LabOwnForm). ?like=12 — повторить заказ, ?client=5 — сразу эта клиника, work, teeth, shade, due — со слов «Альтрону». */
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
      <LabOwnForm lang={lang} own={data.own} was={was} like={like} asked={query?.has('work') || query?.has('teeth') || query?.has('due') || query?.has('shade') ? query : undefined} client={client?.id} busy={busy} problem={problem} onSave={(d) => void save(d)} onCancel={() => go(back, true)} />
    </LabPage>
  )
}

/**
 * Свой заказ, сверху вниз: состояние и чего не хватает, сообщение клинике, сама работа, кто делает, переписка, деньги, фото.
 * Одной лентой на всю ширину (владелец, 2026-12-31: «просто сверху вниз, как ленту»).
 */
export function OwnOrderPage({ id, edit }: { id: number; edit: boolean }) {
  const { lang, tr, data, works, act, move, busy, today, go, reload, can } = useLab()
  const own = ownText(lang)
  const [paying, setPaying] = useState(false)
  const [returning, setReturning] = useState(false)
  const [question, setQuestion] = useState<{ text: string }>()
  const w = works.find((x) => x.own?.id === id)
  const o = w?.own
  const client = data.own.clients.find((c) => c.id === o?.clientId)
  if (!w || !o || !client) return <LabPage title={tr('orders')} back={{ href: '#/orders', label: tr('allOrders') }}><LabEmpty icon="orders" title={tr('gone')} /></LabPage>
  if (edit) return <LabNewOrder was={o} />
  const path = `/web/l/own/orders/${o.id}`
  const told = o.told === o.status
  const message = orderMessage(lang, data.own.labName ?? '', o, o.status, client.url, !client.inTish)
  return (
    <LabPage title={own('order', { n: o.number })} sub={<a href={ownClinicHref(client.id)}>{client.name}</a>} back={{ href: '#/orders', label: tr('allOrders') }}
      actions={<>
        <a className="btn" href={`${ownOrderHref(o.id)}/edit`}><LabIcon name="edit" size={18} />{own('edit')}</a>
        <a className="btn" href={`#/orders/new?like=${o.id}`}><LabIcon name="repeat" size={18} />{tr('repeat')}</a>
        <a className="btn" href={`tel:+${client.phone}`}><LabIcon name="phone" size={18} />{own('call')}</a>
        <a className="btn" href={`${ownOrderHref(o.id)}/blank`}><LabIcon name="qr" size={18} />{blankText(lang)('blank')}</a>
      </>}>
      <LabCard title={own('status')} className="is-status">
        <Stepper lang={lang} today={today} busy={busy} stage={o.status} dueOn={o.dueOn} dueAt={o.dueAt} onPick={(s) => void move(w, s)} />
        {(o.status === 'DONE' || o.status === 'SHIPPED' || o.status === 'FITTING_READY') && (returning
          ? <LabOwnRework lang={lang} busy={busy} money={can.money} onCancel={() => setReturning(false)} onSave={(draft) => void act(() => sendSite('POST', `${path}/rework`, draft)).then((ok) => { if (ok) setReturning(false) })} />
          : <button type="button" className="btn lab-start-btn" onClick={() => setReturning(true)}><LabIcon name="comeback" size={18} />{own('rework')}</button>)}
      </LabCard>
      {(o.status === 'ACCEPTED' || o.status === 'IN_WORK') && <LabMissing number={o.number} works={o.works} dueOn={o.dueOn} extra={o.note} onAsk={(text) => setQuestion({ text })} />}
      <LabCard title={own('message')} className="is-wa">
        <div className="lab-tellrow">
          {/* Сам адрес длинный и ничего не говорит: показываем, что он там есть, — в WhatsApp он уйдёт целиком */}
          <p className="lab-message">{client.url ? message.replace(client.url, tr('pageLink')) : message}</p>
          <div>
            <a className={told ? 'btn' : 'btn primary is-wa'} href={whatsappUrl(client.phone, message)} target="_blank" rel="noopener noreferrer" onClick={() => void move(w, o.status, true)}>
              <LabIcon name="whatsapp" size={18} />{own(told ? 'again' : 'send')}</a>
            <p className="hint small">{o.told && o.toldAt ? own('told', { status: own(o.told as OwnStatus), date: linkDayText(lang, dateOf(o.toldAt)) }) : own('notTold')}</p>
          </div>
        </div>
      </LabCard>
      <LabOwnWork lang={lang} job={o} more={[[own('doctorName'), o.doctor], [tr('created'), linkDayText(lang, dateOf(o.createdAt))]]} />
      {o.rework && <LabReworks path={path} stamp={`${o.status}/${o.priceSom}`} />}
      <OrderTeam path={path} lang={lang} units={ownUnits(o.works)} open={o.status !== 'SHIPPED'} marked={o.status === 'DONE'} stamp={`${o.status}/${w.steps?.done}/${workLine(o)}`} onTeam={() => go('#/team')} />
      <LabCard title={talkText(lang)('title')} className="is-talk">
        <LabTalk io={siteTalk(`${path}/messages`)} lang={lang} side="lab" draft={question} onRead={() => void reload()}
          tell={client.url && whatsappUrl(client.phone, talkText(lang)('told', { n: o.number, url: client.url }))} />
      </LabCard>
      {can.money && (
        <LabCard title={tr('payment')} className="is-pay">
          {o.priceSom ? (
            <>
              <div className="lab-pay"><span>{tr('total')}<strong className="num">{somText(o.priceSom)}</strong></span><span>{tr('received')}<strong className="num">{somText(o.paidSom)}</strong></span><span>{tr('left')}<strong className={rest(o) > 0 ? 'num is-owed' : 'num'}>{somText(rest(o))}</strong></span></div>
              <Capsule size="sm" percent={(o.paidSom / o.priceSom) * 100} now={o.paidSom} max={o.priceSom} tone={o.paidSom >= o.priceSom ? 'done' : 'accent'} label={tr('received')} />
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
          ) : <div className="lab-duebar-row"><p className="hint">{tr('noPrice')}</p><a className="btn" href={`${ownOrderHref(o.id)}/edit`}>{tr('setPrice')}</a></div>}
          <LabPriceChanges order={o} />
        </LabCard>
      )}
      {can.money && <LabOrderCost order={o} />}
      <LabFiles path={path} passport={o.status === 'DONE' || o.status === 'SHIPPED'} />
      {!o.paidSom && <button type="button" className="btn lab-quiet" disabled={busy} onClick={() => void ask(own('removeAsk', { n: o.number }), { ok: own('remove'), cancel: own('cancel'), danger: true })
        .then(async (yes) => { if (yes && await act(() => sendSite('DELETE', path))) go('#/orders', true) })}>{own('remove')}</button>}
    </LabPage>
  )
}
