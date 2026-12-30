import { DateInput } from '../layout/DateInput'
import { plural } from '../lib/plural'
import { useQueries, useQuery } from '@tanstack/react-query'
import { useRef, useState, type KeyboardEvent } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { changeOf, datesText, periodText, previousRange } from '../lib/compare'
import { sourceLabel } from '../lib/sources'
import { addDays, monthRange, somText, todayIn, weekLabel, weekStart, ZONE } from '../lib/time'
import { MonthPicker } from '../layout/MonthPicker'
import { Donut, type DonutPart } from '../lib/Donut'
import { percents } from '../lib/parts'
import { HBars } from './HBars'
import { Kpi, SparkBars, SparkLine } from './KpiRow'
import { squeeze } from './squeeze'
import { VisitCalendar } from './VisitCalendar'
import { VisitFlow } from './VisitFlow'
import { countFlow } from './visitFlowMath'
import { TishChart } from './TishChart'
import { TishEffect } from './TishEffect'
import { DroppedTile } from './DroppedTile'
import { ExpensivePlansTile } from './ExpensivePlansTile'
import { PotentialTile } from './PotentialTile'
import { PlanFunnelTile } from './PlanFunnelTile'
import { CardCheckTile } from './CardCheckTile'
import { DoctorsConversionTile } from './DoctorsConversionTile'
import { WeekReviewTile } from './WeekReviewTile'
import { MonthForecastTile } from './MonthForecastTile'
import { CashForecastTile } from './CashForecastTile'
import { AdSpendTile } from './AdSpendTile'
import { BotTile } from './BotTile'
import { AiAdminTile } from './AiAdminTile'
import { GroupsTile } from './GroupsTile'
import { ReferralTile } from '../refer/ReferralTile'
import { LoadReports } from './LoadReports'
import { Loading } from '../layout/Loading'
import { EmptyState } from '../layout/EmptyState'
import { HeadTools } from '../layout/PageHead'
import { REASON_TEXT } from '../schedule/cancelReasons'

type Me = Schemas['BookingViewsMe']

const DAY = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE })
const MONTH_SHORT = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', month: 'short' })
const MONTH_LONG = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', month: 'long', year: 'numeric' })
const shortMonth = (m: string) => MONTH_SHORT.format(new Date(`${m}-01T00:00:00Z`)).replace('.', '')
const longMonth = (m: string) => MONTH_LONG.format(new Date(`${m}-01T00:00:00Z`)).replace(' г.', '')

/** 'YYYY-MM' на n месяцев назад. */
function monthBack(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number]
  const total = y * 12 + (m - 1) - n
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
}

/** Короткие суммы для подписей столбиков: 125 000 → «125 т». */
function short(som: number): string {
  if (som >= 1_000_000) return `${(Math.round(som / 100_000) / 10).toString().replace('.', ',')} млн`
  if (som >= 1000) return `${Math.round(som / 1000)} тыс`
  return String(som)
}

/**
 * «Аналитика» — четыре вопроса владельца клиники, по одной диаграмме на вопрос (dataviz: одна ось,
 * один цвет на ряд, подписи текстом, значение — по нажатию; таблицы — в «Отчёте» и под графиком неявок):
 * растём ли (выручка 6 месяцев), ровно ли идут деньги (по дням периода), кто сколько приносит (врачи), что приносит деньги (услуги),
 * откуда приходят новые пациенты (и сколько возвращается), сколько теряем на неявках (недели). Считает сервер — здесь только рисуем.
 */
/**
 * Период «Аналитики» — один на весь экран (с 2026-12-05; раньше было два: «30 дней / Месяц» в шапке и «Эта неделя /
 * Этот месяц / Свои даты» над загрузкой — их путали). Его слушают все карточки, кроме тех, у кого своё окно в
 * заголовке: «Растём или нет? · 6 месяцев» и «Сколько теряем на неявках · 12 недель».
 * По умолчанию — «30 дней»: в начале месяца «Месяц» почти пуст, а 30 дней — нет.
 */
type Kind = 'week' | 'days30' | 'month' | 'custom'
const KINDS: [Kind, string][] = [['week', 'Неделя'], ['days30', '30 дней'], ['month', 'Месяц'], ['custom', 'Свои даты']]

/**
 * from–to — прошедшие дни периода (выручка, приёмы, источники: будущее денег не даёт); end — конец периода целиком:
 * у недели и месяца — с днями впереди, для загрузки и конверсии (там важно и уже записанное).
 */
type Period = { kind: Kind; label: string; from: string; to: string; end: string; months: string[] }
type Range = { from: string; to: string }

/** Месяцы 'YYYY-MM' от from до to — отчёт по приёмам сервер отдаёт помесячно. */
function monthsOf(from: string, to: string): string[] {
  const out: string[] = []
  for (let m = from.slice(0, 7); m <= to.slice(0, 7) && out.length < 14; m = monthBack(m, -1)) out.push(m)
  return out
}

function periodOf(kind: Kind, month: string, custom: Range, today: string): Period {
  const past = (from: string, end: string, label: string): Period => {
    const to = end > today ? (from > today ? from : today) : end
    return { kind, label, from, to, end, months: monthsOf(from, to) }
  }
  if (kind === 'week') {
    const from = weekStart(today)
    return past(from, addDays(from, 6), 'за эту неделю')
  }
  if (kind === 'month') {
    const r = monthRange(month)
    return past(r.from, r.to, `· ${longMonth(month)}`)
  }
  if (kind === 'custom') return past(custom.from, custom.to, `за ${datesText(custom)}`)
  return past(addDays(today, -29), today, 'за 30 дней')
}

/** Какие именно дни считаются — мелко рядом с переключателем. */
function periodNote(p: Period, today: string): string {
  const days = p.kind === 'week' ? periodText('week', p, today)
    : p.kind === 'month' ? periodText('month', p, today)
      : p.kind === 'days30' ? `${datesText(p)} — последние 30 дней по сегодня`
        : datesText(p)
  return p.end > p.to ? `${days} · загрузка и конверсия — по ${datesText({ from: p.end, to: p.end })}, с уже записанным` : days
}

