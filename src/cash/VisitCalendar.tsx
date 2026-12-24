import { useQuery } from '@tanstack/react-query'

import { api, unwrap } from '../api/client'
import { DayCalendar, type CalendarDay } from '../layout/DayCalendar'
import { yearFrom } from '../layout/dayCalendarDates'
import { Loading } from '../layout/Loading'
import { plural } from '../lib/plural'
import { todayIn } from '../lib/time'

/**
 * «Календарь приёмов» — на виду, над разделами «Аналитики» (2026-12-24, владелец: «самое важное должно быть на виду»):
 * в какие дни пациенты приходили, в какие нет — за месяц или год. Свой период, выбор недели и месяца сверху его не меняет.
 */
export function VisitCalendar({ doctorId }: { doctorId: number | null }) {
  const today = todayIn()
  const range = { from: yearFrom(today), to: today }
  const data = useQuery({
    queryKey: ['visit-days', range.from, range.to, doctorId],
    queryFn: () => unwrap(api.GET('/api/appointments/days', { params: { query: { ...range, ...(doctorId == null ? {} : { doctorId }) } } })),
  })
  const rows = data.data ?? []
  const max = Math.max(1, ...rows.map((r) => r.done))
  const days = new Map<string, CalendarDay>(rows.map((r) => [r.day ?? '', {
    strength: r.done / max, count: r.done, mark: r.noShow > 0,
    text: [r.done ? `пришли ${r.done}` : 'никто не пришёл', r.noShow && `не пришли ${r.noShow}`, r.cancelled && `отменили ${r.cancelled}`].filter(Boolean).join(', '),
  }]))
  return (
    <section className="card-block chart wide" aria-label="Календарь приёмов">
      <h2>Календарь приёмов</h2>
      {data.isPending ? <Loading /> : data.error ? <p className="error">{data.error.message}</p> : (
        <DayCalendar label="Приёмы по дням" days={days} emptyText="приёмов не было" legend={['приёмов не было', 'темнее — пришло больше']}
          summary={(from, to) => {
            const seen = rows.filter((r) => (r.day ?? '') >= from && (r.day ?? '') <= to)
            const sum = (f: 'done' | 'noShow') => seen.reduce((s, r) => s + r[f], 0)
            const worked = seen.filter((r) => r.done > 0).length
            return <><b>{sum('done')}</b> пришли <span className="hint">· не пришли {sum('noShow')} · {worked} {plural(worked, 'день', 'дня', 'дней')} с приёмами</span></>
          }} />
      )}
    </section>
  )
}
