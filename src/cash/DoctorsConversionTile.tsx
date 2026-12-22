import { useQueries } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'
import { somText } from '../lib/time'
import './dayReport.css'

type Me = Schemas['BookingViewsMe']

/**
 * «Конверсия по врачам» (идея из отчётов Dentist+): по каждому врачу за период — сколько пациентов пришло, из них
 * первичных и повторных, сколько продолжили лечение и сколько «не вернулись» (пришли, а дальше записи или плана нет),
 * плюс выручка. Новых запросов к серверу нет: те же «Конверсия пациентов» на каждого врача. Только руководителю, у
 * которого несколько врачей; считает сервер, тут только таблица.
 */
export function DoctorsConversionTile({ me, from, to, label }: { me: Me; from: string; to: string; label: string }) {
  const doctors = (me.doctors ?? []).filter((d) => d.active !== false)
  const results = useQueries({
    queries: doctors.map((d) => ({
      queryKey: ['conversion-report', from, to, d.id],
      queryFn: () => unwrap(api.GET('/api/appointments/conversion', { params: { query: { from, to, doctorId: d.id } } })),
      retry: false,
    })),
  })
  if (doctors.length < 2 || results.every((r) => r.isError)) return null
  const rows = doctors.map((d, i) => ({ doctor: d, c: results[i]?.data })).filter((r) => r.c && r.c.patients > 0)
  if (!rows.length) return null
  return (
    <section className="card-block chart" aria-label="Конверсия по врачам">
      <h2>Конверсия по врачам {label}</h2>
      <div className="table-scroll">
        <table className="data-table doctors-conversion">
          <thead>
            <tr><th>Врач</th><th>Пациентов</th><th>Первичные</th><th>Повторные</th><th>Продолжили</th><th>Не вернулись</th><th>Выручка</th></tr>
          </thead>
          <tbody>
            {rows.map(({ doctor, c }) => (
              <tr key={doctor.id}>
                <th scope="row">{doctor.fullName}</th>
                <td className="num">{c!.patients}</td>
                <td className="num">{c!.newPatients}</td>
                <td className="num">{c!.returningPatients}</td>
                <td className="num">{c!.continued}</td>
                <td className="num">{c!.patients - c!.continued}</td>
                <td className="num">{c!.revenueSom != null ? somText(c!.revenueSom) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint small">«Продолжили» — после последнего визита есть запись или идёт план лечения; «не вернулись» — остальные пришедшие.</p>
    </section>
  )
}