type Section = 'money' | 'patients' | 'load' | 'marketing'
const SECTIONS: [Section, string][] = [['money', 'Деньги'], ['patients', 'Пациенты и лечение'], ['load', 'Загрузка и приёмы'], ['marketing', 'Реклама и источники']]
const SECTION_KEY = 'tish.analytics.section'

function savedSection(): Section {
  try {
    const v = localStorage.getItem(SECTION_KEY)
    return SECTIONS.some(([k]) => k === v) ? (v as Section) : 'money'
  } catch { return 'money' }
}

export function AnalyticsTab({ me, doctorId, seesAll, onOpenPatient }: {
  me: Me
  doctorId: number | null
  seesAll: boolean
  onOpenPatient?: (patientId: number) => void
}) {
  const today = todayIn()
  const [kind, setKind] = useState<Kind>('days30')
  const [month, setMonth] = useState(today.slice(0, 7))
  const [custom, setCustom] = useState<Range>({ from: addDays(today, -29), to: today })
  const scope = doctorId == null ? {} : { doctorId }
  const period = periodOf(kind, month, custom, today)
  // Свои даты — до года, «с» не позже «по» (загрузку дальше сервер не считает)
  const [section, setSection] = useState<Section>(savedSection)
  const pick = (key: Section) => {
    setSection(key)
    try { localStorage.setItem(SECTION_KEY, key) } catch { /* без памяти браузера — просто не запомним */ }
  }
  const valid = kind !== 'custom' || (custom.from <= custom.to && custom.from >= addDays(custom.to, -366))
  return (
    <>
      {/* Один период — в строку шапки «Кассы», как в других подразделах; какие дни считаются — мелко рядом */}
      <HeadTools>
        <div className="analytics-filter" role="group" aria-label="Период аналитики">
          <div className="segments">
            {KINDS.map(([key, title]) => (
              <button key={key} type="button" aria-pressed={kind === key} onClick={() => setKind(key)}>{title}</button>
            ))}
          </div>
          {kind === 'month' && <MonthPicker label="Месяц аналитики" value={month} max={today.slice(0, 7)} onChange={setMonth} />}
          {kind === 'custom' && (
            <span className="load-dates">
              <label>с <DateInput short required aria-label="С какого дня" value={custom.from} max={custom.to}
                onChange={(e) => e.target.value && setCustom({ ...custom, from: e.target.value })} /></label>
              <label>по <DateInput short required aria-label="По какой день" value={custom.to} min={custom.from}
                onChange={(e) => e.target.value && setCustom({ ...custom, to: e.target.value })} /></label>
            </span>
          )}
        </div>
        {valid && <span className="head-note" aria-label="Даты периода">{periodNote(period, today)}</span>}
      </HeadTools>
      {!valid && <p className="error">Период — до года, «с» не позже «по».</p>}
      {/* «Проверка карт» (2026-12-16) — самой первой (2026-12-17, владелец: «трудно найти»): это список дел, а не цифры; приёмы без
          заметки, диагноза или договора — права и «всё дописано» (плитки нет) решает сервер */}
      {valid && <CardCheckTile from={period.from} to={period.to} label={period.label} doctorId={doctorId} onOpenPatient={onOpenPatient} />}
      {/* Разделы вместо одной длинной ленты (2026-12-22, владелец: «чтобы найти, нужно крутить вниз»): список дел сверху виден
          всегда, остальное — вкладками; выбранная вкладка запоминается в браузере */}
      {valid && <Kpis period={period} scope={scope} />}
      <VisitCalendar doctorId={doctorId} />
      <div className="segments tabs analytics-sections" role="tablist" aria-label="Разделы аналитики">
        {SECTIONS.map(([key, title]) => (
          <button key={key} type="button" role="tab" id={`analytics-tab-${key}`} aria-selected={section === key} aria-pressed={section === key}
            aria-controls="analytics-panel" onClick={() => pick(key)}>{title}</button>
        ))}
      </div>
      <div id="analytics-panel" role="tabpanel" aria-labelledby={`analytics-tab-${section}`} className="analytics-panel">
        {section === 'money' && (
          <>
            {seesAll && doctorId == null && <WeekReviewTile />}
            {seesAll && doctorId == null && <MonthForecastTile />}
            {seesAll && doctorId == null && <CashForecastTile />}
            <MonthsChart month={kind === 'month' ? month : today.slice(0, 7)} scope={scope} />
            {valid && (
              <>
                <DaysChart key={`${period.from}-${period.to}`} period={period} scope={scope} />
                {seesAll && doctorId == null && (me.doctors ?? []).filter((d) => d.active !== false).length > 1 && <DoctorsChart me={me} period={period} />}
                <ServicesChart period={period} scope={scope} />
                <MethodsChart period={period} scope={scope} />
              </>
            )}
          </>
        )}
        {section === 'patients' && (
          <>
            {(doctorId == null || doctorId === me.doctorId) && <DroppedTile />}
            {(doctorId == null || doctorId === me.doctorId) && <PotentialTile onOpenPatient={onOpenPatient} />}
            {(doctorId == null || doctorId === me.doctorId) && <ExpensivePlansTile />}
            {valid && <PlanFunnelTile me={me} from={period.from} to={period.to} label={period.label} doctorId={doctorId} onOpenPatient={onOpenPatient} />}
            {valid && seesAll && doctorId == null && <DoctorsConversionTile me={me} from={period.from} to={period.to} label={period.label} />}
            {(doctorId == null || doctorId === me.doctorId) && <GroupsTile />}
            {valid && (me.admin || me.doctorId != null) && <DiagnosesChart period={period} scope={scope} />}
          </>
        )}
        {section === 'load' && (
          <>
            {valid && <LoadReports range={{ from: period.from, to: period.end }} label={period.label} doctorId={doctorId}
              leads={(me.admin || me.reception) === true} />}
            {valid && (
              <>
                <OutcomesChart period={period} scope={scope} />
                <LoadHeatmap period={period} scope={scope} />
                <div className="chart-pair">
                  <VisitsChart period={period} scope={scope} />
                  <CancelReasonsChart period={period} scope={scope} />
                </div>
              </>
            )}
            <NoShowChart scope={scope} />
          </>
        )}
        {section === 'marketing' && (
          <>
            {seesAll && doctorId == null && <TishEffect />}
            {seesAll && doctorId == null && <TishChart month={kind === 'month' ? month : null} />}
            {doctorId == null && <BotTile />}
            {me.admin === true && doctorId == null && <AiAdminTile initialMonth={kind === 'month' ? month : today.slice(0, 7)} />}
            {valid && seesAll && doctorId == null && <ReferralTile from={period.from} to={period.to} />}
            {seesAll && doctorId == null && <AdSpendTile initialMonth={kind === 'month' ? month : today.slice(0, 7)} />}
            {valid && (
              <>
                <SourcesChart period={period} scope={scope} />
                <PromoChart period={period} scope={scope} />
              </>
            )}
          </>
        )}
      </div>
    </>
  )
}

