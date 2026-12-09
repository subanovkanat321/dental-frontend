import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { api, unwrap, type Schemas } from '../api/client'
import { nearestText } from '../lib/nearest'
import { dateOf, timeOf } from '../lib/time'
import { shortName } from '../lab/text'

type Doctor = Schemas['DoctorView']

/** Сколько врачей показать: дальше — уже не «ближайшие», а весь список. */
const SHOWN = 4

/**
 * «Ближайшие свободные» в «Новой записи» (волна 1 по разбору конкурентов): пациент звонит «к хирургу, когда раньше?» —
 * ссылка раскрывает ближайшее время у каждого врача (выбрана специальность — только её врачей). Нажали — в форме этот
 * врач, день и время. Специальность — из «Профиля на сайте» врача; меньше двух разных — чипов нет. Ищет сервер
 * (`/api/slots/nearest`, те же сетки, что «Новая запись»), на 14 дней вперёд.
 */
export function NearestBySpecialty({ duration, doctors, onPick }: {
  duration: number
  doctors: Doctor[]
  onPick: (doctorId: number, date: string, time: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [specialty, setSpecialty] = useState<string | null>(null)
  const nearest = useQuery({
    queryKey: ['slots-nearest', specialty, duration],
    queryFn: () => unwrap(api.GET('/api/slots/nearest', { params: { query: { duration, specialty: specialty ?? undefined } } })),
    enabled: open,
  })
  if (!open) {
    return (
      <button type="button" className="link nearest-free-open" onClick={() => setOpen(true)}>Ближайшие свободные ›</button>
    )
  }
  const names = new Map(doctors.map((d) => [d.id, d.fullName ?? '']))
  const data = nearest.data
  const slots = (data?.slots ?? []).filter((s) => names.has(s.doctorId)).slice(0, SHOWN)
  return (
    <section className="nearest-free" aria-label="Ближайшие свободные">
      <h3>Ближайшие свободные</h3>
      {data && data.specialties.length > 1 && (
        <div className="price-hints" role="group" aria-label="Специальность">
          <button type="button" className="chip" aria-pressed={specialty == null} onClick={() => setSpecialty(null)}>Все</button>
          {data.specialties.map((s) => (
            <button key={s} type="button" className="chip" aria-pressed={specialty === s} onClick={() => setSpecialty(s)}>{s}</button>
          ))}
        </div>
      )}
      {nearest.isPending ? <p className="hint small">Ищем свободное время…</p>
        : nearest.error ? <p className="error">{nearest.error.message}</p>
          : !slots.length ? <p className="hint small">На две недели вперёд свободного времени нет.</p>
            : (
              <div className="nearest-free-list">
                {slots.map((s) => (
                  <button key={s.doctorId} type="button" className="btn small" title={names.get(s.doctorId)}
                    onClick={() => onPick(s.doctorId, dateOf(s.startAt), timeOf(s.startAt))}>
                    <b>{nearestText(s.startAt)}</b> · {shortName(names.get(s.doctorId) ?? '')}
                    {s.specialty && specialty == null && <span className="hint"> · {s.specialty}</span>}
                  </button>
                ))}
              </div>
            )}
    </section>
  )
}
