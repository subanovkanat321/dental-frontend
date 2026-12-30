import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { mustSendToCashier } from '../lib/roles'
import { todayIn } from '../lib/time'
import { dayGaps, gapsText, nextGap } from './dayWrap'
import { useNowMinutes } from './gridScale'

type Me = Schemas['BookingViewsMe']
type Appointment = Schemas['AppointmentView']

/** «Не сейчас» — до завтра, на этом устройстве; хранится только дата. */
const LATER = 'dental.dayWrapLater'

function laterDay(): string | null {
  try {
    return localStorage.getItem(LATER)
  } catch {
    return null
  }
}

/**
 * Вечерняя карточка Альтрона над «Расписанием» (владелец 2026-12-30): последний приём врача прошёл, а в сегодняшних
 * карточках пусто — «Сегодня 2 приёма без услуги, 1 без оплаты. Заполнить?». «Заполнить» открывает первый такой приём,
 * карточка ждёт, пока не заполнят остальные. Только свои приёмы врача; сама ничего не меняет.
 *
 * @param openId приём, открытый сейчас: «Заполнить» его второй раз не предлагаем
 */
export function DayWrap({ me, openId, onOpen }: { me: Me; openId?: number; onOpen: (a: Appointment) => void }) {
  // Перерисовка раз в минуту: последний приём закончился — карточка появится сама
  useNowMinutes()
  const [later, setLater] = useState(laterDay)
  const today = todayIn()
  const doctorId = me.doctorId ?? 0
  const day = useQuery({
    queryKey: ['appointments', today, doctorId],
    queryFn: () => unwrap(api.GET('/api/appointments', { params: { query: { date: today, doctorId } } })),
    enabled: me.doctorId != null && later !== today,
  })
  if (me.doctorId == null || later === today || !day.data) return null
  const gaps = dayGaps(day.data, new Date().getTime(), !mustSendToCashier(me))
  if (!gaps) return null
  const next = nextGap(gaps)
  return (
    <section className="day-wrap" aria-label="Альтрон: заполнить день">
      <p className="day-wrap-text"><b>Альтрон:</b> сегодня {gapsText(gaps)}</p>
      <div className="day-wrap-actions">
        {next.id !== openId && <button type="button" className="btn small primary" onClick={() => onOpen(next)}>Заполнить</button>}
        <button type="button" className="btn ghost small" onClick={() => {
          try {
            localStorage.setItem(LATER, today)
          } catch {
            // приватный режим: спрячем до перезагрузки
          }
          setLater(today)
        }}>Не сейчас</button>
      </div>
    </section>
  )
}
