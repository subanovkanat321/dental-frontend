import { DayCalendar, type CalendarDay } from '../layout/DayCalendar'
import { Loading } from '../layout/Loading'
import { plural } from '../lib/plural'
import { addDays, dateOf } from '../lib/time'
import { useClinicDays } from './useClinicDays'

/** «Заходили в Tish» в карточке клиники: в какие дни пользовались — видно, привыкает клиника или остывает. */
export function ClinicVisitsBox({ id, createdAt }: { id: number; createdAt?: string }) {
  const data = useClinicDays()
  const days = data.data?.find((c) => c.clinicId === id)?.days ?? []
  const since = createdAt ? dateOf(createdAt) : ''
  const marks = new Map<string, CalendarDay>(days.map((d) => [d, { strength: 1, text: 'заходили' }]))
  return (
    <section className="form" aria-label="Заходили в Tish">
      <h3>Заходили в Tish</h3>
      {data.isPending ? <Loading /> : data.error ? <p className="error">{data.error.message}</p> : (
        <DayCalendar label="Дни, когда клиника заходила" days={marks} emptyText="не заходили" legend={['не заходили', 'заходили']}
          summary={(from, to) => {
            const start = since > from ? since : from
            const on = days.filter((d) => d >= start && d <= to).length
            let all = 0
            for (let d = start; d <= to; d = addDays(d, 1)) all++
            return <><b>{on}</b> {plural(on, 'день', 'дня', 'дней')} заходили <span className="hint">· из {all}</span></>
          }} />
      )}
      <p className="hint small">Дни до 25 декабря 2026 — по журналу действий: если клиника только смотрела и ничего не меняла, день не отмечен.</p>
    </section>
  )
}