/** Текст первой ошибки запросов: при 403/500 — сообщение, а не «0 сом» и «оплат нет». */
function failed(queries: { error: Error | null }[]): string | null {
  return queries.find((q) => q.error)?.error?.message ?? null
}

/** Диапазон месяца; текущий — до сегодня (будущие дни выручки не дают). */
function rangeOf(month: string) {
  const r = monthRange(month)
  const today = todayIn()
  return r.to > today ? { from: r.from, to: today } : r
}

/** Выручка за 6 месяцев: растём или нет. Текущий месяц — «идёт», сравнение — с теми же днями прошлого. */
function MonthsChart({ month, scope }: { month: string; scope: { doctorId?: number } }) {
  const months = Array.from({ length: 6 }, (_, i) => monthBack(month, 5 - i))
  const data = useQueries({
    queries: months.map((m) => ({
      queryKey: ['revenue', rangeOf(m).from, rangeOf(m).to, scope.doctorId ?? null],
      queryFn: () => unwrap(api.GET('/api/appointments/revenue', { params: { query: { ...rangeOf(m), ...scope } } })),
    })),
  })
  const [picked, setPicked] = useState<number | null>(null)
  const values = data.map((q) => q.data?.totalSom ?? 0)
  const max = Math.max(1, ...values)
  const current = month === todayIn().slice(0, 7)
  // Главная цифра — последний ПОЛНЫЙ месяц: текущий ещё идёт, в начале месяца он почти пуст
  const full = current ? 4 : 5
  const last = values[full] ?? 0
  const change = changeOf(last, values[full - 1] ?? 0)
  const i = picked ?? 5
  return (
    <section className="card-block chart" aria-label="Выручка за 6 месяцев">
      <h2>Растём или нет? <span className="hint chart-window">· 6 месяцев</span></h2>
      {data.some((q) => q.isPending) ? <Loading /> : failed(data) ? <p className="error">{failed(data)}</p> : (
        <>
          <p className="chart-headline"><b>{somText(last)}</b> за {longMonth(months[full]!)}
            <span className="hint"> выручки</span>
            <span className={`tone-${change.tone}`}> · {change.text}</span><span className="hint"> к прошлому месяцу ({somText(values[full - 1] ?? 0)})</span></p>
          <p className="hint" aria-label="Касса за месяц">Касса за {longMonth(months[full]!)}: <b className="num">{somText(data[full]?.data?.cash?.totalSom ?? 0)}</b>
            {' '}— деньги, полученные за месяц (по дню оплаты); выручка — оплачено за состоявшиеся приёмы месяца (по дню приёма)</p>
          <div className="vbars" role="img" aria-label={months.map((m, k) => `${longMonth(m)}: ${somText(values[k] ?? 0)}`).join('; ')}>
            {months.map((m, k) => (
              <button key={m} type="button" className={['vbar', k === 5 && current ? 'partial' : '', k === i ? 'picked' : ''].join(' ').trim()}
                title={`${longMonth(m)}: ${somText(values[k] ?? 0)}`} onClick={() => setPicked(k)}>
                <span className="vbar-value num">{values[k] ? short(values[k]) : ''}</span>
                <span className="vbar-fill" style={{ height: `${((values[k] ?? 0) / max) * 100}%` }} />
                <span className="vbar-label">{shortMonth(m)}</span>
              </button>
            ))}
          </div>
          <p className="hint small">{longMonth(months[i]!)}: <b className="num">{somText(values[i] ?? 0)}</b>
            {data[i]?.data?.paidCount ? ` · оплат ${data[i].data.paidCount}` : ''}{i === 5 && current ? ' · по сегодня' : ''}</p>
        </>
      )}
    </section>
  )
}

const DAY_MONTH = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'short' })
const DOW = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб']
const at = (d: string) => new Date(`${d}T12:00:00Z`)
/** '2026-10-14' → «пн, 14 окт». */
const dayText = (d: string) => `${DOW[at(d).getUTCDay()]}, ${DAY_MONTH.format(at(d)).replace('.', '')}`

/**
 * Выручка по дням периода (по приёмам — как зарплаты и прибыль): ровно ли идут деньги, какие дни
 * пустые. dataviz: величина во времени, один ряд → столбики одного цвета от общей нулевой линии
 * (не линия: дни отдельные, у многих 0 — линия «протянула» бы выручку через выходные); не пирог —
 * частей больше 6. Подписи — только понедельники (неделя видна, на 360px не слипается); сумма —
 * у выбранного дня под графиком. Клавиатура: один столбик в Tab, ← → — соседний день, у каждого
 * столбика своя подпись для экранного диктора.
 */
/** Дольше — столбики уже 3px на телефоне: «по дням» не рисуем, помесячно — «Растём или нет?». */
const MAX_DAYS = 93

