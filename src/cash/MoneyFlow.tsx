import { useState } from 'react'

import type { Schemas } from '../api/client'
import { addDays, dayTitle, somText } from '../lib/time'

import './moneyFlow.css'

type Revenue = Schemas['RevenueView']

/** Нарастающий итог по каждому дню периода, и пустому тоже: на графике такой день — ровная ступень. */
function stepsOf(r: Revenue, today: string) {
  const to = r.to && r.to < today ? r.to : today
  const byDay = new Map((r.days ?? []).map((d) => [d.date, d]))
  const out: { date: string; got: number; billed: number }[] = []
  let got = 0
  let billed = 0
  for (let date = r.from ?? to; date <= to; date = addDays(date, 1)) {
    const d = byDay.get(date)
    got += d?.totalSom ?? 0
    billed += (d?.totalSom ?? 0) + (d?.debtSom ?? 0)
    out.push({ date, got, billed })
  }
  return out
}

/** Ступенька: до дня ровно, в день — вверх. Поле 100 × 100, растягивает его SVG. */
function pathOf(values: number[], max: number): string {
  const x = (i: number) => (i / values.length) * 100
  const y = (v: number) => 100 - (v / max) * 100
  return `M0 100${values.map((v, i) => `V${y(v).toFixed(2)}H${x(i + 1).toFixed(2)}`).join('')}`
}

/**
 * «Начислено — получено — осталось» за период (2026-12-28): всё по приёмам этих дней, поэтому три числа сходятся
 * между собой. Верхняя линия — на сколько пролечили, заливка — сколько за это уже заплатили, просвет между ними — долги.
 * Навели или провели пальцем — итог на тот день. Один день — без графика, только числа.
 */
export function MoneyFlow({ revenue: r, today }: { revenue: Revenue; today: string }) {
  const [at, setAt] = useState<number | null>(null)
  const left = r.debtSom + r.partialDebtSom
  const steps = stepsOf(r, today)
  const last = steps[steps.length - 1]
  const point = at != null ? steps[at] : undefined
  const billed = point ? point.billed : r.totalSom + left
  const got = point ? point.got : r.totalSom
  const max = last?.billed ?? 0
  const pick = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    if (!box.width) return
    setAt(Math.min(steps.length - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * steps.length))))
  }
  return (
    <section className="money-flow" aria-label="Начислено и получено">
      <dl>
        <div data-line="billed"><dt>Начислено</dt><dd className="num">{somText(billed)}</dd></div>
        <div data-line="got"><dt>Получено</dt><dd className="num">{somText(got)}</dd></div>
        <div><dt>Осталось</dt><dd className={`num${billed > got ? ' tone-wait' : ''}`}>{somText(billed - got)}</dd></div>
      </dl>
      {steps.length > 1 && max > 0 && (
        <>
          <div className="money-flow-plot" role="img" aria-label={`По дням с начала периода: начислено ${somText(r.totalSom + left)}, получено ${somText(r.totalSom)}`}
            onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setAt(null)}>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <path className="fill" d={`${pathOf(steps.map((s) => s.got), max)}V100Z`} />
              <path className="got" d={pathOf(steps.map((s) => s.got), max)} />
              <path className="billed" d={pathOf(steps.map((s) => s.billed), max)} />
            </svg>
            {at != null && <span className="money-flow-at" style={{ left: `${((at + 0.5) / steps.length) * 100}%` }} />}
          </div>
          <p className="hint small">{point ? `С начала периода по ${dayTitle(point.date).toLowerCase()}` : 'За приёмы этого периода. Верхняя линия — начислено, заливка — получено'}</p>
        </>
      )}
    </section>
  )
}
