import { useCallback, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'

import type { Schemas } from '../api/client'
import { canEditDoctor } from '../lib/roles'
import { useDrag } from './week/useDrag'
import { useMoveRun } from './useMoveRun'

type Me = Schemas['BookingViewsMe']
type Appointment = Schemas['AppointmentView']

export type DragBind = ReturnType<ReturnType<typeof useDrag>['handlers']>

/**
 * Перетаскивание в сетке «Дня» (компьютер, мышь и перо): тот же useDrag, что в «Неделе», — шаг 15 минут,
 * Esc отменяет, палец не тащит. Колонки — врачи на экране: в своей колонке — другое время (/reschedule),
 * в колонке коллеги («Все врачи») — передать ему (/transfer), только если его расписание мне можно менять.
 * <p>
 * {@code bind} и {@code consume} — стабильные функции: блоки дня (DayAppt) под memo и не перерисовываются
 * из-за каждого движения мыши; состояние нажатия у useDrag в ref, поэтому обращение через ref безопасно.
 */
export function useDayDrag({ me, date, doctors, from, to, columns, scroller }: {
  me: Me
  date: string
  /** Врачи колонками по порядку */
  doctors: { id: number; fullName?: string }[]
  from: number
  to: number
  columns: RefObject<(HTMLElement | null)[]>
  scroller: RefObject<HTMLElement | null>
}) {
  const { run, notice, pendingId } = useMoveRun({ date, doctors })

  // Колонок могло стать меньше (скрыли врача) — в массиве ref остаются пустые места за концом: берём только нужные
  const count = doctors.length
  const shownColumns = useMemo(() => ({ get current() { return (columns.current ?? []).slice(0, count) } }), [columns, count])
  const drag = useDrag({
    days: doctors.map(() => date), from, to, columns: shownColumns, scroller,
    columnOf: (a) => doctors.findIndex((d) => d.id === a.doctorId),
    accepts: (_a, column) => doctors[column] != null && canEditDoctor(me, doctors[column]!.id),
    onDrop: ({ appointment, date: day, minutes, column }) => run({ appointment, date: day, minutes, doctorId: doctors[column]!.id }, false),
  })

  const latest = useRef(drag)
  useLayoutEffect(() => { latest.current = drag })
  const bind = useCallback((a: Appointment): DragBind => ({
    onPointerDown: (e) => latest.current.handlers(a).onPointerDown(e),
    onPointerMove: (e) => latest.current.handlers(a).onPointerMove(e),
    onPointerUp: (e) => latest.current.handlers(a).onPointerUp(e),
    onPointerCancel: () => latest.current.handlers(a).onPointerCancel(),
  }), [])
  const consume = useCallback(() => latest.current.consumeDrag(), [])

  const movingId = drag.ghost?.appointment.id ?? pendingId
  return { ghost: drag.ghost, bind, consume, movingId, notice }
}
