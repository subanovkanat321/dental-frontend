import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, unwrap, type ApiError, type Schemas } from '../api/client'
import { plural } from '../lib/plural'
import { addDays, dateOf, shortDayTitle, timeOf } from '../lib/time'
import { refreshAppointmentData } from './useAppointmentAction'

type Appointment = Schemas['AppointmentView']
type Result = Schemas['AppointmentSeriesResult']

const EVERY = [1, 2, 3, 4, 6, 8]
const COUNTS = [2, 3, 4, 5, 6, 8, 10, 12]

function everyText(weeks: number): string {
  return weeks === 1 ? 'Каждую неделю' : `Раз в ${weeks} нед`
}

/**
 * «⋯ → Повторить запись» (Booka B, 2026-12-16): курс лечения раз в неделю, ортодонтия раз в 4–6 недель.
 * Сервер копирует приём (то же время по Бишкеку, врач, услуги, длительность) на N дат вперёд, каждую —
 * отдельной записью: занятая дата не ломает серию, а приходит в «пропущено» с причиной. Даты на экране —
 * только подсказка до нажатия; что записалось — из ответа.
 */
export function RepeatSeries({ appointment: a, onClose }: { appointment: Appointment; onClose: () => void }) {
  const client = useQueryClient()
  const [every, setEvery] = useState(4)
  const [count, setCount] = useState(4)
  const repeat = useMutation<Result, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/appointments/{id}/repeat', {
      params: { path: { id: a.id } }, body: { everyWeeks: every, count },
    })),
    onSuccess: () => refreshAppointmentData(client),
  })
  const day = dateOf(a.startAt)
  const dates = Array.from({ length: count }, (_, i) => addDays(day, 7 * every * (i + 1)))

  if (repeat.data) {
    const created = repeat.data.created ?? []
    const skipped = repeat.data.skipped ?? []
    return (
      <div className="sub-form appt-repeat" role="status">
        <p><strong>🔁 Записано: {created.length}</strong>{created.length > 0 && ` — ${created.map((x) => shortDayTitle(dateOf(x.startAt))).join(', ')}`}</p>
        {skipped.length > 0 && (
          <ul className="appt-repeat-skipped">
            {skipped.map((s) => <li key={s.date}>{s.date ? shortDayTitle(s.date) : ''} — не записали: {s.reason}</li>)}
          </ul>
        )}
        <button type="button" className="btn" onClick={onClose}>Готово</button>
      </div>
    )
  }

  return (
    <div className="sub-form appt-repeat" role="group" aria-label="Повторить запись">
      <p><strong>🔁 Повторить запись</strong> <span className="hint small">в {timeOf(a.startAt)}, тот же врач и услуги</span></p>
      <div className="chips-pick" role="group" aria-label="Как часто">
        {EVERY.map((w) => (
          <button key={w} type="button" className="chip" aria-pressed={every === w} onClick={() => setEvery(w)}>{everyText(w)}</button>
        ))}
      </div>
      <div className="chips-pick" role="group" aria-label="Сколько визитов">
        {COUNTS.map((n) => (
          <button key={n} type="button" className="chip" aria-pressed={count === n} onClick={() => setCount(n)}>{n}</button>
        ))}
      </div>
      <p className="hint small">{dates.map(shortDayTitle).join(' · ')}</p>
      {repeat.error && <p className="error" role="alert">{repeat.error.message}</p>}
      <div className="actions">
        <button type="button" className="btn primary" disabled={repeat.isPending} onClick={() => repeat.mutate()}>
          {repeat.isPending ? 'Записываю…' : `Записать ${count} ${plural(count, 'визит', 'визита', 'визитов')}`}
        </button>
        <button type="button" className="link" onClick={onClose}>Отмена</button>
      </div>
    </div>
  )
}