function DaysChart({ period, scope }: { period: Period; scope: { doctorId?: number } }) {
  // Тот же запрос и ключ, что у «Как платят»: второй раз на сервер не ходим
  const data = useQuery({
    queryKey: ['revenue', period.from, period.to, scope.doctorId ?? null],
    queryFn: () => unwrap(api.GET('/api/appointments/revenue', { params: { query: { from: period.from, to: period.to, ...scope } } })),
  })
  // Сервер отдаёт только дни с оплатами — пустые дни дорисовываем нулём
  const byDate = new Map((data.data?.days ?? []).map((d) => [d.date, d.totalSom]))
  const dates: string[] = []
  for (let d = period.from; d <= period.to && dates.length <= MAX_DAYS; d = addDays(d, 1)) dates.push(d)
  const tooLong = dates.length > MAX_DAYS
  const values = dates.map((d) => byDate.get(d) ?? 0)
  const total = values.reduce((s, v) => s + v, 0)
  const worked = values.filter((v) => v > 0).length
  const max = Math.max(1, ...values)
  const best = values.indexOf(Math.max(...values))
  // Ровная линия поверх столбиков — среднее за 7 дней: выходные не дёргают, видно, растёт или падает
  const trend = dates.length >= 14 ? values.map((_, k) => (k < 6 ? null : values.slice(k - 6, k + 1).reduce((s, v) => s + v, 0) / 7)) : []
  const [picked, setPicked] = useState<number | null>(null)
  const i = picked ?? best
  const bars = useRef<(HTMLButtonElement | null)[]>([])
  const move = (e: KeyboardEvent, k: number) => {
    const next = e.key === 'ArrowLeft' ? k - 1 : e.key === 'ArrowRight' ? k + 1 : e.key === 'Home' ? 0 : e.key === 'End' ? dates.length - 1 : null
    if (next == null || next < 0 || next >= dates.length) return
    e.preventDefault()
    setPicked(next)
    bars.current[next]?.focus()
  }
  return (
    <section className="card-block chart" aria-label="Выручка по дням">
      <h2>Выручка по дням {period.label}</h2>
      {tooLong ? <EmptyState compact title="Период длиннее 3 месяцев — по дням не рисуем">Помесячно — в «Растём или нет?».</EmptyState>
        : data.isPending ? <Loading />
        : data.error ? <p className="error">{data.error.message}</p>
          : !total ? <EmptyState compact title="Оплат за этот период нет" /> : (
            <>
              <p className="chart-headline" aria-label="Среднее за день"><b>{somText(Math.round(total / worked))}</b> в среднем за день с оплатами
                <span className="hint"> · таких дней {worked} из {dates.length}</span></p>
              {trend.length > 0 && <div className="legend" aria-hidden="true"><span className="key done" /> за день <span className="key trend" /> среднее за 7 дней</div>}
              <div className="dbars-wrap">
              <div className="dbars" role="group" aria-label="Выручка по дням, столбики">
                {dates.map((d, k) => {
                  const v = values[k] ?? 0
                  const monday = at(d).getUTCDay() === 1
                  return (
                    <button key={d} ref={(el) => { bars.current[k] = el }} type="button"
                      className={['dbar', v ? '' : 'zero', k === i ? 'picked' : ''].join(' ').trim()}
                      aria-label={`${dayText(d)}: ${somText(v)}`} aria-pressed={k === i} tabIndex={k === i ? 0 : -1} title={`${dayText(d)}: ${somText(v)}`}
                      onClick={() => setPicked(k)} onKeyDown={(e) => move(e, k)}>
                      <span className="dbar-plot"><span className="dbar-fill" style={{ height: v ? `${(v / max) * 100}%` : undefined }} /></span>
                      <span className="dbar-label num" aria-hidden="true">{monday || k === 0 ? Number(d.slice(8)) : ''}</span>
                    </button>
                  )
                })}
              </div>
              {trend.length > 0 && (
                <svg className="dbars-trend" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                  <polyline points={trend.flatMap((v, k) => (v == null ? [] : [`${((k + 0.5) / dates.length) * 100},${100 - (v / max) * 100}`])).join(' ')} />
                </svg>
              )}
              </div>
              <p className="hint small" aria-live="polite">{dayText(dates[i]!)}: <b className="num">{somText(values[i] ?? 0)}</b>
                {trend[i] != null && <span> · в среднем за 7 дней {somText(Math.round(trend[i]))}</span>}
                {picked == null && <span> — лучший день</span>}{dates[i] === todayIn() && <span> · сегодня ещё идёт</span>}</p>
              <p className="hint small">Подписи под столбиками — понедельники. Нажмите столбик — сумма за день.</p>
            </>
          )}
    </section>
  )
}

/** Выручка по врачам за месяц (админ, вся клиника): кто сколько приносит. */
function DoctorsChart({ me, period }: { me: Me; period: Period }) {
  const doctors = (me.doctors ?? []).filter((d) => d.active !== false)
  const range = { from: period.from, to: period.to }
  const data = useQueries({
    queries: doctors.map((d) => ({
      queryKey: ['revenue', range.from, range.to, d.id],
      queryFn: () => unwrap(api.GET('/api/appointments/revenue', { params: { query: { ...range, doctorId: d.id } } })),
    })),
  })
  const rows = doctors.map((d, k) => ({ name: d.fullName ?? '', value: data[k]?.data?.totalSom ?? 0, note: `оплат ${data[k]?.data?.paidCount ?? 0}` }))
    .sort((a, b) => b.value - a.value)
  // 2–6 врачей — бублик (доли клиники с одного взгляда); больше — столбики: семь цветов уже не различить
  const parts: DonutPart[] = doctors.map((d, k) => ({ key: String(d.id), name: d.fullName ?? '', value: data[k]?.data?.totalSom ?? 0, note: `оплат ${data[k]?.data?.paidCount ?? 0}` }))
  const total = rows.reduce((s, r) => s + r.value, 0)
  return (
    <section className="card-block chart" aria-label="Выручка по врачам">
      <h2>Кто сколько приносит {period.label}</h2>
      {data.some((q) => q.isPending) ? <Loading />
        : failed(data) ? <p className="error">{failed(data)}</p>
          : rows.every((r) => !r.value) ? <EmptyState compact title="Оплат за этот период нет" />
            : doctors.length <= 6 ? <Donut parts={parts} label="Выручка по врачам" format={somText} caption="выручка" center={somText(total)} />
              : <HBars rows={rows} label="Выручка по врачам" />}
    </section>
  )
}

/**
 * Приёмы периода (кроме заявок) из отчёта: сервер отдаёт его по месяцам, а 30 дней — это два
 * месяца, поэтому лишние дни отбрасываем. Общий кэш для услуг, исходов и загрузки.
 */
