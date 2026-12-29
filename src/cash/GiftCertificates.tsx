import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Fragment, useState, type FormEvent } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { DateInput } from '../layout/DateInput'
import { EmptyState } from '../layout/EmptyState'
import { Loading } from '../layout/Loading'
import { plural } from '../lib/plural'
import { addDays, shortDate, somText, todayIn } from '../lib/time'
import { GiftSheet } from '../print/GiftCertificate'
import { codeText, dateText, type Gift } from '../print/gift'
import { docDate } from '../print/paper'

import './gifts.css'

type Me = Schemas['BookingViewsMe']
type Certificate = Schemas['GiftCertificatesCertificate']
type Method = 'CASH' | 'TRANSFER' | 'CARD'

const METHODS: [Method, string][] = [['CASH', 'Наличные'], ['TRANSFER', 'Перевод'], ['CARD', 'Карта']]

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
  return { amountSom: c.amountSom, from: c.from ?? '', to: '', date: c.createdAt ? docDate(c.createdAt) : '', code: c.code, until: c.expiresOn, free: c.free }
}

/** Что с сертификатом, словами: «Погашен 20.12 · Айгуль С.», «Отменён: ошиблись суммой». */
function statusText(c: Certificate): string {
  const base = STATUS[c.status ?? ''] ?? ''
  if (c.free && c.status === 'ACTIVE' && c.redeemedPatient) {
    return `Записан: ${c.redeemedPatient}${c.leftSom != null && c.leftSom < c.amountSom ? ` · осталось ${somText(c.leftSom)}` : ''}`
  }
  if (c.status === 'REDEEMED') return `${base}${c.redeemedAt ? ` ${shortDate(c.redeemedAt)}` : ''}${c.redeemedPatient ? ` · ${c.redeemedPatient}` : ''}`
  if (c.status === 'CANCELLED') return `${base}${c.cancelReason ? `: ${c.cancelReason}` : ''}`
  return base
}

/**
 * «Касса → Сертификаты» (V465): подарочные сертификаты «на предъявителя». «＋ Продать сертификат» — сумма, как заплатили,
 * от кого, срок; сервер выдаёт код, лист A5 открывается сразу. Ниже — список: действует, погашен (кому), истёк, отменён;
 * сверху — сколько клиника должна по действующим. «Отменить» (вернули деньги) — руководитель. «🎁 Подарить от клиники» (V576,
 * владелец 2026-12-28) — бесплатный: не деньги, а скидка в счёте, в кассу и выручку не попадает. Погашают в карточке
 * пациента («Деньги» → «🎁 Сертификат») и в оплате приёма.
 */
