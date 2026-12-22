import { useCallback, useEffect, useRef, useState } from 'react'

import type { Schemas } from '../api/client'
import { SortTh } from '../layout/SortTh'
import { addDays, shortDate, somText, todayIn, ZONE } from '../lib/time'
import { useSort } from '../lib/useSort'
import { DateInput } from '../layout/DateInput'
import { Select } from '../layout/Select'
import { DoctorFilter } from '../layout/DoctorFilter'
import { colorOf } from '../lib/avatars'
import { plural } from '../lib/plural'
import { EmptyState } from '../layout/EmptyState'
import { rowOpen } from '../lib/rowClick'

import './paymentsTable.css'

type Row = Schemas['AppointmentServiceReportRow']
type Key = 'when' | 'patient' | 'doctor' | 'service' | 'status' | 'paid' | 'debt'

/** День приёма по Бишкеку: 'YYYY-MM-DD'. */
const DAY = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE })
const dayOfInstant = (instant: string) => DAY.format(new Date(instant))

// У оплаты 0 сом сервер вместо способа пишет, почему ноль: бесплатно или оплачено заранее
const METHOD_TEXT: Record<string, string> = { CASH: 'Наличные', TRANSFER: 'Перевод', CARD: 'Карта', ADVANCE: 'С аванса', FREE: 'Бесплатно', PREPAID: 'Оплачено заранее', MIXED: 'Несколько способов' }
const STATUS_TEXT: Record<string, [string, string]> = {
  DONE: ['Состоялся', 's-done'], NO_SHOW: ['Неявка', 's-bad'], CANCELLED: ['Отменён', 's-quiet'],
  SCHEDULED: ['Записан', 's-ok'], REQUESTED: ['Заявка', 's-request'],
}

/**
 * Приёмы с оплатами таблицей: по умолчанию новые сверху; сортировка по любой колонке, поиск по
 * пациенту и услуге, фильтры «способ оплаты», «врач», «только с долгом». Нажать строку — карточка приёма.
 */