function usePeriodRows(period: Period, scope: { doctorId?: number }) {
  const reports = useQueries({
    queries: period.months.map((m) => ({
      queryKey: ['report', m, scope.doctorId ?? null],
      queryFn: () => unwrap(api.GET('/api/appointments/report', { params: { query: { month: m, ...scope } } })),
    })),
  })
  const rows = reports.flatMap((q) => q.data ?? []).filter((r) => {
    if (!r.startAt) return false
    const day = DAY.format(new Date(r.startAt))
    return day >= period.from && day <= period.to
  })
  return { rows, pending: reports.some((q) => q.isPending), error: failed(reports) }
}

/** Услуги по оплатам за месяц: что приносит деньги. Топ-6, остальное — «Другое». Приём с несколькими услугами — долями. */
function ServicesChart({ period, scope }: { period: Period; scope: { doctorId?: number } }) {
  const { rows, pending, error } = usePeriodRows(period, scope)
  const sums = new Map<string, { value: number; count: number }>()
  for (const r of rows) {
    if (!r.paidSom) continue
    // Несколько услуг в приёме (шаг 5А): оплату между ними делит сервер — пропорционально их сумме (так ложится и скидка)
    const parts = r.lines?.length ? r.lines.map((l) => ({ name: l.name, value: l.revenueSom })) : [{ name: r.service || 'Без услуги', value: r.paidSom }]
    for (const part of parts) {
      const s = sums.get(part.name) ?? { value: 0, count: 0 }
      sums.set(part.name, { value: s.value + part.value, count: s.count + 1 })
    }
  }
  const sorted = [...sums.entries()].map(([name, s]) => ({ name, value: s.value, note: `приёмов ${s.count}` })).sort((a, b) => b.value - a.value)
  const top = sorted.slice(0, 6)
  const rest = sorted.slice(6)
  if (rest.length) top.push({ name: `Другое (${rest.length})`, value: rest.reduce((s, r) => s + r.value, 0), note: '' })
  return (
    <section className="card-block chart" aria-label="Выручка по услугам">
      <h2>Что приносит деньги {period.label}</h2>
      {pending ? <Loading />
        : error ? <p className="error">{error}</p>
        : top.length ? <HBars rows={top} label="Выручка по услугам" />
          : <EmptyState compact title="Оплат за этот период нет">Услугу ставят при записи или в карточке приёма — тогда видно, что приносит деньги.</EmptyState>}
    </section>
  )
}

const people = (n: number) => `${n} чел.`

/** Как платят пациенты: наличные, перевод, карта — касса за период по способам. */
function MethodsChart({ period, scope }: { period: Period; scope: { doctorId?: number } }) {
  const data = useQuery({
    queryKey: ['revenue', period.from, period.to, scope.doctorId ?? null],
    queryFn: () => unwrap(api.GET('/api/appointments/revenue', { params: { query: { from: period.from, to: period.to, ...scope } } })),
  })
  // Касса по способам: деньги, полученные за период (доплаты и предоплаты — тоже), а не оплаты приёмов периода
  const by = data.data?.cash?.byMethod ?? {}
  const parts: DonutPart[] = [
    { key: 'CASH', name: 'Наличные', value: by.CASH ?? 0, color: 'var(--series-1)', icon: '💵' },
    { key: 'TRANSFER', name: 'Перевод', value: by.TRANSFER ?? 0, color: 'var(--series-2)', icon: '📲' },
    { key: 'CARD', name: 'Карта', value: by.CARD ?? 0, color: 'var(--series-3)', icon: '💳' },
  ]
  return (
    <section className="card-block chart" aria-label="Способы оплаты">
      <h2>Как платят {period.label}</h2>
      <p className="hint small">Касса — деньги, полученные за период</p>
      {data.isPending ? <Loading />
        : data.error ? <p className="error">{data.error.message}</p>
          : <Donut parts={parts} label="Способы оплаты" format={somText} caption="касса" empty="Оплат за этот период нет." />}
    </section>
  )
}

/** Чем закончились приёмы периода: записи → пришли / отменили / не пришли → оплата (схема потоков, 2026-12-24). */
function OutcomesChart({ period, scope }: { period: Period; scope: { doctorId?: number } }) {
  const { rows, pending, error } = usePeriodRows(period, scope)
  const counts = countFlow(rows)
  const marked = counts.done + counts.cancelled + counts.noShow
  return (
    <section className="card-block chart wide" aria-label="Чем закончились приёмы">
      <h2>Путь записи {period.label}</h2>
      {pending ? <Loading />
        : error ? <p className="error">{error}</p>
          : !marked ? <EmptyState compact title="Прошедших приёмов за этот период нет" /> : (
            <>
              <p className="chart-headline"><b className="num">{percents([counts.done, marked - counts.done])[0]}%</b> пришли
                <span className="hint"> · {counts.done} из {marked} отмеченных записей</span></p>
              <VisitFlow counts={counts} />
              <p className="hint small">Чем шире лента, тем больше записей. «Без отметки» — ещё не отмечено, пришёл ли пациент; «Нет оплаты» — приём состоялся, оплату не внесли.</p>
            </>
          )}
    </section>
  )
}

/**
 * Четыре числа периода над разделами (2026-12-24, владельцу понравились такие карточки): сразу видно, как дела, а
 * подробности — в разделах ниже. Запросы — те же, что у карточек (общий кэш), плюс такой же прошлый период для «▲ / ▼».
 */
