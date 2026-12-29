import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { refundsAdvance, seesAdvance, takesAdvance } from '../lib/roles'
import { dateOf, somText } from '../lib/time'
import { useAdvance, type Advance } from './advance'
import { GiftRedeemForm } from './GiftRedeem'
import { GiftSheet } from '../print/GiftCertificate'
import { dateText, GIFT_PREFIX, giftFrom, type Gift } from '../print/gift'
import { docDate } from '../print/paper'

type Me = Schemas['BookingViewsMe']
type Entry = Schemas['AdvancesEntry']
type Method = 'CASH' | 'TRANSFER' | 'CARD'

const METHODS: [Method, string][] = [['CASH', 'Наличные'], ['TRANSFER', 'Перевод (Mbank и др.)'], ['CARD', 'Карта (терминал)']]
const METHOD_TEXT: Record<string, string> = { CASH: 'наличными', TRANSFER: 'переводом', CARD: 'картой' }

/** «Айгуль С.» → «Айгуль» — имя на сертификате (на листе можно поправить). */
function firstName(short?: string | null): string {
  return short?.split(' ')[0] ?? ''
}

/** «20.11» — коротко, по Бишкеку: в истории аванса год не нужен. */
function dayMonth(instant: string): string {
  const [, m, d] = dateOf(instant).split('-')
  return `${d}.${m}`
}

function errorText(e: ApiError | null): string | null {
  return e ? e.fieldErrors.amountSom ?? e.fieldErrors.method ?? e.fieldErrors.reason ?? e.fieldErrors.comment ?? e.message : null
}

/** Строка истории словами: «Внесли наличными · на брекеты», «Оплата приёма 20.11», «Вернули: переехал». */
function entryText(e: Entry): string {
  const how = e.method ? ` ${METHOD_TEXT[e.method] ?? ''}` : ''
  switch (e.kind) {
    case 'IN': return `Внесли${how}${e.comment ? ` · ${e.comment}` : ''}`
    case 'REFUND': return `Вернули${how}${e.comment ? ` · ${e.comment}` : ''}`
    case 'GIFT': return `🎁 ${e.comment ?? 'Подарочный сертификат'}`
    case 'SPEND': return `Оплата приёма${e.appointmentStartAt ? ` ${dayMonth(e.appointmentStartAt)}` : ''}`
    default: return e.deltaSom > 0 ? 'Перенос в семье' : 'Ушёл из семьи — аванс остался семье'
  }
}

/**
 * «👛 Аванс» во вкладке «Деньги» карточки пациента (V243): остаток счёта (семьи — общий), «＋ Внести аванс»
 * (регистратура, руководитель), «Вернуть аванс» (руководитель, с причиной) и история: кто внёс, какие приёмы оплачены
 * с аванса. Оплачивают приём «С аванса» в форме оплаты приёма — здесь только деньги вперёд и назад.
 */
export function AdvanceBox({ patientId, me }: { patientId: number; me: Me }) {
  const advance = useAdvance(patientId)
  const [form, setForm] = useState<'in' | 'refund' | 'gift' | null>(null)
  const [all, setAll] = useState(false)
  const [gift, setGift] = useState<Gift | null>(null)
  if (advance.isPending || advance.error) return null
  const a = advance.data
  const entries = a.entries ?? []
  const shown = all ? entries : entries.slice(0, 5)
  return (
    <section className="advance-box" aria-label="Аванс пациента">
      <h3>👛 {a.familyId != null ? 'Аванс семьи' : 'Аванс'}: <span className="num">{somText(a.balanceSom)}</span></h3>
      {a.familyId != null && (
        <p className="hint small">Общий счёт «{a.familyName}»{a.members?.length ? ` — ещё ${a.members.join(', ')}` : ''}: приёмы любого из них можно оплатить с него.</p>
      )}
      {a.balanceSom === 0 && entries.length === 0 && (
        <p className="hint small">Пациент платит вперёд — на брекеты, имплантацию? Внесите аванс: приёмы потом оплачиваются «С аванса».
          Подарок близкому — «🎁 Подарочный сертификат» в той же форме.</p>
      )}
      {(a.gifts?.items ?? []).map((g) => (
        <p key={g.id} className="tone-ok">🎁 Сертификат клиники: <b className="num">{somText(g.leftSom)}</b>
          <span className="hint small">{g.leftSom < g.amountSom ? ` из ${somText(g.amountSom)}` : ''}{g.expiresOn ? ` · до ${dateText(g.expiresOn)}` : ''}{a.familyId != null && g.patient ? ` · ${g.patient}` : ''} — вычтется из счёта за приём</span></p>
      ))}
      {form == null && (seesAdvance(me) || (refundsAdvance(me) && a.balanceSom > 0)) && (
        <div className="actions">
          {takesAdvance(me) && <button type="button" className="btn" onClick={() => setForm('in')}>＋ Внести аванс</button>}
          {/* Сертификат с кодом (V465, «Касса» → «Сертификаты»): погашают все, кто принимает оплату */}
          {seesAdvance(me) && <button type="button" className="btn" onClick={() => setForm('gift')}>🎁 Сертификат</button>}
          {refundsAdvance(me) && a.balanceSom > 0 && <button type="button" className="link" onClick={() => setForm('refund')}>Вернуть аванс</button>}
        </div>
      )}
      {form === 'gift' && <GiftRedeemForm patientId={patientId} onDone={() => setForm(null)} />}
      {(form === 'in' || form === 'refund') && <AdvanceForm patientId={patientId} kind={form} balance={a.balanceSom} onDone={() => setForm(null)}
        onGift={(amountSom, from, patient) => setGift({ amountSom, from, to: firstName(patient), date: docDate(new Date().toISOString()) })} />}
      {shown.length > 0 && (
        <ul className="cash-day-list advance-history" aria-label="История аванса">
          {shown.map((e, i) => (
            <li key={`${e.at}-${i}`}>
              <span className="when num">{e.at ? dayMonth(e.at) : ''}</span>
              <span className="what">{entryText(e)}{a.familyId != null && e.patient ? <span className="hint"> · {e.patient}</span> : null}
                {e.by ? <span className="hint"> · {e.by}</span> : null}
                {e.kind === 'IN' && giftFrom(e.comment) != null && (
                  <> <button type="button" className="link" onClick={() => setGift({ amountSom: e.deltaSom, from: giftFrom(e.comment) ?? '',
                    to: firstName(e.patient), date: e.at ? docDate(e.at) : '' })}>🖨 Сертификат</button></>
                )}</span>
              <span className={`sum num${e.deltaSom < 0 ? ' tone-bad' : ' tone-ok'}`}>{e.deltaSom > 0 ? '+' : '−'}{somText(Math.abs(e.deltaSom))}</span>
            </li>
          ))}
        </ul>
      )}
      {entries.length > shown.length && <button type="button" className="link" onClick={() => setAll(true)}>Вся история ({entries.length})</button>}
      {gift && <GiftSheet gift={gift} clinic={me.clinic?.brandName || me.clinic?.name || ''} onClose={() => setGift(null)} />}
    </section>
  )
}

