import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { changeOf } from '../lib/compare'
import { sourceLabel } from '../lib/sources'
import { somText, todayIn } from '../lib/time'
import { MonthPicker } from '../layout/MonthPicker'
import { HeadTools } from '../layout/PageHead'
import { Loading } from '../layout/Loading'
import { EmptyState } from '../layout/EmptyState'
import { PrintSheet } from '../print/PrintSheet'
import { HBars } from './HBars'
import './monthReport.css'

type View = Schemas['MonthReportView']
type Numbers = Schemas['MonthReportNumbers']

const MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь']
const PREPOSITIONAL = ['январе', 'феврале', 'марте', 'апреле', 'мае', 'июне', 'июле', 'августе', 'сентябре', 'октябре', 'ноябре', 'декабре']
const index = (m: string) => Number(m.slice(5, 7)) - 1

/** '2026-11' → «ноябрь 2026». */
const monthText = (m: string) => `${MONTHS[index(m)] ?? ''} ${m.slice(0, 4)}`
/** «за ноябрь 2026» — в заголовке; «к октябрю» — в сравнении. */
const shortMonth = (m: string) => MONTHS[index(m)] ?? ''

/** 'YYYY-MM' прошлого месяца. */
function previousMonth(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
}

/**
 * «Касса → Отчёт за месяц» — руководителю (и платформе): выбранный закончившийся месяц рядом с прошлым. Сверху — плитки
 * главных чисел с ▲/▼, ниже выводы и разделы. Всё считает сервер (те же запросы, что «Аналитика» и «Чистыми за месяц»);
 * разделы без данных не показываем. «Печать / PDF» — лист A4 (PrintSheet), «Отправить себе» — сводка в бот.
 * Клиника «врачи работают независимо» (current.independent, 2026-12-06): плитки и «Деньги» — доход и прибыль клиники, выручка
 * — в разделе врачей «у врачей» рядом с арендой (должен / получено).
 */