function Kpis({ period, scope }: { period: Period; scope: { doctorId?: number } }) {
  const before = previousRange(period.kind === 'days30' ? 'custom' : period.kind, period)
  const revenue = useQueries({
    queries: [period, before].map(({ from, to }) => ({
      queryKey: ['revenue', from, to, scope.doctorId ?? null],
      queryFn: () => unwrap(api.GET('/api/appointments/revenue', { params: { query: { from, to, ...scope } } })),
    })),
  })
  const { rows, pending, error } = usePeriodRows(period, scope)
  const sources = useSources(period, scope)
  const [now, was] = revenue.map((q) => q.data)
  const dates: string[] = []
  for (let d = period.from; d <= period.to && dates.length < 400; d = addDays(d, 1)) dates.push(d)
  const som = new Map((now?.days ?? []).map((d) => [d.date, d.totalSom]))
  const done = new Map<string, number>()
  for (const r of rows) {
    if (r.status !== 'DONE') continue
    const day = DAY.format(new Date(r.startAt!))
    done.set(day, (done.get(day) ?? 0) + 1)
  }
  const ready = !pending && !error
  const visits = [...done.values()].reduce((s, v) => s + v, 0)
  const check = (r: Schemas['RevenueView'] | undefined) => (r?.paidCount ? Math.round(r.totalSom / r.paidCount) : null)
  const fresh = sources.data ? (sources.data.newPatients ?? []).reduce((s, r) => s + r.patients, 0) : null
  const first = sources.data?.firstVisits ?? 0
  const repeat = sources.data?.repeatVisits ?? 0
  return (
    <div className="kpis" role="group" aria-label="Главные числа периода">
      <Kpi name="Выручка" som value={now?.totalSom ?? null} was={was?.totalSom} note={was ? before.label : undefined}>
        <SparkLine values={squeeze(dates.map((d) => som.get(d) ?? 0))} />
      </Kpi>
      <Kpi name="Приёмов состоялось" value={ready ? visits : null} note="по дням">
        <SparkBars values={squeeze(dates.map((d) => done.get(d) ?? 0))} />
      </Kpi>
      <Kpi name="Средняя оплата" som value={check(now)} was={check(was)} note={now?.paidCount ? 'за оплаченный приём' : 'оплат пока нет'} />
      <Kpi name="Новые пациенты" value={fresh} note={first + repeat ? `первичных визитов ${first}, повторных ${repeat}` : undefined}>
        {first + repeat > 0 && <div className="kpi-split">{first > 0 && <span style={{ flexGrow: first }} />}{repeat > 0 && <span style={{ flexGrow: repeat }} />}</div>}
      </Kpi>
    </div>
  )
}

const WEEK_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
const HOUR = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, hour: '2-digit', hourCycle: 'h23' })
const WEEKDAY_NUM = new Intl.DateTimeFormat('en-US', { timeZone: ZONE, weekday: 'short' })
const WD_INDEX: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 }

/**
 * Загрузка: когда в клинике больше всего приёмов — дни недели × часы (dataviz: тепловая карта,
 * один цвет от светлого к тёмному). Видно, когда ставить второго врача или ассистента, а когда
 * давать рекламу «есть свободное время».
 */
function LoadHeatmap({ period, scope }: { period: Period; scope: { doctorId?: number } }) {
  const { rows, pending, error } = usePeriodRows(period, scope)
  const grid = Array.from({ length: 7 }, () => new Map<number, number>())
  for (const r of rows) {
    if (r.status === 'CANCELLED') continue
    const at = new Date(r.startAt!)
    const h = Number(HOUR.format(at))
    const wd = WD_INDEX[WEEKDAY_NUM.format(at)] ?? 0
    grid[wd]!.set(h, (grid[wd]!.get(h) ?? 0) + 1)
  }
  const hours = grid.flatMap((m) => [...m.keys()])
  const from = hours.length ? Math.min(...hours, 9) : 9
  const to = hours.length ? Math.max(...hours, 17) : 17
  const cols = Array.from({ length: to - from + 1 }, (_, i) => from + i)
  const days = WEEK_SHORT.map((_, i) => i).filter((i) => i < 6 || grid[i]!.size > 0)
  const max = Math.max(1, ...grid.flatMap((m) => [...m.values()]))
  let peak = { wd: -1, h: 0, n: 0 }
  grid.forEach((m, wd) => m.forEach((n, h) => { if (n > peak.n) peak = { wd, h, n } }))
  const fill = (n: number) => (n ? `color-mix(in oklab, var(--chart-1) ${Math.round(18 + (82 * n) / max)}%, var(--card))` : 'var(--sunken)')
  return (
    <section className="card-block chart" aria-label="Загрузка по дням и часам">
      <h2>Когда больше всего приёмов {period.label}</h2>
      {pending ? <Loading /> : error ? <p className="error">{error}</p> : !rows.length ? <EmptyState compact title="Приёмов за этот период нет" /> : (
        <>
          {peak.n > 0 && <p className="chart-headline">Пик — <b>{WEEK_SHORT[peak.wd]} {String(peak.h).padStart(2, '0')}:00</b> <span className="hint">· {peak.n} {peak.n === 1 ? 'приём' : 'приёмов'}</span></p>}
          <div className="heatmap" role="table" aria-label="Приёмы по дням недели и часам" style={{ gridTemplateColumns: `2.4em repeat(${cols.length}, minmax(0, 1fr))` }}>
            <span role="columnheader" />
            {cols.map((h) => <span key={h} role="columnheader" className="heat-h num">{h}</span>)}
            {days.map((wd) => (
              <div key={wd} role="row" className="heat-row">
                <span role="rowheader" className="heat-d">{WEEK_SHORT[wd]}</span>
                {cols.map((h) => {
                  const n = grid[wd]!.get(h) ?? 0
                  return <span key={h} role="cell" className="heat-cell" style={{ background: fill(n) }}
                    title={`${WEEK_SHORT[wd]} ${String(h).padStart(2, '0')}:00 — ${n} ${n === 1 ? 'приём' : 'приёмов'}`}
                    aria-label={`${WEEK_SHORT[wd]} ${h}:00 — ${n}`} />
                })}
              </div>
            ))}
          </div>
          <p className="heat-legend hint" aria-hidden="true">меньше
            {[0.15, 0.4, 0.65, 1].map((k) => <span key={k} className="heat-cell" style={{ background: fill(Math.max(1, Math.round(k * max))) }} />)} больше</p>
        </>
      )}
    </section>
  )
}

/** Запрос «источники и визиты» периода: общий кэш для «Откуда новые пациенты» и «Возвращаются ли». */
function useSources(period: Period, scope: { doctorId?: number }) {
  return useQuery({
    queryKey: ['sources', period.from, period.to, scope.doctorId ?? null],
    queryFn: () => unwrap(api.GET('/api/appointments/sources', { params: { query: { from: period.from, to: period.to, ...scope } } })),
  })
}

