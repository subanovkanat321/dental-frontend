import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'

import { api, unwrap, type ApiError, type Schemas } from '../api/client'
import { LabTalk, TalkBadge } from '../labtalk/LabTalk'
import { labCalled } from '../lib/clinicName'
import { ask } from '../lib/confirm'
import { plural } from '../lib/plural'
import { shortDay, somText } from '../lib/time'
import { LAB } from './api'
import { incomingTalk } from './crmTalk'
import { LAB_MARK } from './text'
import { useIncoming } from './useIncoming'

type Incoming = Schemas['LabClientViewsIncoming']
type Order = Schemas['LabClientViewsClientOrder']

const works = (o: Order) => o.works.map((w) => [w.work, w.teeth, w.shade].filter(Boolean).join(', ')).join('; ')

/**
 * «Записала лаборатория» (V573, владелец 2026-12-28: «лаборатории и клиники нужно конкретно интегрировать»): лаборатория завела заказ
 * сама и выбрала эту клинику. Сначала вопрос «это ваша лаборатория?», после «Да» — её заказы списком, состояние меняет лаборатория.
 */
export function LabIncoming() {
  const { data } = useIncoming()
  const client = useQueryClient()
  const answer = useMutation<unknown, ApiError, { id: number; ours: boolean }>({
    mutationFn: ({ id, ours }) => unwrap(api.POST('/api/labs/incoming/{id}', { params: { path: { id } }, body: { ours } })),
    onSettled: () => client.invalidateQueries({ queryKey: LAB }),
  })
  if (!data || data.length === 0) return null
  // Врач и администратор клиники бывают у лаборатории отдельными строками — вопрос всё равно один на лабораторию
  const asks = data.filter((i, n) => !i.joined && data.findIndex((x) => !x.joined && x.labName === i.labName) === n)
  const joined = data.filter((i) => i.joined)
  const no = async (i: Incoming) => {
    if (await ask(`Лаборатория ${labCalled(i.labName)} не ваша? Её заказы пропадут, и она узнает, что ошиблась клиникой.`, { ok: 'Не наша', danger: true })) answer.mutate({ id: i.id, ours: false })
  }
  return (
    <>
      {asks.map((i) => {
        const orders = data.filter((x) => !x.joined && x.labName === i.labName).flatMap((x) => x.orders)
        return (
          <section key={i.id} className="lab-ask" aria-label={`Лаборатория ${labCalled(i.labName)}`}>
            <h3>Лаборатория {labCalled(i.labName)} записала для вас {orders.length} {plural(orders.length, 'заказ', 'заказа', 'заказов')}</h3>
            {orders.length > 0 && <ul>{orders.slice(0, 3).map((o) => <li key={o.number}>№ {o.number} — {works(o)}</li>)}</ul>}
            <p className="hint">Это ваша лаборатория? Ответите «Да» — будете видеть, что готово, и отправлять ей наряды прямо из карточки пациента.</p>
            {answer.error && <p className="error" role="alert">{Object.values(answer.error.fieldErrors)[0] ?? answer.error.message}</p>}
            <div className="lab-ask-actions">
              <button type="button" className="btn primary" disabled={answer.isPending} onClick={() => answer.mutate({ id: i.id, ours: true })}>Да, наша</button>
              <button type="button" className="btn" disabled={answer.isPending} onClick={() => void no(i)}>Не наша</button>
            </div>
          </section>
        )
      })}
      {joined.length > 0 && (
        <section className="calm-day lab-group" aria-label="Записала лаборатория">
          <h3>Записала лаборатория <span className="hint">{joined.reduce((n, i) => n + i.orders.length, 0)}</span></h3>
          <ul className="lab-cards">{joined.flatMap((i) => i.orders.map((o) => <Row key={`${i.id}-${o.number}`} from={i} order={o} />))}</ul>
        </section>
      )}
    </>
  )
}

/** Заказ лаборатории — только для чтения: состояние меняет она; спросить её можно тут же. Метка пациента — как её написала лаборатория. */
function Row({ from, order: o }: { from: Incoming; order: Order }) {
  const client = useQueryClient()
  const [talking, setTalking] = useState(false)
  return (
    <li className="lab-card">
      <div className="lab-card-head">
        <span className="lab-card-open">
          <span className="lab-card-title"><strong className="num">№ {o.number}</strong> · {from.labName}{o.dueOn && o.status !== 'DONE' && o.status !== 'SHIPPED' && <> · <span className="nowrap">срок {shortDay(o.dueOn)}</span></>}</span>
          {o.mark && <span className="lab-card-patient">{o.mark}</span>}
        </span>
        <span className={o.status === 'DONE' || o.status === 'FITTING_READY' ? 'lab-badge s-ready' : 'lab-badge s-sent'}>{LAB_MARK[o.status] ?? o.status}</span>
      </div>
      <p className="lab-in-work">{works(o)}{o.doctor && ` · ${o.doctor}`}{o.priceSom != null && <> · <span className="num nowrap">{somText(o.priceSom)}</span></>}</p>
      <div className="lab-card-actions">
        <button type="button" className="btn small" aria-expanded={talking} aria-label={`${talking ? 'Свернуть переписку' : 'Написать лаборатории'}: № ${o.number}`} onClick={() => setTalking(!talking)}>
          {talking ? 'Свернуть' : 'Написать'}{!talking && <TalkBadge n={o.unread} lang="ru" />}</button>
      </div>
      {talking && <LabTalk io={incomingTalk(from.id, o.number)} lang="ru" side="clinic" onRead={() => void client.invalidateQueries({ queryKey: LAB })} />}
    </li>
  )
}