export function GiftCertificatesTab({ me }: { me: Me }) {
  const list = useQuery({
    queryKey: ['gift-certificates'],
    queryFn: () => unwrap(api.GET('/api/gift-certificates')),
  })
  const [form, setForm] = useState<'sell' | 'give' | null>(null)
  // Номера проданных и бесплатных могут совпасть — они из разных таблиц
  const [cancelling, setCancelling] = useState<string | null>(null)
  const [given, setGiven] = useState(0)
  const [sheet, setSheet] = useState<Gift | null>(null)
  const clinic = me.clinic?.brandName || me.clinic?.name || ''
  const items = list.data?.items ?? []
  return (
    <section className="card-block gift-certificates" aria-label="Подарочные сертификаты">
      <h2>🎁 Подарочные сертификаты</h2>
      <p className="hint small">Подарок человеку, которого ещё нет в базе: продайте сертификат — на листе будет код. Получатель придёт —
        введите код в его карточке («Деньги» → «🎁 Сертификат») или в оплате приёма: сумма перейдёт в аванс пациента.{me.admin && ' Бесплатный, от клиники, вычтется из счёта — в кассу он не попадает.'}</p>
      {list.data && list.data.activeCount > 0 && (
        <p className="gift-active">Действуют: <b className="num">{list.data.activeCount}</b> на <b className="num">{somText(list.data.activeSom)}</b>
          <span className="hint small"> — клиника должна их услугами</span></p>
      )}
      {list.data && list.data.freeCount > 0 && (
        <p className="gift-active">Подарены клиникой: <b className="num">{list.data.freeCount}</b><span className="hint small"> — могут вычесть из счетов ещё {somText(list.data.freeSom)}</span></p>
      )}
      {given > 1 && <p className="pay-tag-note" role="status">🎁 Готово: {given} {plural(given, 'сертификат', 'сертификата', 'сертификатов')}. Лист каждого — «🖨» в списке.</p>}
      {form === 'sell' && <SellForm onDone={(c) => { setForm(null); if (c) setSheet(sheetOf(c)) }} />}
      {form === 'give' && <GiveForm onDone={(items) => { setForm(null); setGiven(items.length); if (items.length === 1) setSheet(sheetOf(items[0]!)) }} />}
      {form == null && (
        <div className="actions">
          <button type="button" className="btn primary" onClick={() => setForm('sell')}>＋ Продать сертификат</button>
          {me.admin && <button type="button" className="btn" onClick={() => setForm('give')}>🎁 Подарить от клиники</button>}
        </div>
      )}
      {list.isPending ? <Loading />
        : list.error ? <p className="error">{list.error.message}</p>
        : !items.length ? <EmptyState compact title="Сертификатов ещё нет" />
        : (
          <table className="table" aria-label="Сертификаты">
            <thead>
              <tr><th>Код</th><th className="r">Сумма</th><th>Выдан</th><th>До</th><th>Состояние</th><th aria-label="Действия" /></tr>
            </thead>
            <tbody>
              {items.map((c) => {
                const key = `${c.free ? 'free' : 'sold'}-${c.id}`
                return (
                <Fragment key={key}>
                <tr>
                  <td className="nowrap num gift-code-cell">{c.code ? codeText(c.code) : ''}{c.free ? <span className="hint small"> · от клиники{c.note ? `, ${c.note}` : ''}</span> : c.from ? <span className="hint small"> · от {c.from}</span> : null}</td>
                  <td className="nowrap strong num r">{somText(c.amountSom)}</td>
                  <td className="nowrap">{c.createdAt ? shortDate(c.createdAt) : ''}{c.soldBy ? <span className="hint small"> · {c.soldBy}</span> : null}</td>
                  <td className="nowrap">{c.expiresOn ? dateText(c.expiresOn) : ''}</td>
                  <td className={TONE[c.status ?? ''] ?? ''}>{statusText(c)}</td>
                  <td className="nowrap">
                    {c.status === 'ACTIVE' && <button type="button" className="link" aria-label={`Печать: сертификат ${c.code ? codeText(c.code) : ''}`}
                      onClick={() => setSheet(sheetOf(c))}>🖨</button>}
                    {me.admin && (c.status === 'ACTIVE' || c.status === 'EXPIRED') && cancelling !== key && (
                      <> <button type="button" className="link danger-link" onClick={() => setCancelling(key)}>Отменить</button></>
                    )}
                  </td>
                </tr>
                {/* Форма отмены — своей строкой на всю ширину: в ячейке «Действия» (nowrap) она раздвигала таблицу за край экрана */}
                {cancelling === key && (
                  <tr className="gift-cancel-row"><td colSpan={6}><CancelForm certificate={c} onDone={() => setCancelling(null)} /></td></tr>
                )}
                </Fragment>
                )
              })}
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

/** «Подарить от клиники» (руководитель): сумма, за что, срок и сколько штук; денег не берём, в кассу не идёт. */
function GiveForm({ onDone }: { onDone: (given: Certificate[]) => void }) {
  const client = useQueryClient()
  const today = todayIn()
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [until, setUntil] = useState(inYear(today))
  const [count, setCount] = useState('1')
  const give = useMutation<Schemas['ClinicGiftsGiven'], ApiError>({
    mutationFn: () => unwrap(api.POST('/api/clinic-gifts', {
      body: { amountSom: Number(amount), note: note.trim() || undefined, expiresOn: until || undefined, count: Number(count) || 1 },
    })),
    onSuccess: (data) => {
      void client.invalidateQueries({ queryKey: ['gift-certificates'] })
      onDone(data.items ?? [])
    },
  })
  const wrong = give.error?.fieldErrors
  return (
    <form className="form sub-form" aria-label="Подарить сертификат" onSubmit={(e) => { e.preventDefault(); give.mutate() }}>
      <label className="field"><span>Сумма подарка, сом</span>
        <input inputMode="numeric" autoFocus value={amount} placeholder="3 000" onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} /></label>
      <label className="field"><span>За что или на что (можно не писать)</span>
        <input value={note} maxLength={60} autoComplete="off" placeholder="на чистку зубов" onChange={(e) => setNote(e.target.value)} /></label>
      <div className="gift-row">
        <label className="field"><span>Действует до</span>
          <DateInput value={until} min={addDays(today, 1)} onChange={(e) => setUntil(e.target.value)} /></label>
        <label className="field"><span>Сколько штук</span>
          <input inputMode="numeric" value={count} maxLength={2} onChange={(e) => setCount(e.target.value.replace(/\D/g, ''))} /></label>
      </div>
      <p className="hint small">Это подарок, а не деньги: сумма вычтется из счёта за приём, остаток подождёт следующего. У каждого сертификата свой код.</p>
      {give.error && <p className="error" role="alert">{wrong?.amountSom ?? wrong?.note ?? wrong?.expiresOn ?? wrong?.count ?? give.error.message}</p>}
      <div className="actions">
        <button type="submit" className="btn primary" disabled={give.isPending || !Number(amount)}>Подарить{amount ? ` ${somText(Number(amount))}` : ''}{Number(count) > 1 ? ` × ${count}` : ''}</button>
        <button type="button" className="btn ghost" onClick={() => onDone([])}>Отмена</button>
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
    mutationFn: () => (certificate.free
      ? unwrap(api.POST('/api/clinic-gifts/{id}/cancel', { params: { path: { id: certificate.id } }, body: { reason: reason.trim() } }))
      : unwrap(api.POST('/api/gift-certificates/{id}/cancel', { params: { path: { id: certificate.id } }, body: { method, reason: reason.trim() } }))),
    onSuccess: () => {
      for (const k of ['gift-certificates', 'cash-day']) void client.invalidateQueries({ queryKey: [k] })
      onDone()
    },
  })
  return (
    <form className="form sub-form" aria-label="Отменить сертификат" onSubmit={(e) => { e.preventDefault(); cancel.mutate() }}>
      {certificate.free
        ? <p className="hint small">Сертификат от клиники: денег за него не брали, возвращать нечего. По коду больше ничего не вычтут; что уже вычли из счетов — останется.</p>
        : (
          <>
            <p className="hint small">Вернули {somText(certificate.amountSom)} покупателю — возврат наличными уменьшит «Кассу дня».</p>
            <div className="segments" role="group" aria-label="Как вернули">
              {METHODS.map(([m, t]) => <button key={m} type="button" aria-pressed={method === m} onClick={() => setMethod(m)}>{t}</button>)}
            </div>
          </>
        )}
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