/**
 * Откуда приходят новые пациенты (первый приём в клинике — в этом периоде): работает ли реклама.
 * Бублик — до 6 источников, мелкие сверх того — в «Другое»; в центре — сколько новых.
 */
function SourcesChart({ period, scope }: { period: Period; scope: { doctorId?: number } }) {
  const data = useSources(period, scope)
  // Названия — с сервера, из списка клиники; скрытый вариант тоже: история не пропадает
  const parts: DonutPart[] = (data.data?.newPatients ?? []).map((s, k) => ({
    key: s.sourceId == null ? `none-${k}` : String(s.sourceId), name: `${sourceLabel(s)}${s.active === false ? ' (скрыт)' : ''}`, value: s.patients,
  }))
  const total = parts.reduce((sum, r) => sum + r.value, 0)
  const unknown = parts.find((r) => r.name === 'Не указано')?.value ?? 0
  return (
    <section className="card-block chart" aria-label="Откуда новые пациенты">
      <h2>Откуда новые пациенты {period.label}</h2>
      {data.isPending ? <Loading />
        : data.error ? <p className="error">{data.error.message}</p>
          : (
            <>
              <Donut parts={parts} label="Новые пациенты по источникам" format={people} center={String(total)}
                caption={total === 1 ? 'новый пациент' : 'новых пациентов'} empty="Новых пациентов за этот период нет." />
              {unknown > 0 && <p className="hint">«Не указано» — в карточке пациента не выбрано «Откуда узнал о клинике». Спрашивайте при первой записи — так видно, какая реклама работает.</p>}
            </>
          )}
    </section>
  )
}

/** Первичные и повторные визиты периода: возвращаются ли пациенты. В центре — доля повторных. */
function VisitsChart({ period, scope }: { period: Period; scope: { doctorId?: number } }) {
  const data = useSources(period, scope)
  const first = data.data?.firstVisits ?? 0
  const repeat = data.data?.repeatVisits ?? 0
  const parts: DonutPart[] = [
    { key: 'FIRST', name: 'Первичные', value: first },
    { key: 'REPEAT', name: 'Повторные', value: repeat },
  ]
  return (
    <section className="card-block chart" aria-label="Первичные и повторные визиты">
      <h2>Возвращаются ли пациенты {period.label}</h2>
      {data.isPending ? <Loading />
        : data.error ? <p className="error">{data.error.message}</p>
          : (
            <>
              <Donut parts={parts} label="Первичные и повторные визиты" center={`${percents([first, repeat])[1]}%`} caption="повторных"
                empty="Состоявшихся визитов за этот период нет." />
              {first + repeat > 0 && (
                <p className="visits-split hint small" aria-label="Визиты за период">
                  Состоялось визитов: <b className="num">{first + repeat}</b> — первичных <b className="num">{first}</b>, повторных <b className="num">{repeat}</b>
                </p>
              )}
            </>
          )}
    </section>
  )
}

/**
 * Промокоды рекламы: по каждому коду за период — записи, пришли, новые пациенты и оплаты (за приём с
 * кодом и лечение после него). Кодов с записями нет — подсказка, где их завести.
 */