export function MonthReportTab({ initialMonth }: { initialMonth?: string }) {
  const last = previousMonth(todayIn().slice(0, 7))
  const [month, setMonth] = useState(initialMonth && initialMonth <= last ? initialMonth : last)
  const [printing, setPrinting] = useState(false)
  const queryClient = useQueryClient()
  const report = useQuery({
    queryKey: ['month-report', month],
    queryFn: () => unwrap(api.GET('/api/finance/month-report', { params: { query: { month } } })),
  })
  const send = useMutation({
    mutationFn: () => unwrap(api.POST('/api/finance/month-report/send', { body: { month } })),
  })
  const settings = useMutation({
    mutationFn: (autoSend: boolean) => unwrap(api.PUT('/api/finance/month-report/settings', { body: { autoSend } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['month-report'] }),
  })
  const closed = useQuery({
    queryKey: ['month-close', month],
    queryFn: () => unwrap(api.GET('/api/finance/month-close', { params: { query: { month } } })),
    retry: false,
  })
  const toggleClose = useMutation({
    mutationFn: (close: boolean) => close
      ? unwrap(api.POST('/api/finance/month-close', { body: { month } }))
      : unwrap(api.DELETE('/api/finance/month-close', { params: { query: { month } } })),
    onSuccess: (fresh) => queryClient.setQueryData(['month-close', month], fresh),
  })
  const view = report.data
  return (
    <>
      <HeadTools>
        <MonthPicker label="Месяц отчёта" value={month} max={last} onChange={(m) => { setMonth(m); send.reset() }} />
        <button type="button" className="btn" disabled={!view || view.empty} onClick={() => setPrinting(true)}>🖨 Печать / PDF</button>
        <button type="button" className="btn" disabled={!view || view.empty || send.isPending} onClick={() => send.mutate()}>
          Отправить себе в Telegram</button>
      </HeadTools>
      {closed.data && (
        <section className="card-block month-close" aria-label="Закрытие месяца">
          {closed.data.closed
            ? <p><b>🔒 Месяц закрыт</b>{closed.data.closedBy ? ` · ${closed.data.closedBy}` : ''}. Расходы за него не добавить, не исправить и не удалить.</p>
            : <p className="hint small">Сверили месяц? Закройте его — расходы за этот месяц задним числом уже не поменять. Открыть можно в любой момент.</p>}
          <button type="button" className="btn" disabled={toggleClose.isPending} onClick={() => toggleClose.mutate(!closed.data!.closed)}>
            {closed.data.closed ? 'Открыть месяц снова' : '🔒 Закрыть месяц'}</button>
          {toggleClose.error && <p className="error" role="alert">{toggleClose.error.message}</p>}
        </section>
      )}
      {send.isSuccess && <p className="tone-ok" role="status">Сводка за {monthText(month)} отправлена вам в Telegram</p>}
      {send.error && <p className="error" role="alert">{send.error.message}</p>}
      {report.isPending ? <Loading />
        : report.error ? <p className="error">{report.error.message}</p>
          : view && (view.empty
            ? <EmptyState fill title={`За ${monthText(month)} приёмов и оплат нет`}>Выберите другой месяц стрелками вверху.</EmptyState>
            : <div className="month-report"><ReportBody view={view} /></div>)}
      {view && (
        <section className="card-block month-auto">
          <label className="check">
            <input type="checkbox" checked={view.autoSend} disabled={settings.isPending}
              onChange={(e) => settings.mutate(e.target.checked)} />
            Присылать сводку 1-го числа
          </label>
          <p className="hint small">В 10:00 бот пришлёт руководителям итоги прошлого месяца с кнопкой «📊 Открыть отчёт» — только цифры, без
            пациентов. Настройка общая для клиники.</p>
          {settings.error && <p className="error" role="alert">{settings.error.message}</p>}
        </section>
      )}
      {printing && view && (
        <PrintSheet title={`Отчёт за ${monthText(view.month)}`} onClose={() => setPrinting(false)}>
          {() => (
            <div className="month-report paper">
              <h1 className="doc-title">Отчёт за {monthText(view.month)}</h1>
              <ReportBody view={view} />
            </div>
          )}
        </PrintSheet>
      )}
    </>
  )
}

/** Изменение к прошлому месяцу: «▲ 15% к октябрю»; invert — рост плохо (неявки). */
function Change({ now, was, previous, invert = false, points = false }: {
  now: number; was: number | null | undefined; previous?: string; invert?: boolean; points?: boolean
}) {
  if (was == null || previous == null) return null
  const c = points ? pointsOf(now, was) : changeOf(now, was)
  const tone = c.tone === 'hint' ? 'hint' : (c.tone === 'ok') !== invert ? 'ok' : 'bad'
  return <span className={`month-change tone-${tone}`}>{c.text}<span className="hint"> к {datMonth(previous)}</span></span>
}

const DATIVE = ['январю', 'февралю', 'марту', 'апрелю', 'маю', 'июню', 'июлю', 'августу', 'сентябрю', 'октябрю', 'ноябрю', 'декабрю']
const datMonth = (m: string) => DATIVE[index(m)] ?? ''

type Tile = { label: string; value: string; now: number; was?: number | null; invert?: boolean; note?: string; hero?: boolean; points?: boolean }

function tilesOf(cur: Numbers, prev: Numbers | undefined): Tile[] {
  const tiles: Tile[] = []
  if (cur.independent) {
    // «Врачи работают независимо»: главное — деньги клиники; выручка — у врачей, в разделе врачей
    const income = cur.incomeSom ?? 0
    tiles.push({ label: 'Доход клиники', value: somText(income), now: income, was: prev?.incomeSom ?? null, hero: true,
      note: `получено ${somText(cur.rentReceivedSom)}` })
    if (cur.profitSom != null) {
      tiles.push({ label: cur.profitSom < 0 ? 'Убыток клиники' : 'Прибыль клиники', value: somText(cur.profitSom), now: cur.profitSom, was: prev?.profitSom ?? null })
    }
  }
  else {
    tiles.push({ label: 'Выручка', value: somText(cur.revenueSom), now: cur.revenueSom, was: prev?.revenueSom, hero: true })
  }
  if (!cur.independent && cur.profitSom != null) {
    tiles.push({ label: cur.profitSom < 0 ? 'Убыток' : 'Прибыль', value: somText(cur.profitSom), now: cur.profitSom, was: prev?.profitSom ?? null })
  }
  if (cur.booked > 0) tiles.push({ label: 'Приёмов', value: String(cur.booked), now: cur.booked, was: prev?.booked, note: `состоялось ${cur.done}` })
  if (cur.noShowPercent != null) {
    tiles.push({ label: 'Неявки', value: `${cur.noShowPercent}%`, now: cur.noShowPercent, was: prev?.noShowPercent ?? null, invert: true,
      note: prev?.noShowPercent != null ? `было ${prev.noShowPercent}%` : `${cur.noShow} из ${cur.done + cur.noShow}` })
  }
  if (cur.newPatients + cur.returningPatients > 0) {
    tiles.push({ label: 'Новых пациентов', value: String(cur.newPatients), now: cur.newPatients, was: prev?.newPatients, note: `повторных ${cur.returningPatients}` })
  }
  if (cur.avgCheckSom != null && !cur.independent) tiles.push({ label: 'Средний чек', value: somText(cur.avgCheckSom), now: cur.avgCheckSom, was: prev?.avgCheckSom ?? null })
  if (cur.doctorsLoadPercent != null && cur.booked > 0) {
    tiles.push({ label: 'Загрузка врачей', value: `${cur.doctorsLoadPercent}%`, now: cur.doctorsLoadPercent, was: prev?.doctorsLoadPercent ?? null, points: true })
  }
  return tiles
}

/** Строка таблицы «этот месяц / прошлый / изменение». */
type Row = { label: string; now: number; was?: number | null; format: (v: number) => string; invert?: boolean; points?: boolean }

/** Проценты (неявки) сравниваем в процентных пунктах: «▲ 25 п.п.», а не «раньше было 0». */
function pointsOf(now: number, was: number): { text: string; tone: 'ok' | 'bad' | 'hint' } {
  const d = now - was
  return d === 0 ? { text: 'как было', tone: 'hint' } : { text: `${d > 0 ? '▲' : '▼'} ${Math.abs(d)} п.п.`, tone: d > 0 ? 'ok' : 'bad' }
}

function CompareTable({ label, rows, view }: { label: string; rows: Row[]; view: View }) {
  const prev = view.previous?.month
  return (
    <table className="month-table" aria-label={label}>
      <thead>
        <tr><th scope="col"><span className="sr-only">Показатель</span></th><th scope="col" className="r">{shortMonth(view.month)}</th>
          {prev && <><th scope="col" className="r">{shortMonth(prev)}</th><th scope="col" className="r">±</th></>}</tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const c = r.was == null ? null : r.points ? pointsOf(r.now, r.was) : changeOf(r.now, r.was)
          const tone = !c || c.tone === 'hint' ? 'hint' : (c.tone === 'ok') !== Boolean(r.invert) ? 'ok' : 'bad'
          return (
            <tr key={r.label}>
              <th scope="row">{r.label}</th>
              <td className="r num">{r.format(r.now)}</td>
              {prev && <><td className="r num hint">{r.was == null ? '—' : r.format(r.was)}</td>
                <td className={`r num tone-${tone}`}>{c ? c.text : ''}</td></>}
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

const count = (v: number) => String(v)
const pct = (v: number) => `${v}%`
const people = (v: number) => `${v} чел.`

/** Тело отчёта — одно и то же на экране и на листе печати. */
function ReportBody({ view }: { view: View }) {
  const cur = view.current
  const prev = view.previous ?? undefined
  const prevMonth = prev?.month
  const independent = cur.independent
  const money: Row[] = []
  if (independent) {
    // Деньги клиники: доход от врачей, сколько получено, её расходы и склад, прибыль — сервер (NetMonth.Clinic)
    money.push({ label: 'Доход клиники', now: cur.incomeSom ?? 0, was: prev?.incomeSom ?? null, format: somText })
    money.push({ label: 'Получено от врачей', now: cur.rentReceivedSom, was: prev?.rentReceivedSom, format: somText })
    if ((cur.incomeNotReceivedSom ?? 0) > 0 || (prev?.incomeNotReceivedSom ?? 0) > 0) {
      money.push({ label: 'Ещё не получено', now: cur.incomeNotReceivedSom ?? 0, was: prev?.incomeNotReceivedSom ?? null, format: somText, invert: true })
    }
    money.push({ label: 'Расходы и склад клиники', now: cur.costsSom ?? 0, was: prev?.costsSom ?? null, format: somText, invert: true })
    money.push({ label: 'Прибыль клиники', now: cur.profitSom ?? 0, was: prev?.profitSom ?? null, format: somText })
  }
  else {
    money.push({ label: 'Выручка', now: cur.revenueSom, was: prev?.revenueSom, format: somText })
    if (cur.costsSom != null && cur.profitSom != null) {
      money.push({ label: 'Расходы и материалы', now: cur.costsSom, was: prev?.costsSom ?? null, format: somText, invert: true })
      if (cur.rentReceivedSom > 0) money.push({ label: 'Аренда кресел от врачей', now: cur.rentReceivedSom, was: prev?.rentReceivedSom, format: somText })
      money.push({ label: 'Прибыль', now: cur.profitSom, was: prev?.profitSom ?? null, format: somText })
    }
    if (cur.debtSom > 0 || (prev?.debtSom ?? 0) > 0) {
      money.push({ label: 'Не доплачено за приёмы месяца', now: cur.debtSom, was: prev?.debtSom, format: somText, invert: true })
    }
    if (cur.avgCheckSom != null) money.push({ label: 'Средний чек', now: cur.avgCheckSom, was: prev?.avgCheckSom ?? null, format: somText })
  }
  // Товары (V380, «＋ Товар» в оплате) — своей строкой: не выручка приёмов и не процент врача
  if ((cur.goodsSom ?? 0) > 0 || (prev?.goodsSom ?? 0) > 0) {
    money.push({ label: 'Товары (продажи пациентам)', now: cur.goodsSom ?? 0, was: prev?.goodsSom ?? null, format: somText })
  }
  const visits: Row[] = [
    { label: 'Записано', now: cur.booked, was: prev?.booked, format: count },
    { label: 'Состоялось', now: cur.done, was: prev?.done, format: count },
    { label: 'Не пришли', now: cur.noShow, was: prev?.noShow, format: count, invert: true },
    { label: 'Отменили', now: cur.cancelled, was: prev?.cancelled, format: count, invert: true },
    { label: 'Новые пациенты', now: cur.newPatients, was: prev?.newPatients, format: count },
    { label: 'Повторные пациенты', now: cur.returningPatients, was: prev?.returningPatients, format: count },
  ]
  if (cur.noShowPercent != null) visits.splice(3, 0, { label: 'Доля неявок', now: cur.noShowPercent, was: prev?.noShowPercent ?? null, format: pct, invert: true, points: true })
  const doctors = view.doctors.filter((d) => d.revenueSom > 0 || d.previousRevenueSom > 0 || (d.dueSom ?? 0) !== 0)
  const loads = [...view.doctors.filter((d) => d.loadPercent != null).map((d) => ({ name: d.name, value: d.loadPercent! })),
    ...view.chairs.filter((c) => c.loadPercent != null).map((c) => ({ name: `Кресло «${c.name}»`, value: c.loadPercent! }))]
  return (
    <>
      <ul className="month-tiles" aria-label="Главные числа">
        {tilesOf(cur, prev).map((t) => (
          <li key={t.label} className={t.hero ? 'month-tile hero' : 'month-tile'}>
            <span className="hint">{t.label}</span>
            <b className="num">{t.value}</b>
            {t.invert ? (t.note && <span className={`month-change ${t.was != null && t.now > t.was ? 'tone-bad' : 'hint'}`}>{t.note}</span>)
              : <>{t.was != null ? <Change now={t.now} was={t.was} previous={prevMonth} points={t.points} /> : null}
                {t.note && <span className="hint small">{t.note}</span>}</>}
          </li>
        ))}
      </ul>
      {view.goal && <GoalLine goal={view.goal} cur={view.current} />}
      {view.conclusions.length > 0 && (
        <section className="card-block month-conclusions" aria-label="Выводы">
          <h2>Выводы</h2>
          <ul>{view.conclusions.map((c) => <li key={c}>{c}</li>)}</ul>
          {!prevMonth && <p className="hint small">В прошлом месяце приёмов не было — сравнения ▲/▼ нет.</p>}
        </section>
      )}
      {view.tish && <TishLine tish={view.tish} />}
      <section className="card-block" aria-label="Деньги">
        <h2>Деньги</h2>
        <CompareTable label="Деньги" rows={money} view={view} />
        {!independent && cur.costsSom == null && <p className="hint small">Расходов за месяц не записано — прибыль не считаем. Расходы — «Касса → Расходы».</p>}
        {independent && (
          <p className="hint small" aria-label="Как считаем прибыль клиники">
            Врачи работают независимо: оплаты пациентов — деньги врачей. Доход клиники — аренда и доли, которые врачи должны ей за месяц по
            условиям «Зарплаты» (получили — отметьте «Касса → Зарплата → Получено от врача»). Прибыль клиники = доход − расходы клиники
            (без врача) − материалы и потери склада клиники. Расходы врачей и их доли общих расходов — их. Выручка врачей — ниже, «у врачей».
          </p>
        )}
        {!independent && cur.costsSom != null && (
          <p className="hint small" aria-label="Как считаем прибыль">
            Выручка — оплачено за приёмы месяца (по дню приёма). Прибыль = выручка + аренда от врачей − материалы − расходы месяца.
            Зарплата — расход в месяце выплаты: выплатили зарплату за этот месяц в следующем — она уменьшит прибыль следующего.
          </p>
        )}
      </section>
      <section className="card-block" aria-label="Приёмы и пациенты">
        <h2>Приёмы и пациенты</h2>
        <CompareTable label="Приёмы и пациенты" rows={visits} view={view} />
        <p className="hint small">Неявки — среди приёмов, отмеченных «пришёл» или «не пришёл». Новые — впервые пришли в клинику в этом месяце.</p>
      </section>
      {loads.length > 0 && (
        <section className="card-block" aria-label="Загрузка врачей и кресел">
          <h2>Загрузка: {cur.doctorsLoadPercent != null ? `врачи ${cur.doctorsLoadPercent}%` : ''}{cur.chairsLoadPercent != null ? ` · кресла ${cur.chairsLoadPercent}%` : ''}</h2>
          <HBars rows={loads} label="Загрузка врачей и кресел, % рабочего времени" format={pct} share={false} scale={100} />
          <p className="hint small">Сколько рабочего времени занято записями (неявки тоже занимали время).</p>
        </section>
      )}
      {doctors.length > 0 && (
        <section className="card-block" aria-label="Выручка по врачам">
          <h2>{independent ? 'Врачи: выручка (у врачей) и аренда клинике' : 'Выручка по врачам'}</h2>
          <div className="table-scroll">
          <table className={independent ? 'month-table month-doctors' : 'month-table'} aria-label="Выручка по врачам">
            <thead><tr><th scope="col">Врач</th><th scope="col" className="r">{shortMonth(view.month)}</th>
              {prevMonth && <><th scope="col" className="r m-prev">{shortMonth(prevMonth)}</th><th scope="col" className="r m-prev">±</th></>}
              {independent && <><th scope="col" className="r">должен</th><th scope="col" className="r">получено</th></>}</tr></thead>
            <tbody>
              {doctors.map((d) => {
                const c = prevMonth ? changeOf(d.revenueSom, d.previousRevenueSom) : null
                const unpaid = (d.dueSom ?? 0) > (d.receivedSom ?? 0)
                return (
                  <tr key={d.doctorId}>
                    <th scope="row">{d.name}</th>
                    <td className="r num">{somText(d.revenueSom)}</td>
                    {prevMonth && <><td className="r num hint m-prev">{somText(d.previousRevenueSom)}</td>
                      <td className={`r num m-prev tone-${c?.tone ?? 'hint'}`}>{c?.text}</td></>}
                    {independent && <><td className="r num">{somText(d.dueSom ?? 0)}</td>
                      <td className={`r num ${unpaid ? 'tone-wait' : 'tone-ok'}`}>{somText(d.receivedSom ?? 0)}</td></>}
                  </tr>
                )
              })}
              {independent && (
                <tr className="month-total">
                  <th scope="row">Итого у врачей</th>
                  <td className="r num">{somText(cur.revenueSom)}</td>
                  {prevMonth && <><td className="r num hint m-prev">{prev?.revenueSom != null ? somText(prev.revenueSom) : '—'}</td>
                    <td className={`r num m-prev tone-${prev ? changeOf(cur.revenueSom, prev.revenueSom).tone : 'hint'}`}>{prev ? changeOf(cur.revenueSom, prev.revenueSom).text : ''}</td></>}
                  <td className="r num">{somText(cur.incomeSom ?? 0)}</td>
                  <td className="r num">{somText(cur.rentReceivedSom)}</td>
                </tr>
              )}
            </tbody>
          </table>
          </div>
          {independent && (
            <p className="hint small">Выручка — деньги врачей: пациенты платят им, в доход клиники не входит
              {cur.avgCheckSom != null ? `; средний чек ${somText(cur.avgCheckSom)}` : ''}{cur.debtSom > 0 ? `; пациенты не доплатили врачам ${somText(cur.debtSom)}` : ''}.</p>
          )}
        </section>
      )}
      {view.topServices.length > 0 && (
        <section className="card-block" aria-label="Топ-5 услуг">
          <h2>Топ-5 услуг по выручке</h2>
          <HBars rows={view.topServices.map((s) => ({ name: s.name, value: s.revenueSom, note: `приёмов ${s.visits}` }))} label="Топ-5 услуг по выручке" />
        </section>
      )}
      {view.sources.length > 0 && (
        <section className="card-block" aria-label="Откуда пришли новые пациенты">
          <h2>Откуда пришли новые пациенты</h2>
          <HBars rows={view.sources.map((s) => ({ name: sourceLabel(s), value: s.patients }))} label="Новые пациенты по источникам" format={people} />
          {view.sources.some((s) => !s.title) && <p className="hint small">«Не указано» — в карточке пациента не выбрано «Откуда узнал о клинике».</p>}
        </section>
      )}
      <p className="hint small month-foot">Месяц — по Бишкеку. Выручка — оплачено за состоявшиеся приёмы в {PREPOSITIONAL[index(view.month)]}; прибыль{independent ? ' клиники' : ''} — как
        в «Касса → Расходы». Поправили оплаты или расходы задним числом — отчёт пересчитается.</p>
    </>
  )
}

/**
 * «🎯 Цели месяца» (V394 бэкенда): что ставил руководитель в «Аналитике» и что вышло — та же строка, что в сводке 1-го числа.
 */
function GoalLine({ goal, cur }: { goal: Schemas['MonthGoalsGoal']; cur: Numbers }) {
  const parts: { text: string; done: boolean }[] = []
  if (goal.revenueSom != null) {
    parts.push({ text: `выручка ${Math.round((cur.revenueSom / goal.revenueSom) * 100)}% — ${somText(cur.revenueSom)} из ${somText(goal.revenueSom)}`,
      done: cur.revenueSom >= goal.revenueSom })
  }
  if (goal.newPatients != null) {
    parts.push({ text: `новых пациентов ${cur.newPatients} из ${goal.newPatients}`, done: cur.newPatients >= goal.newPatients })
  }
  const all = parts.every((p) => p.done)
  return (
    <section className="card-block month-goals" aria-label="Цели месяца">
      <h2>{all ? '🎯 Цели выполнены ✅' : '🎯 Цели месяца'}</h2>
      <ul>{parts.map((p) => <li key={p.text} className={p.done ? 'tone-ok' : 'tone-bad'}>{p.text}{p.done ? ' ✅' : ''}</li>)}</ul>
    </section>
  )
}

/**
 * «✨ Tish принёс» (2026-12-05, бэкенд TishEffects): та же строка, что в сводке 1-го числа, — итог месяца без двойного счёта и
 * из чего он; подробно и за другие периоды — «Касса → Аналитика → Tish принёс». Ничего не принёс — блока нет.
 */
function TishLine({ tish }: { tish: Schemas['TishEffectsEffect'] }) {
  const parts = [
    tish.newPatients.revenueSom > 0 ? `новые через Tish — ${tish.newPatients.patients} (${somText(tish.newPatients.revenueSom)})` : null,
    tish.returned.revenueSom > 0 ? `вернули «Позвать снова» — ${tish.returned.patients} (${somText(tish.returned.revenueSom)})` : null,
    tish.debts.collectedSom > 0 ? `долги после напоминания — ${somText(tish.debts.collectedSom)}` : null,
  ].filter(Boolean)
  return (
    <section className="card-block month-tish" aria-label="Tish принёс">
      <h2>Tish принёс: ~{somText(tish.totalSom)}</h2>
      {parts.length > 0 && <p>{parts.join(' · ')}</p>}
      <p className="hint small">Каждый пациент — в одной категории. Как считаем — <a href="#/cash/analytics">Касса → Аналитика → Tish принёс</a>.</p>
    </section>
  )
}
