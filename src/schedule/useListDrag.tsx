import { useEffect, useRef, useState, type MouseEvent, type PointerEvent, type RefObject } from 'react'

import type { Schemas } from '../api/client'
import { canEditDoctor } from '../lib/roles'
import { minutesOf, slotInstant, timeOf } from '../lib/time'
import { dayListKey } from './useDayMove'
import { useMoveRun } from './useMoveRun'

type Me = Schemas['BookingViewsMe']
type Appointment = Schemas['AppointmentView']

/** Куда встанет приём, если отпустить сейчас. key — какую строку или колонку подсветить. */
export type ListTarget = { key: string; doctorId: number; minutes: number; allowed: boolean; label: string }

type Press = { appointment: Appointment; pointerId: number; x: number; y: number; dragging: boolean }

/** Сдвиг мыши до начала перетаскивания: меньше — просто нажатие (открыть карточку), как в сетке «Дня». */
const THRESHOLD = 5
/** У края колонок врачей они сами листаются вбок — можно дотащить до врача, которого не видно. */
const EDGE = 40

/** Ключ подсветки: свободное окно врача (по началу) или колонка врача целиком. */
export const freeDropKey = (doctorId: number, at: string) => `f${doctorId}:${at}`
export const doctorDropKey = (doctorId: number) => `d${doctorId}`

export type ListDragBind = {
  onPointerDown: (e: PointerEvent<HTMLElement>) => void
  onPointerMove: (e: PointerEvent<HTMLElement>) => void
  onPointerUp: (e: PointerEvent<HTMLElement>) => void
  onPointerCancel: () => void
  onClickCapture: (e: MouseEvent<HTMLElement>) => void
}

/**
 * Перетаскивание мышью в «Списке» на компьютере (2026-12-11, владелец: «в списке перетащить к другому врачу не
 * получается»). Часов по вертикали в списке нет, поэтому цели — то, что видно:
 * - строка «свободно с 13:00» любого врача — приём встаёт на начало этого окна (свой врач — /reschedule, коллега —
 *   /transfer);
 * - колонка врача («Все врачи») мимо свободных строк — к этому врачу на то же время (/transfer).
 * Перенос, ответ «Перенесено / Передано … ↩ Вернуть как было» и 409 — те же, что в сетке «Дня» (useMoveRun).
 * Своё, на Pointer Events, как useDrag «Дня»: нажатие без сдвига — карточка; палец не тащит (на телефоне свайпы);
 * Esc — отмена. Цель под курсором — по разметке (data-drop-doctor, data-drop-at), а не по координатам: строки
 * списка разной высоты.
 */
export function useListDrag({ me, date, doctors, enabled, columns }: {
  me: Me
  date: string
  doctors: { id: number; fullName?: string }[]
  /** Мышь на компьютере («Список» в шапке расписания); иначе — как было */
  enabled: boolean
  /** Колонки врачей, листаются вбок */
  columns: RefObject<HTMLElement | null>
}) {
  const { run, notice, pendingId } = useMoveRun({ date, doctors, keyOf: dayListKey })
  const press = useRef<Press | null>(null)
  const dragged = useRef(false)
  const [drag, setDrag] = useState<{ appointment: Appointment; target: ListTarget | null; x: number; y: number } | null>(null)
  const nameOf = (id: number) => (doctors.find((d) => d.id === id)?.fullName ?? '').trim().split(/\s+/)[0]

  const targetAt = (a: Appointment, x: number, y: number): ListTarget | null => {
    const el = document.elementFromPoint?.(x, y)?.closest<HTMLElement>('[data-drop-doctor]')
    if (!el) return null
    const doctorId = Number(el.dataset.dropDoctor)
    const at = el.dataset.dropAt
    const minutes = at ? minutesOf(at) : minutesOf(a.startAt)
    const same = doctorId === a.doctorId && minutes === minutesOf(a.startAt)
    const allowed = !same && canEditDoctor(me, doctorId) && new Date(slotInstant(date, minutes)) > new Date()
    const time = timeOf(slotInstant(date, minutes))
    return {
      key: at ? freeDropKey(doctorId, at) : doctorDropKey(doctorId), doctorId, minutes, allowed,
      label: !allowed ? (same ? 'Здесь и стоит' : 'Сюда нельзя') : doctorId === a.doctorId ? `На ${time}` : `${nameOf(doctorId)}, ${time}`,
    }
  }

  const cancel = () => {
    press.current = null
    setDrag(null)
  }

  // Esc во время перетаскивания — приём остаётся где был
  const active = drag != null
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { dragged.current = true; cancel() } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active])

  const bind = (a: Appointment): ListDragBind => ({
    onPointerDown: (e) => {
      // Прошлое перетаскивание кончилось без click (отпустили за окном) — это нажатие снова обычное
      dragged.current = false
      if (!enabled || e.button !== 0 || e.pointerType === 'touch') return
      press.current = { appointment: a, pointerId: e.pointerId, x: e.clientX, y: e.clientY, dragging: false }
    },
    onPointerMove: (e) => {
      const p = press.current
      if (!p || p.pointerId !== e.pointerId) return
      if (!p.dragging) {
        if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < THRESHOLD) return
        p.dragging = true
        // Захват — только когда уже тащат: обычное нажатие должно дойти до кнопки строки (карточка приёма)
        e.currentTarget.setPointerCapture?.(e.pointerId)
        // Браузер успел начать выделять текст от нажатия — тащим приём, а не выделение
        window.getSelection?.()?.removeAllRanges()
      }
      setDrag({ appointment: p.appointment, target: targetAt(p.appointment, e.clientX, e.clientY), x: e.clientX, y: e.clientY })
      const box = columns.current?.getBoundingClientRect()
      if (columns.current && box && box.width > 0) {
        if (e.clientX < box.left + EDGE) columns.current.scrollLeft -= 12
        else if (e.clientX > box.right - EDGE) columns.current.scrollLeft += 12
      }
    },
    onPointerUp: (e) => {
      const p = press.current
      if (!p || p.pointerId !== e.pointerId) return
      press.current = null
      if (!p.dragging) return
      dragged.current = true
      const target = targetAt(p.appointment, e.clientX, e.clientY)
      setDrag(null)
      if (target?.allowed) run({ appointment: p.appointment, date, minutes: target.minutes, doctorId: target.doctorId }, false)
    },
    onPointerCancel: cancel,
    // Отпустили после перетаскивания — click по строке не открывает карточку
    onClickCapture: (e) => {
      if (!dragged.current) return
      dragged.current = false
      e.stopPropagation()
      e.preventDefault()
    },
  })

  // Подпись у курсора: куда встанет («Дастан, 10:00») или почему нельзя
  const chip = drag && (
    <div className={`list-drag-chip${drag.target?.allowed ? ' ok' : ''}`} aria-hidden="true" style={{ left: drag.x + 14, top: drag.y + 14 }}>
      {drag.target?.label ?? `${timeOf(drag.appointment.startAt)} ${drag.appointment.patient.fullName}`}
    </div>
  )
  const movingId = drag?.appointment.id ?? pendingId
  return { enabled, bind, target: drag?.target ?? null, dragging: drag != null, movingId, notice, chip }
}
