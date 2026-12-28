import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'
import { shortName } from '../lab/text'
import { nearestText } from '../lib/nearest'
import { dateOf, timeOf } from '../lib/time'

import './doctorChoice.css'

type Doctor = Schemas['DoctorView']

/**
 * Врачи в «Новой записи» (2026-12-28): на кнопке — имя и ближайшее свободное время, «Когда раньше?» отвечает без лишних
 * нажатий. Нажали на врача — он выбран; время в форме ещё не стоит — подставится его ближайшее. Время уже выбрали — его не
 * меняем: сменить врача на то же время — обычное дело. Ищет сервер (`/api/slots/nearest`, на 14 дней вперёд); не ответил —
 * остаются просто имена.
 */
export function DoctorChoice({ doctors, value, duration, nearest: showNearest, onPick }: {
  doctors: Doctor[]
  value: number
  duration: number
  /** Показывать ближайшее время: «Сейчас» и «Принял без записи» оно ни к чему */
  nearest: boolean
  onPick: (doctorId: number, nearest: { date: string; time: string } | null) => void
}) {
  const nearest = useQuery({
    queryKey: ['slots-nearest', null, duration],
    queryFn: () => unwrap(api.GET('/api/slots/nearest', { params: { query: { duration } } })),
    enabled: showNearest && doctors.length > 1,
    retry: false,
  })
  const at = new Map((nearest.data?.slots ?? []).map((s) => [s.doctorId, s.startAt]))
  return (
    <div className="field"><span>Врач</span>
      <div className="doctor-choice" role="group" aria-label="Врач">
        {doctors.map((d) => {
          const start = showNearest ? at.get(d.id) : undefined
          return (
            <button key={d.id} type="button" className="chip" aria-pressed={d.id === value} title={d.fullName}
              onClick={() => onPick(d.id, start ? { date: dateOf(start), time: timeOf(start) } : null)}>
              <span>{shortName(d.fullName ?? '')}</span>
              {showNearest && nearest.data && <small>{start ? nearestText(start) : 'нет времени'}</small>}
            </button>
          )
        })}
      </div>
    </div>
  )
}