/** «Внести аванс» (сумма, способ, комментарий) или «Вернуть аванс» (сумма до остатка, способ, причина). */
export function AdvanceForm({ patientId, kind, balance, onDone, onGift }: {
  patientId: number; kind: 'in' | 'refund'; balance: number; onDone: () => void
  /** внесли подарочный сертификат — открыть лист печати (сумма и от кого) */
  onGift?: (amountSom: number, from: string, patient?: string | null) => void
}) {
  const client = useQueryClient()
  const refund = kind === 'refund'
  const [amount, setAmount] = useState(refund ? String(balance) : '')
  const [method, setMethod] = useState<Method>('CASH')
  const [text, setText] = useState('')
  // «🎁 Подарочный сертификат»: аванс, который за пациента внёс близкий; в комментарий — «Подарочный сертификат от …»
  const [isGift, setGift] = useState(false)
  const comment = isGift ? `${GIFT_PREFIX}${text.trim() ? ` от ${text.trim()}` : ''}` : text.trim()
  const save = useMutation<Advance, ApiError>({
    mutationFn: () => {
      const path = { params: { path: { patientId } } }
      const amountSom = amount === '' ? undefined : Number(amount)
      return refund
        ? unwrap(api.POST('/api/patients/{patientId}/advance/refund', { ...path, body: { amountSom, method, reason: text.trim() } }))
        : unwrap(api.POST('/api/patients/{patientId}/advance', { ...path, body: { amountSom, method, comment: comment || undefined } }))
    },
    onSuccess: (data) => {
      client.setQueryData(['advance', patientId], data)
      // Остаток семьи — у каждого её пациента; касса и касса дня видят внесение и возврат
      for (const k of ['advance', 'revenue', 'cash-entries', 'cash-day', 'family', 'families']) void client.invalidateQueries({ queryKey: [k] })
      if (isGift && onGift) onGift(Number(amount), text.trim(), data.entries?.find((e) => e.kind === 'IN' && e.patientId === patientId)?.patient)
      onDone()
    },
  })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    save.mutate()
  }
  return (
    <form className="form sub-form" aria-label={refund ? 'Вернуть аванс' : 'Внести аванс'} onSubmit={submit}>
      <label className="field"><span>{refund ? `Сколько вернуть, сом (на авансе ${somText(balance)})` : 'Сумма аванса, сом'}</span>
        <input inputMode="numeric" autoFocus value={amount} placeholder="20 000" onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} /></label>
      <div className="segments" role="group" aria-label={refund ? 'Как вернули' : 'Как внесли'}>
        {METHODS.map(([m, t]) => <button key={m} type="button" aria-pressed={method === m} onClick={() => setMethod(m)}>{t}</button>)}
      </div>
      {!refund && (
        <label className="check"><input type="checkbox" checked={isGift} onChange={(e) => setGift(e.target.checked)} />
          🎁 Подарочный сертификат — оплатил близкий, после «Внести» откроется лист для печати</label>
      )}
      <label className="field"><span>{refund ? 'Причина возврата' : isGift ? 'От кого (можно не писать)' : 'Комментарий (можно не писать)'}</span>
        <input value={text} maxLength={isGift ? 60 : 200} autoComplete="off" placeholder={refund ? 'Лечение отменили' : isGift ? 'Азамата' : 'На брекеты'}
          onChange={(e) => setText(e.target.value)} /></label>
      {refund && <p className="hint small">Деньги уходят из клиники: возврат наличными — расход в «Кассе дня».</p>}
      {save.error && <p className="error" role="alert">{errorText(save.error)}</p>}
      <div className="actions">
        <button type="submit" className="btn primary" disabled={save.isPending || !Number(amount) || (refund && !text.trim())}>
          {refund ? 'Вернуть' : 'Внести'}{amount ? ` ${somText(Number(amount))}` : ''}</button>
        <button type="button" className="btn ghost" onClick={onDone}>Отмена</button>
      </div>
    </form>
  )
}
