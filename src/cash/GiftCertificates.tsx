import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Fragment, useState, type FormEvent } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { DateInput } from '../layout/DateInput'
import { EmptyState } from '../layout/EmptyState'
import { Loading } from '../layout/Loading'
import { addDays, shortDate, somText, todayIn } from '../lib/time'
import { GiftSheet } from '../print/GiftCertificate'
import { codeText, dateText, type Gift } from '../print/gift'
import { docDate } from '../print/paper'

type Me = Schemas['BookingViewsMe']
type Certificate = Schemas['GiftCertificatesCertificate']
type Method = 'CASH' | 'TRANSFER' | 'CARD'

const METHODS: [Method, string][] = [['CASH', 'Наличные'], ['TRANSFER', 'Перевод (Mbank и др.)'], ['CARD', 'Карта (терминал)']]

const STATUS: Record<string, string> = { ACTIVE: 'Действует', REDEEMED: 'Погашен', EXPIRED: 'Истёк', CANCELLED: 'Отменён' }
const TONE: Record<string, string> = { ACTIVE: 'tone-ok', REDEEMED: 'hint', EXPIRED: 'tone-bad', CANCELLED: 'hint' }

/** Год со дня продажи — срок по умолчанию (сервер подставит то же, если не прислать). */
function inYear(today: string): string {
  const [y, m, d] = today.split('-')
  return m === '02' && d === '29' ? `${Number(y) + 1}-02-28` : `${Number(y) + 1}-${m}-${d}`
}

function errorText(e: ApiError | null): string | null {
  return e ? e.fieldErrors.amountSom ?? e.fieldErrors.method ?? e.fieldErrors.from ?? e.fieldErrors.expiresOn ?? e.fieldErrors.reason
    ?? e.message : null
}

/** Лист A5 для сертификата из списка: код, срок, от кого; «кому» — вписать на листе. */
function sheetOf(c: Certificate): Gift {
  return { amountSom: c.amountSom, from: c.from ?? '', to: '', date: c.createdAt ? docDate(c.createdAt) : '', code: c.code, until: c.expiresOn }
}

/** Что с сертификатом, словами: «Погашен 20.12 · Айгуль С.», «Отменён: ошиблись суммой». */
function statusText(c: Certificate): string {
  const base = STATUS[c.status ?? ''] ?? ''
  if (c.status === 'REDEEMED') return `${base}${c.redeemedAt ? ` ${shortDate(c.redeemedAt)}` : ''}${c.redeemedPatient ? ` · ${c.redeemedPatient}` : ''}`
  if (c.status === 'CANCELLED') return `${base}${c.cancelReason ? `: ${c.cancelReason}` : ''}`
  return base
}

/**
 * «Касса → Сертификаты» (V465): подарочные сертификаты «на предъявителя». «＋ Продать сертификат» — сумма, как заплатили,
 * от кого, срок; сервер выдаёт код, лист A5 открывается сразу. Ниже — список: действует, погашен (кому), истёк, отменён;
 * сверху — сколько клиника должна по действующим. «Отменить» (вернули деньги) — руководитель. Погашают в карточке
 * пациента («Деньги» → «🎁 Сертификат») и в оплате приёма.
 */
export function GiftCertificatesTab({ me }: { me: Me }) {
  const list = useQuery({
    queryKey: ['gift-certificates'],
    queryFn: () => unwrap(api.GET('/api/gift-certificates')),
  })
  const [selling, setSelling] = useState(false)
  const [cancelling, setCancelling] = useState<number | null>(null)
  const [sheet, setSheet] = useState<Gift | null>(null)
  const clinic = me.clinic?.brandName || me.clinic?.name || ''
  const items = list.data?.items ?? []
  return (
    <section className="card-block gift-certificates" aria-label="Подарочные сертификаты">
      <h2>🎁 Подарочные сертификаты</h2>
      <p className="hint small">Подарок человеку, которого ещё нет в базе: продайте сертификат — на листе будет код. Получатель придёт —
        введите код в его карточке («Деньги» → «🎁 Сертификат») или в оплате приёма: сумма перейдёт в аванс пациента.</p>
      {list.data && list.data.activeCount > 0 && (
        <p className="gift-active">Действуют: <b className="num">{list.data.activeCount}</b> на <b className="num">{somText(list.data.activeSom)}</b>
          <span className="hint small"> — клиника должна их услугами</span></p>
      )}
      {selling
        ? <SellForm onDone={(c) => { setSelling(false); if (c) setSheet(sheetOf(c)) }} />
        : <div className="actions"><button type="button" className="btn primary" onClick={() => setSelling(true)}>＋ Продать сертификат</button></div>}
      {list.isPending ? <Loading />
        : list.error ? <p className="error">{list.error.message}</p>
        : !items.length ? <EmptyState compact title="Сертификатов ещё не продавали" />
        : (
          <table className="table" aria-label="Сертификаты">
            <thead>
              <tr><th>Код</th><th className="r">Сумма</th><th>Продан</th><th>До</th><th>Состояние</th><th aria-label="Действия" /></tr>
            </thead>
            <tbody>
              {items.map((c) => (
                <Fragment key={c.id}>
                <tr>
                  <td className="nowrap num gift-code-cell">{c.code ? codeText(c.code) : ''}{c.from ? <span className="hint small"> · от {c.from}</span> : null}</td>
                  <td className="nowrap strong num r">{somText(c.amountSom)}</td>
                  <td className="nowrap">{c.createdAt ? shortDate(c.createdAt) : ''}{c.soldBy ? <span className="hint small"> · {c.soldBy}</span> : null}</td>
                  <td className="nowrap">{c.expiresOn ? dateText(c.expiresOn) : ''}</td>
                  <td className={TONE[c.status ?? ''] ?? ''}>{statusText(c)}</td>
                  <td className="nowrap">
                    {c.status === 'ACTIVE' && <button type="button" className="link" aria-label={`Печать: сертификат ${c.code ? codeText(c.code) : ''}`}
                      onClick={() => setSheet(sheetOf(c))}>🖨</button>}
                    {me.admin && (c.status === 'ACTIVE' || c.status === 'EXPIRED') && cancelling !== c.id && (
                      <> <button type="button" className="link danger-link" onClick={() => setCancelling(c.id)}>Отменить</button></>
                    )}
                  </td>
                </tr>
                {/* Форма отмены — своей строкой на всю ширину: в ячейке «Действия» (nowrap) она раздвигала таблицу за край экрана */}
                {cancelling === c.id && (
                  <tr className="gift-cancel-row"><td colSpan={6}><CancelForm certificate={c} onDone={() => setCancelling(null)} /></td></tr>
                )}
                </Fragment>
              ))}
            </tbody>
          </table>
        )}
      {sheet && <GiftSheet gift={sheet} clinic={clinic} onClose={() => setSheet(null)} />}
    </section>
  )
}