function PromoChart({ period, scope }: { period: Period; scope: { doctorId?: number } }) {
  const data = useQuery({
    queryKey: ['promo-report', period.from, period.to, scope.doctorId ?? null],
    queryFn: () => unwrap(api.GET('/api/appointments/promo-codes', { params: { query: { from: period.from, to: period.to, ...scope } } })),
  })
  const rows = (data.data?.rows ?? []).filter((r) => r.bookings > 0)
  const money = Boolean(data.data?.money)
  return (
    <section className="card-block chart" aria-label="Промокоды">
      <h2>Промокоды {period.label}</h2>
      {data.isPending ? <Loading />
        : data.error ? <p className="error">{data.error.message}</p>
          : rows.length === 0 ? (
            data.data?.rows?.length ? <EmptyState compact title="По промокодам за этот период записей нет" />
              : <EmptyState compact title="Промокодов нет">Заведите код для рекламы в «Настройки → Привлечение пациентов → Промокоды» — здесь будет видно, приводит ли он пациентов.</EmptyState>
          ) : (
            <table className="table" aria-label="Промокоды за период">
              <thead><tr><th>Промокод</th><th className="num">Записей</th><th className="num">Пришли</th><th className="num">Новых</th>
                {money && <th className="num">Оплачено</th>}</tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.promoCodeId}>
                    <td>{r.code}{r.description && <span className="hint"> · {r.description}</span>}</td>
                    <td className="num">{r.bookings}</td>
                    <td className="num">{r.visits}</td>
                    <td className="num">{r.newPatients}</td>
                    {money && <td className="num">{somText(r.revenueSom ?? 0)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
    </section>
  )
}

/**
 * Почему приёмы не состоялись (V235): отмены и неявки периода по причинам из карточки приёма. Полосы — сколько
 * всего, в подсказке строки — сколько из них отмен и неявок. «Не указана» — старые отмены и кнопки бота.
 */
function CancelReasonsChart({ period, scope }: { period: Period; scope: { doctorId?: number } }) {
  const data = useQuery({
    queryKey: ['cancel-reasons', period.from, period.to, scope.doctorId ?? null],
    queryFn: () => unwrap(api.GET('/api/appointments/cancel-reasons', { params: { query: { from: period.from, to: period.to, ...scope } } })),
  })
  const list = data.data ?? []
  const rows = list.map((r) => ({
    name: r.reason ? REASON_TEXT[r.reason] : 'Не указана',
    value: r.cancelled + r.noShow,
    note: `отмен ${r.cancelled}, неявок ${r.noShow}`,
  }))
  const cancelled = list.reduce((s, r) => s + r.cancelled, 0)
  const noShow = list.reduce((s, r) => s + r.noShow, 0)
  return (
    <section className="card-block chart" aria-label="Отмены и неявки по причинам">
      <h2>Почему не пришли {period.label}</h2>
      {data.isPending ? <Loading />
        : data.error ? <p className="error">{data.error.message}</p>
          : !rows.length ? <EmptyState compact title="Отмен и неявок за этот период нет" />
            : (
              <>
                <p className="chart-headline"><b className="num">{cancelled + noShow}</b> не состоялось<span className="hint"> · отмен {cancelled}, неявок {noShow}</span></p>
                <HBars rows={rows} label="Отмены и неявки по причинам" format={(n) => String(n)} />
                <p className="hint small">Причину выбирают в карточке приёма при «Отменён» и «Неявка». Пациент отменил в боте — «Пациент отменил сам».</p>
              </>
            )}
    </section>
  )
}

/**
 * «Диагнозы за период» (шаг 3): какие диагнозы МКБ-10 ставили в разделе «Диагноз» заметки — сколько раз, скольким
 * пациентам и сколько из них предварительных (до снимка, ещё не подтверждены). Врач видит свои приёмы, руководитель — всю клинику (решает сервер).
 */
function DiagnosesChart({ period, scope }: { period: Period; scope: { doctorId?: number } }) {
  const data = useQuery({
    queryKey: ['diagnoses-report', period.from, period.to, scope.doctorId ?? null],
    queryFn: () => unwrap(api.GET('/api/diagnoses/report', { params: { query: { from: period.from, to: period.to, ...scope } } })),
  })
  const list = data.data ?? []
  const rows = list.slice(0, 12).map((r) => ({
    name: `${r.code} ${r.title}`, value: r.count,
    note: `пациентов: ${r.patients}${r.preliminary ? `, предварительных: ${r.preliminary}` : ''}`,
  }))
  const total = list.reduce((s, r) => s + r.count, 0)
  const preliminary = list.reduce((s, r) => s + r.preliminary, 0)
  return (
    <section className="card-block chart" aria-label="Диагнозы за период">
      <h2>Диагнозы {period.label}</h2>
      {data.isPending ? <Loading />
        : data.error ? <p className="error">{data.error.message}</p>
          : !rows.length ? <EmptyState compact title="Диагнозов по МКБ-10 за этот период нет">Диагноз ставят в заметке о приёме: раздел «Диагноз» → поиск по МКБ-10.</EmptyState>
            : (
              <>
                <p className="chart-headline"><b className="num">{total}</b> {plural(total, 'диагноз', 'диагноза', 'диагнозов')}<span className="hint"> · кодов {list.length}{preliminary > 0 && ` · предварительных ${preliminary}`}</span></p>
                <HBars rows={rows} label="Диагнозы по МКБ-10" format={(n) => String(n)} />
              </>
            )}
    </section>
  )
}

/** Неявки за 12 недель: главная цифра — доля неявок; столбики — состоялось и неявка по неделям. */
function NoShowChart({ scope }: { scope: { doctorId?: number } }) {
  const stats = useQuery({
    queryKey: ['stats', 12, scope.doctorId ?? null],
    queryFn: () => unwrap(api.GET('/api/appointments/stats', { params: { query: { weeks: 12, ...scope } } })),
  })
  const weeks = [...(stats.data ?? [])].reverse() // сервер — новые сверху, на графике — слева направо
  const done = weeks.reduce((s, w) => s + w.done, 0)
  const noShow = weeks.reduce((s, w) => s + w.noShow, 0)
  const share = done + noShow ? Math.round((noShow / (done + noShow)) * 100) : null
  const unmarked = weeks.reduce((s, w) => s + w.unmarked, 0)
  const max = Math.max(1, ...weeks.map((w) => w.done + w.noShow))
  return (
    <section className="card-block chart" aria-label="Неявки по неделям">
      <h2>Сколько теряем на неявках <span className="hint chart-window">· 12 недель</span></h2>
      {stats.isPending ? <Loading /> : share == null ? <EmptyState compact title="Отмеченных приёмов за 12 недель пока нет" /> : (
        <>
          <p className="chart-headline"><b>{share}%</b> приёмов — неявка<span className="hint"> · {noShow} из {done + noShow} за 12 недель</span></p>
          <div className="legend" aria-hidden="true"><span className="key done" /> состоялось <span className="key bad" /> неявка</div>
          <div className="vbars stacked" role="img" aria-label={weeks.map((w) => `${w.weekStart ? weekLabel(w.weekStart) : ''}: состоялось ${w.done}, неявок ${w.noShow}`).join('; ')}>
            {weeks.map((w) => (
              <div key={w.weekStart} className="vbar" title={`${w.weekStart ? weekLabel(w.weekStart) : ''}: состоялось ${w.done}, неявок ${w.noShow}`}>
                <span className="vbar-stack" style={{ height: `${((w.done + w.noShow) / max) * 100}%` }}>
                  {w.noShow > 0 && <span className="seg bad" style={{ flexGrow: w.noShow }} />}
                  {w.done > 0 && <span className="seg done" style={{ flexGrow: w.done }} />}
                </span>
                <span className="vbar-label">{w.weekStart ? Number(w.weekStart.slice(8)) : ''}</span>
              </div>
            ))}
          </div>
          <p className="hint small">Подписи — число, с которого начинается неделя. Неявок много — напоминайте накануне (кнопка в «Дне») и просите предоплату у новых пациентов.</p>
          {unmarked > 0 && <p className="tone-wait">Не отмечено «явка / неявка»: {unmarked} — без отметок неявки не посчитать.</p>}
          {/* Таблица по неделям — бывшая вкладка «Статистика» (2026-12-05): раскрывается под графиком */}
          <details className="noshow-weeks">
            <summary>Таблица по неделям</summary>
            <div className="table-scroll">
              <table className="table" aria-label="Неявки по неделям, таблица">
                <thead><tr><th>Неделя</th><th className="r">Приёмов</th><th className="r">Состоялось</th><th className="r">Неявки</th><th className="r">Отменено</th><th className="r">Напомнили</th></tr></thead>
                <tbody>
                  {(stats.data ?? []).map((w, i) => (
                    <tr key={w.weekStart}>
                      <td className="nowrap">{w.weekStart ? weekLabel(w.weekStart) : ''}{i === 0 && <span className="hint"> · эта неделя</span>}</td>
                      <td className="r num">{w.booked}</td>
                      <td className="r num">{w.done}</td>
                      <td className={`r num${w.noShow ? ' tone-bad strong' : ''}`}>{w.noShow}</td>
                      <td className="r num">{w.cancelled}</td>
                      <td className="r num">{w.reminded}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  )
}