export function PaymentsTable({ rows, label, onOpen, active, withStatus = false, days, doctors: clinicDoctors = [] }: {
  rows: Row[]
  /** Врачи клиники: в выборе врача — их фото и цвет, как в «Расписании» (в строках отчёта только имя врача) */
  doctors?: Schemas['DoctorView'][]
  label: string
  onOpen?: (id: number) => void
  active?: number | null
  withStatus?: boolean
  /** Отчёт за месяц: можно сузить до дней внутри него («с … по …», «сегодня», «вчера», «7 дней») */
  days?: { from: string; to: string }
}) {
  const [dayFrom, setDayFrom] = useState(days?.from ?? '')
  const [dayTo, setDayTo] = useState(days?.to ?? '')
  const [bounds, setBounds] = useState(days)
  if (days && (days.from !== bounds?.from || days.to !== bounds?.to)) {
    // Другой месяц — фильтр дней снова на весь месяц
    setBounds(days)
    setDayFrom(days.from)
    setDayTo(days.to)
  }
  const [query, setQuery] = useState('')
  const [method, setMethod] = useState('')
  const [doctor, setDoctor] = useState('')
  const [debtOnly, setDebtOnly] = useState(false)
  const [status, setStatus] = useState('')
  const statuses = [...new Set(rows.map((r) => r.status).filter((x): x is string => Boolean(x)))]
  const doctors = [...new Set(rows.map((r) => r.doctor).filter((d): d is string => Boolean(d)))].sort((a, b) => a.localeCompare(b, 'ru'))
  // Цвет врача — по активным врачам клиники, как у колонок «Расписания»
  const colorDoctors = clinicDoctors.filter((d) => d.active !== false)
  const methods = [...new Set(rows.map((r) => r.method).filter((m): m is string => Boolean(m)))]
  const text = query.trim().toLowerCase()
  const filtered = rows.filter((r) => (!text || `${r.patient ?? ''} ${r.service ?? ''}`.toLowerCase().includes(text))
    && (!method || r.method === method) && (!doctor || r.doctor === doctor) && (!debtOnly || (r.debtSom ?? 0) > 0)
    && (!status || r.status === status)
    && (!days || !r.startAt || (dayOfInstant(r.startAt) >= dayFrom && dayOfInstant(r.startAt) <= dayTo)))
  const value = useCallback((r: Row, key: Key) => ({
    when: r.startAt, patient: r.patient, doctor: r.doctor, service: r.service, status: r.status, paid: r.paidSom, debt: r.debtSom,
  })[key], [])
  const { sorted, sort, toggle } = useSort<Row, Key>(filtered, value, { key: 'when', desc: true })
  const paid = filtered.reduce((s, r) => s + (r.paidSom ?? 0), 0)
  const debt = filtered.reduce((s, r) => s + (r.debtSom ?? 0), 0)
  const done = filtered.filter((r) => r.status === 'DONE').length
  const noShow = filtered.filter((r) => r.status === 'NO_SHOW').length
  const discounted = filtered.filter((r) => r.discountSom)
  const byMethod = Object.entries(filtered.reduce<Record<string, number>>((acc, r) => (r.method && r.paidSom ? { ...acc, [r.method]: (acc[r.method] ?? 0) + r.paidSom } : acc), {}))
  const [scrollRef, wide] = useWide(sorted.length > 0)
  const debtChip = (
    <label className={`check pt-debt${debtOnly ? ' pt-on' : ''}`}><input type="checkbox" checked={debtOnly} onChange={(e) => setDebtOnly(e.target.checked)} /> Только с долгом</label>
  )

  const filtersOn = [text, method, doctor, status, debtOnly].filter(Boolean).length
  const reset = () => { setQuery(''); setMethod(''); setDoctor(''); setStatus(''); setDebtOnly(false) }
  return (
    <div className="payments">
      <div className="filters" role="group" aria-label={`Фильтры: ${label}`}>
        <span className="pt-filters-label">Фильтры</span>
        <input type="search" aria-label="Пациент или услуга" placeholder="Пациент или услуга" value={query} onChange={(e) => setQuery(e.target.value)} />
        {methods.length > 1 && (
          <Select aria-label="Способ оплаты" className={method ? 'pt-on' : undefined} value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="">Любой способ</option>
            {methods.map((m) => <option key={m} value={m}>{METHOD_TEXT[m] ?? m}</option>)}
          </Select>
        )}
        {doctors.length > 1 && (
          <DoctorFilter label="Врач" className="as-select" value={doctor || null} onChange={(d) => setDoctor(d ?? '')}
            options={doctors.map((name) => {
              const d = colorDoctors.find((x) => x.fullName === name)
              const n = rows.filter((r) => r.doctor === name).length
              return { id: name, name, photoUrl: d?.photoUrl, art: d ? { id: d.id, fullName: d.fullName, artGender: d.artGender } : undefined, color: colorOf(colorDoctors, d?.id), sub: `${n} ${plural(n, 'приём', 'приёма', 'приёмов')}` }
            })}
            all={{ sub: `${rows.length} ${plural(rows.length, 'приём', 'приёма', 'приёмов')}` }} />
        )}
        {withStatus && statuses.length > 1 && (
          <Select aria-label="Статус" className={status ? 'pt-on' : undefined} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Любой статус</option>
            {statuses.map((x) => <option key={x} value={x}>{STATUS_TEXT[x]?.[0] ?? x}</option>)}
          </Select>
        )}
        {days && (() => {
          const today = todayIn()
          const quick: [string, string, string][] = [
            ['Весь месяц', days.from, days.to],
            ['Сегодня', today, today],
            ['Вчера', addDays(today, -1), addDays(today, -1)],
            ['7 дней', addDays(today, -6), today],
          ]
          return (
            <div className="day-filter pt-days" role="group" aria-label="Дни">
              <label className="field"><span>С</span>
                <DateInput short aria-label="С дня" value={dayFrom} min={days.from} max={dayTo} onChange={(e) => e.target.value && setDayFrom(e.target.value)} /></label>
              <label className="field"><span>По</span>
                <DateInput short aria-label="По день" value={dayTo} min={dayFrom} max={days.to} onChange={(e) => e.target.value && setDayTo(e.target.value)} /></label>
              <div className="chips-pick">
                {quick.filter(([, f, t]) => t >= days.from && f <= days.to).map(([name, f, t]) => {
                  const from = f < days.from ? days.from : f
                  const to = t > days.to ? days.to : t
                  return <button key={name} type="button" className="chip" aria-pressed={dayFrom === from && dayTo === to}
                    onClick={() => { setDayFrom(from); setDayTo(to) }}>{name}</button>
                })}
              </div>
              {debtChip}
            </div>
          )
        })()}
        {!days && debtChip}
        {filtersOn > 0 && <button type="button" className="link pt-reset" onClick={reset}>Сбросить · {filtersOn}</button>}
      </div>
      <ul className="pt-sums" aria-label="Итоги">
        <li className="sum-main"><span>Оплачено</span> <b className="num">{somText(paid)}</b></li>
        <li className={debt ? 'sum-bad' : undefined}><span>Долги</span> <b className="num">{somText(debt)}</b></li>
        <li><span>Приёмов</span> <b className="num">{filtered.length}</b></li>
        {withStatus && <li><span>Состоялось</span> <b className="num">{done}</b></li>}
        {withStatus && <li className={noShow ? 'sum-bad' : undefined}><span>Неявок</span> <b className="num">{noShow}</b></li>}
        {/* Скидки (шаг 3Б): оплачено — уже со скидкой; сколько и на какую сумму дали */}
        {discounted.length > 0 && <li><span>Со скидкой</span> <b className="num">{discounted.length}</b> <small className="num">{somText(discounted.reduce((s, r) => s + (r.discountSom ?? 0), 0))}</small></li>}
        {byMethod.length > 0 && <li className="sum-methods">{byMethod.map(([m, sum]) => <span key={m}>{METHOD_TEXT[m] ?? m} <b className="num">{somText(sum)}</b></span>)}</li>}
      </ul>
      {sorted.length ? (
        <div className="pt-scroll" ref={scrollRef} data-wide={wide || undefined}>
          <table className="table pt-table" aria-label={label}>
            <thead>
              <tr>
                <SortTh k="when" title="Когда" sort={sort} onSort={toggle} desc />
                <SortTh k="patient" title="Пациент" sort={sort} onSort={toggle} />
                <SortTh k="doctor" title="Врач" sort={sort} onSort={toggle} />
                <SortTh k="service" title="Услуга" sort={sort} onSort={toggle} />
                {withStatus && <SortTh k="status" title="Статус" sort={sort} onSort={toggle} />}
                <SortTh k="paid" title="Оплачено" sort={sort} onSort={toggle} desc right />
                <SortTh k="debt" title="Долг" sort={sort} onSort={toggle} desc right />
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => (
                <tr key={r.id} {...rowOpen(onOpen && (() => onOpen(r.id)), r.id === active && 'active')}>
                  <td className="pt-when nowrap num">{r.startAt ? shortDate(r.startAt, true) : ''}</td>
                  <td className="pt-patient" data-label="Пациент">{onOpen ? <button type="button" className="row-link" onClick={() => onOpen(r.id)}>{r.patient}</button> : r.patient}</td>
                  <td className="pt-doctor" data-label="Врач">{r.doctor}</td>
                  <td className="pt-service hint" data-label="Услуга">{r.service ?? '—'}</td>
                  {withStatus && <td className="pt-status" data-label="Статус"><span className={`chip small ${STATUS_TEXT[r.status ?? '']?.[1] ?? 's-quiet'}`}>{STATUS_TEXT[r.status ?? '']?.[0] ?? r.status}</span></td>}
                  <td className="pt-money r num" data-label="Оплачено">{r.paidSom != null ? somText(r.paidSom) : '—'}
                    {(r.method || r.discountSom) ? (
                      <span className="pt-sub">{r.method && (METHOD_TEXT[r.method] ?? r.method).toLowerCase()}
                        {r.discountSom ? <span className="discount-mark" title={`Скидка ${somText(r.discountSom)}`}>{r.method ? ' · ' : ''}🏷 −{r.discountPercent != null ? `${r.discountPercent} %` : somText(r.discountSom)}</span> : null}</span>
                    ) : null}</td>
                  <td className={`pt-money r num${r.debtSom ? ' tone-bad' : ''}`} data-label={r.debtSom ? 'Долг' : ''}>{r.debtSom ? somText(r.debtSom) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <EmptyState title={rows.length ? 'По фильтрам ничего не нашлось' : 'Приёмов за этот период нет'} />}
    </div>
  )
}

/**
 * Таблица шире карточки (узкое окно, крупный текст) — листать её вбок внутри карточки. Только тогда: у прокрутки
 * вбок шапка таблицы перестаёт «прилипать» к верху при прокрутке страницы, поэтому включаем её, лишь когда нужно.
 */
function useWide(shown: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  const [on, setOn] = useState(false)
  useEffect(() => {
    const box = ref.current
    const table = box?.firstElementChild as HTMLElement | null
    if (!box || !table || typeof ResizeObserver === 'undefined') return
    const check = () => setOn(table.scrollWidth > box.clientWidth + 1)
    const watch = new ResizeObserver(check)
    watch.observe(box)
    watch.observe(table)
    check()
    return () => watch.disconnect()
  }, [shown])
  return [ref, on] as const
}