/** «Продать сертификат»: сумма, как заплатили, от кого (можно пусто), действует до (по умолчанию — год). */
function SellForm({ onDone }: { onDone: (sold: Certificate | null) => void }) {
  const client = useQueryClient()
  const today = todayIn()
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState<Method>('CASH')
  const [from, setFrom] = useState('')
  const [until, setUntil] = useState(inYear(today))
  const sell = useMutation<Certificate, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/gift-certificates', {
      body: { amountSom: amount === '' ? undefined : Number(amount), method, from: from.trim() || undefined, expiresOn: until || undefined },
    })),
    onSuccess: (data) => {
      // Продажа — поступление кассы дня
      for (const k of ['gift-certificates', 'revenue', 'cash-entries', 'cash-day']) void client.invalidateQueries({ queryKey: [k] })
      onDone(data)
    },
  })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    sell.mutate()
  }
  return (
    <form className="form sub-form" aria-label="Продать сертификат" onSubmit={submit}>
      <label className="field"><span>Сумма сертификата, сом</span>
        <input inputMode="numeric" autoFocus value={amount} placeholder="5 000" onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} /></label>
      <div className="segments" role="group" aria-label="Как заплатили">
        {METHODS.map(([m, t]) => <button key={m} type="button" aria-pressed={method === m} onClick={() => setMethod(m)}>{t}</button>)}
      </div>
      <label className="field"><span>От кого (можно не писать)</span>
        <input value={from} maxLength={60} autoComplete="off" placeholder="Азамата" onChange={(e) => setFrom(e.target.value)} /></label>
      <label className="field"><span>Действует до</span>
        <DateInput value={until} min={addDays(today, 1)} onChange={(e) => setUntil(e.target.value)} /></label>
      <p className="hint small">Деньги — в кассе сегодня; выручкой станут, когда сертификатом оплатят приём. После «Продать» откроется лист с кодом.</p>
      {sell.error && <p className="error" role="alert">{errorText(sell.error)}</p>}
      <div className="actions">
        <button type="submit" className="btn primary" disabled={sell.isPending || !Number(amount)}>
          Продать{amount ? ` за ${somText(Number(amount))}` : ''}</button>
        <button type="button" className="btn ghost" onClick={() => onDone(null)}>Отмена</button>
      </div>
    </form>
  )
}

/** «Отменить» (руководитель): деньги вернули покупателю — как и причина; наличными — расход «Кассы дня». */
function CancelForm({ certificate, onDone }: { certificate: Certificate; onDone: () => void }) {
  const client = useQueryClient()
  const [method, setMethod] = useState<Method>(certificate.method === 'TRANSFER' || certificate.method === 'CARD' ? certificate.method : 'CASH')
  const [reason, setReason] = useState('')
  const cancel = useMutation<Certificate, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/gift-certificates/{id}/cancel', {
      params: { path: { id: certificate.id } }, body: { method, reason: reason.trim() },
    })),
    onSuccess: () => {
      for (const k of ['gift-certificates', 'cash-day']) void client.invalidateQueries({ queryKey: [k] })
      onDone()
    },
  })
  return (
    <form className="form sub-form" aria-label="Отменить сертификат" onSubmit={(e) => { e.preventDefault(); cancel.mutate() }}>
      <p className="hint small">Вернули {somText(certificate.amountSom)} покупателю — возврат наличными уменьшит «Кассу дня».</p>
      <div className="segments" role="group" aria-label="Как вернули">
        {METHODS.map(([m, t]) => <button key={m} type="button" aria-pressed={method === m} onClick={() => setMethod(m)}>{t}</button>)}
      </div>
      <label className="field"><span>Причина</span>
        <input value={reason} maxLength={200} autoFocus placeholder="Ошиблись суммой" onChange={(e) => setReason(e.target.value)} /></label>
      {cancel.error && <p className="error" role="alert">{errorText(cancel.error)}</p>}
      <div className="actions">
        <button type="submit" className="btn danger" disabled={cancel.isPending || !reason.trim()}>Отменить сертификат</button>
        <button type="button" className="btn ghost" onClick={onDone}>Не отменять</button>
      </div>
    </form>
  )
}
