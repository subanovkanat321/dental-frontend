import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'

import { addDays, todayIn, weekStart } from '../lib/time'
import { monthOf, moveMonth, monthTitle, dayName, yearFrom, yearMonths, type CalendarView } from './dayCalendarDates'
import './dayCalendar.css'

/** День календаря: strength 0…1 — насколько закрасить (нет дня в данных — пустая клетка), text — что было, словами. */
export type CalendarDay = { strength: number; text: string; count?: number; mark?: boolean }

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']

/**
 * Календарь по дням «Месяц / Год» (2026-12-24, владелец: «когда зашли, когда нет, по каждому дню за год или месяц»).
 * Месяц — обычный календарь с числами; год — недели столбиками. Один цвет, темнее — больше; что было в день, словами —
 * под календарём, по нажатию. Клавиатура: в Tab — один день, стрелки — соседние.
 */
export function DayCalendar({ label, days, emptyText, summary, legend }: {
  label: string
  days: Map<string, CalendarDay>
  emptyText: string
  summary: (from: string, to: string) => ReactNode
  legend: [string, string]
}) {
  const today = todayIn()
  // На телефоне месяц крупнее и понятнее; на компьютере год виден целиком
  const [view, setView] = useState<CalendarView>(() => (window.innerWidth <= 760 ? 'month' : 'year'))
  const [month, setMonth] = useState(monthOf(today))
  const [picked, setPicked] = useState(today)
  const cells = useRef(new Map<string, HTMLButtonElement>())
  const scroller = useRef<HTMLDivElement>(null)
  const first = yearFrom(today)
  const start = view === 'year' ? first : `${month}-01`
  const end = view === 'year' || month === monthOf(today) ? today : addDays(`${moveMonth(month, 1)}-01`, -1)
  // Год на телефоне шире экрана: показываем сразу последние недели
  useEffect(() => {
    const el = scroller.current
    if (view === 'year' && el) el.scrollLeft = el.scrollWidth
  }, [view])

  const dates: string[] = []
  const last = view === 'year' ? today : addDays(`${moveMonth(month, 1)}-01`, -1)
  for (let d = start; d <= last; d = addDays(d, 1)) dates.push(d)
  const current = picked >= start && picked <= end ? picked : end
  const move = (e: KeyboardEvent, d: string) => {
    const [side, up] = view === 'year' ? [7, 1] : [1, 7]
    const step = { ArrowLeft: -side, ArrowRight: side, ArrowUp: -up, ArrowDown: up }[e.key]
    if (!step) return
    e.preventDefault()
    const next = addDays(d, step)
    if (next < start || next > end) return
    setPicked(next)
    cells.current.get(next)?.focus()
  }
  const go = (n: number) => { const m = moveMonth(month, n); setMonth(m); setPicked(m === monthOf(today) ? today : `${m}-01`) }
  const lead = (new Date(`${start}T00:00:00Z`).getUTCDay() + 6) % 7
  const info = days.get(current)

  return (
    <div className="daycal">
      <div className="daycal-head">
        <div className="segments" role="group" aria-label={`${label}: месяц или год`}>
          <button type="button" aria-pressed={view === 'month'} onClick={() => setView('month')}>Месяц</button>
          <button type="button" aria-pressed={view === 'year'} onClick={() => setView('year')}>Год</button>
        </div>
        {view === 'month' && (
          <span className="daycal-nav">
            <button type="button" className="btn ghost" aria-label="Предыдущий месяц" disabled={month <= moveMonth(monthOf(today), -11)} onClick={() => go(-1)}>‹</button>
            <b>{monthTitle(month)}</b>
            <button type="button" className="btn ghost" aria-label="Следующий месяц" disabled={month >= monthOf(today)} onClick={() => go(1)}>›</button>
          </span>
        )}
      </div>
      <p className="chart-headline">{summary(start, end)}</p>
      <div ref={scroller} className={`daycal-scroll ${view}`}>
        {view === 'year' && (
          <div className="daycal-months" aria-hidden="true">
            {yearMonths(first, today).map((m) => <span key={m.key} style={{ gridColumn: m.column }}>{m.title}</span>)}
          </div>
        )}
        <div className="daycal-body">
          <div className="daycal-week" aria-hidden="true">{WEEKDAYS.map((w) => <span key={w}>{w}</span>)}</div>
          <div className={`daycal-grid ${view}`} role="group" aria-label={label}>
            {dates.map((d, k) => {
              const day = days.get(d)
              const future = d > today
              const style: CSSProperties & { '--s': string } = { '--s': `${day ? Math.round(18 + day.strength * (view === 'year' ? 82 : 32)) : 0}%` }
              if (k === 0 && lead) style[view === 'year' ? 'gridRowStart' : 'gridColumnStart'] = lead + 1
              return (
                <button key={d} type="button" ref={(el) => { if (el) cells.current.set(d, el); else cells.current.delete(d) }} style={style}
                  className={['daycal-day', day ? 'on' : '', d === current ? 'picked' : ''].filter(Boolean).join(' ')} disabled={future}
                  aria-pressed={d === current} tabIndex={d === current ? 0 : -1} aria-label={`${dayName(d)}: ${day?.text ?? emptyText}`}
                  title={`${dayName(d)}: ${day?.text ?? emptyText}`} onClick={() => setPicked(d)} onKeyDown={(e) => move(e, d)}>
                  {view === 'month' && <><span>{Number(d.slice(8))}</span>{day?.count ? <b className="num">{day.count}</b> : null}</>}
                  {view === 'month' && day?.mark && <i aria-hidden="true" />}
                </button>
              )
            })}
          </div>
        </div>
      </div>
      <p className="daycal-picked" aria-live="polite"><b>{dayName(current)}</b> — {info?.text ?? emptyText}{current === today && ' · сегодня ещё идёт'}</p>
      <div className="daycal-legend hint small" aria-hidden="true">
        <span><i className="daycal-day" />{legend[0]}</span>
        <span><i className="daycal-day on" style={{ '--s': view === 'year' ? '100%' : '50%' } as CSSProperties} />{legend[1]}</span>
        {view === 'month' && dates.some((d) => days.get(d)?.mark) && <span><i className="daycal-dot" />кто-то не пришёл</span>}
      </div>
    </div>
  )
}

/** Последние две недели одной полоской — для строки таблицы: закрашен — заходили, пусто — нет. */
export function DayStrip({ days, label }: { days: Set<string>; label: string }) {
  const today = todayIn()
  const dates = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13))
  const on = dates.filter((d) => days.has(d)).length
  const text = `${label}: ${on} из 14 последних дней`
  return (
    <span className="daystrip" role="img" aria-label={text} title={text}>
      {dates.map((d) => <i key={d} className={[days.has(d) ? 'on' : '', d === weekStart(d) ? 'mon' : ''].join(' ').trim()} />)}
    </span>
  )
}
