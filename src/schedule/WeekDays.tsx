import { useFreeDays } from '../lib/freeDays'
import { addDays, dayTitle, todayIn, weekStart } from '../lib/time'

import './doctorChoice.css'

const NAMES = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс']

/**
 * Неделя выбранного дня кружками (компьютер, 2026-12-28): зелёный — есть свободное время, штриховка — выходной или день
 * прошёл. Другие месяцы — в поле «День» рядом: стрелки листают по неделе.
 */
export function WeekDays({ value, doctorId, duration, onPick }: {
  value: string
  doctorId: number
  duration: number
  onPick: (date: string) => void
}) {
  const today = todayIn()
  const monday = weekStart(value)
  // Неделя бывает на стыке месяцев — свободные дни обоих
  const first = useFreeDays(doctorId, monday.slice(0, 7), duration)
  const last = useFreeDays(doctorId, addDays(monday, 6).slice(0, 7), duration)
  const marks = { ...first, ...last }
  const go = (days: number) => {
    const next = addDays(value, days)
    onPick(next < today ? today : next)
  }
  return (
    <div className="week-days" role="group" aria-label="Дни недели">
      <button type="button" aria-label="Неделя назад" disabled={monday <= today} onClick={() => go(-7)}>‹</button>
      {NAMES.map((name, i) => {
        const day = addDays(monday, i)
        const mark = marks[day]
        return (
          <button key={day} type="button" data-mark={mark?.kind} aria-pressed={day === value} disabled={day < today}
            aria-label={[dayTitle(day), mark?.hint].filter(Boolean).join(', ')} title={mark?.hint}
            onClick={() => onPick(day)}>
            <small>{name}</small><b className="num">{Number(day.slice(8))}</b>
          </button>
        )
      })}
      <button type="button" aria-label="Неделя вперёд" onClick={() => go(7)}>›</button>
    </div>
  )
}
