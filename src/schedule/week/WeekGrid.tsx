import { Fragment, useEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react'

import type { Schemas } from '../../api/client'
import { canEditDoctor, isAssistant, seesMoneyOf } from '../../lib/roles'
import { ApptBadges } from '../ApptBadges'
import { MAX_BADGES, narrowAppt } from '../badges'
import { useApptHover } from '../useApptHover'
import { CancelledList } from '../CancelledList'
import { ChairTimeBands } from '../ChairTimeBands'
import { colleagueTimeOf } from '../chairTime'
import { addDays, dateOf, dayMinutes, dayTitle, minutesOf, timeOf } from '../../lib/time'
import { apptSpan, DAY, fromYesterday, hourLabel, offSpans, touchesDay, untilTomorrow, workSpans } from '../workSpans'
import { blockHeight, hhmm, PAD, PX, roomOf, useFitToWindow, useNowMinutes } from '../gridScale'
import { serviceLabel } from '../lineLabel'
import { isShaky, usePaintOf } from '../paint'
import { statusOf } from '../status'
import { useDrag } from './useDrag'
import { useMove, type Move } from './useMove'
import { useWeekAppointments, useWeekSlots } from './useWeek'
import { canDrag, dayLabel, durationOf, SNAP, weekDays, weekHours } from './weekModel'
import './week.css'
import { Loading } from '../../layout/Loading'

type Me = Schemas['BookingViewsMe']
type Appointment = Schemas['AppointmentView']
type Slots = Schemas['SlotsView']

/**
 * Что сказать после переноса: удачно — тихо (status), отказ сервера — заметно (alert).
 * @param undo перенести обратно — на прежние день и время (перетащили случайно)
 */
type Notice = { tone: 'ok' | 'error'; text: string; undo?: Move }

/**
 * «Неделя» на компьютере: семь дней одного врача колонками (пн–вс) по его рабочим часам. Нажать на
 * приём — его карточка; на пустое место — «Новая запись» на этот день и время; заголовок дня — «День».
 * Приём впереди можно перетащить мышью на другой день и время (шаг 15 минут) — без подтверждения,
 * но решает сервер: занято — блок вернётся на место с ответом сервера. С клавиатуры — «Перенести» в карточке.
 * Меню быстрых действий (QuickMenu — то же, что в «Дне»): «⋯» у записи и правая кнопка мыши (2026-12-09).
 */
export function WeekGrid({ me, doctorId, monday, today, selectedId, onOpen, onQuick, onNew, onOpenDay }: {
  me: Me
  doctorId: number
  /** Понедельник недели 'YYYY-MM-DD'. */
  monday: string
  today: string
  selectedId?: number
  onOpen: (a: Appointment) => void
  /** Меню быстрых действий (QuickMenu) у точки: «⋯» — под кнопкой, правая кнопка — где нажали */
  onQuick?: (a: Appointment, at: { x: number; y: number }) => void
  onNew: (date: string, minutes: number) => void
  onOpenDay: (date: string) => void
}) {
  const days = weekDays(monday)
  const week = useWeekAppointments(monday, doctorId)
  const slots = useWeekSlots(monday, doctorId).map((q) => q.data)
  const list = (week.data ?? []).filter((a) => a.status !== 'CANCELLED')
  const { from, to, limit } = weekHours(slots, list, me.clinic, days)
  const height = (to - from) * PX + PAD * 2
  const y = (minutes: number) => PAD + (Math.min(Math.max(minutes, from), to) - from) * PX
  const nowMinutes = useNowMinutes()
  const editable = canEditDoctor(me, doctorId)
  const hover = useApptHover(me, (id) => (me.doctors ?? []).find((d) => d.id === id)?.fullName ?? '')
  // «Чем красить запись» — тот же выбор, что у «Дня»; цвет врача — по списку клиники, как в шапке колонки
  const { paintOf } = usePaintOf((me.doctors ?? []).filter((d) => d.active !== false && (!isAssistant(me) || me.assistantOf!.includes(d.id))))

  const grid = useRef<HTMLDivElement>(null)
  const columns = useRef<(HTMLElement | null)[]>([])
  const [notice, setNotice] = useState<Notice | null>(null)
  const move = useMove(monday, doctorId)
  const { ghost, handlers, consumeDrag } = useDrag({
    days, from, to, columns, scroller: grid,
    onDrop: (m) => {
      setNotice(null)
      // Откуда тащили — чтобы «Вернуть как было» одним нажатием, если перетащили случайно
      const was = m.appointment.startAt
      move.mutate(m, {
        onSuccess: (a) => setNotice({
          tone: 'ok',
          text: `Перенесено: ${dayTitle(m.date)}, ${timeOf(a.startAt)} (было: ${dayTitle(dateOf(was))}, ${timeOf(was)}) — напомните пациенту заново`,
          undo: { appointment: a, date: dateOf(was), minutes: minutesOf(was) },
        }),
        onError: (e) => setNotice({ tone: 'error', text: `Не перенесли: ${e.message}` }),
      })
    },
  })

  // Сетка — до низа окна, как у «Дня»; открыли неделю — к «сейчас» или к первому приёму (один раз на неделю)
  useFitToWindow(grid, `${monday}|${doctorId}`)
  const scrolledFor = useRef<string | null>(null)
  useEffect(() => {
    if (week.isPending || !grid.current || scrolledFor.current === monday) return
    scrolledFor.current = monday
    const first = list.length ? Math.min(...list.map((a) => minutesOf(a.startAt))) : null
    const target = days.includes(today) ? nowMinutes : first
    if (target != null) grid.current.scrollTop = Math.max(0, y(target) - 80)
  })

  /** Пустое место в колонке → «Новая запись» на это время, вниз до 15 минут. */
  const pick = (date: string) => (e: MouseEvent<HTMLDivElement>) => {
    if (!editable || (e.target as HTMLElement).closest('.appt, .grid-free')) return
    const minutes = from + Math.floor((e.clientY - e.currentTarget.getBoundingClientRect().top - PAD) / PX / SNAP) * SNAP
    const at = Math.min(Math.max(minutes, from), to - SNAP)
    // После полуночи (сетка продлена) — это уже следующий день
    if (at >= DAY) onNew(addDays(date, 1), at - DAY)
    else onNew(date, at)
  }

  const hours = Array.from({ length: Math.ceil((to - from) / 60) }, (_, i) => from + i * 60)
  const showNow = days.includes(today) && nowMinutes >= from && nowMinutes <= to

  return (
    <div className="week">
      {/* Что здесь можно делать — словами (чья неделя и сколько записей — в шапке над чипами) */}
      <p className="week-caption hint">
        Неделя одного врача. Нажмите на день — откроется весь день{editable ? '; на свободное время — новая запись; приём можно перетащить мышью на другое время' : ' (только просмотр)'}
      </p>
      {notice && (
        <p className={`week-notice ${notice.tone}`} role={notice.tone === 'error' ? 'alert' : 'status'}>
          {notice.text}
          {notice.undo && (
            <button type="button" className="link week-undo" disabled={move.isPending} onClick={() => {
              const back = notice.undo!
              setNotice(null)
              move.mutate(back, {
                onSuccess: (a) => setNotice({ tone: 'ok', text: `Вернули как было: ${dayTitle(back.date)}, ${timeOf(a.startAt)}` }),
                onError: (e) => setNotice({ tone: 'error', text: `Не вернули: ${e.message}` }),
              })
            }}>↩ Вернуть как было</button>
          )}
        </p>
      )}
      {week.error && <p className="error" role="alert">{week.error.message}</p>}
      <div ref={grid} className={`grid week-grid${ghost ? ' dragging' : ''}`}
        style={{ gridTemplateColumns: '56px repeat(7, minmax(104px, 1fr))' } as CSSProperties}>
        <div className="grid-corner" />
        {days.map((date, i) => {
          const { weekday, day } = dayLabel(date)
          const count = list.filter((a) => a.startAt && dateOf(a.startAt) === date).length
          return (
            <button key={date} type="button" className={`grid-head week-head${date === today ? ' today' : ''}${isOff(slots[i]) ? ' off' : ''}`}
              aria-label={`${dayTitle(date)}: открыть день`} onClick={() => onOpenDay(date)}>
              <span className="week-head-day">{weekday} <b className="num">{day}</b></span>
              <span className="week-head-count hint">{count ? `${count} зап.` : isOff(slots[i]) ? 'выходной' : 'нет записей'}</span>
            </button>
          )
        })}
        <div className="grid-times" style={{ height }}>
          {hours.filter((m) => !showNow || Math.abs(m - nowMinutes) > 15).map((m) => (
            <span key={m} className={`num${m === DAY ? ' grid-midnight-time' : ''}`} style={{ top: y(m) }}>
              {hourLabel(m)}{m === DAY && <small>след. день</small>}
            </span>
          ))}
          {showNow && <span className="now-label num" style={{ top: y(nowMinutes) }}>{hhmm(nowMinutes)}</span>}
        </div>
        {days.map((date, i) => {
          const sl = slots[i]
          // Приёмы дня и хвост вчерашнего через полночь (ночная смена). Сетка продлена после полуночи —
          // вчерашний приём целиком в своей колонке, здесь его продолжение не рисуем
          const own = list.filter((a) => touchesDay(a, date) && !(limit > DAY && fromYesterday(a, date)))
          const past = date < today ? height : date === today && showNow ? y(nowMinutes) : 0
          // До следующего приёма дня: короткий приём — карточкой на 30 минут, но не поверх следующего (как в «Дне»)
          const room = roomOf(own.map((a) => ({ id: a.id, start: apptSpan(a, date, limit)[0] })), to)
          return (
            <div key={date} ref={(el) => { columns.current[i] = el }} role="group" aria-label={dayTitle(date)}
              className={`grid-col week-col${isOff(sl) ? ' off' : ''}`} style={{ height }} onClick={pick(date)}
              title={editable ? 'Нажмите на свободное время — новая запись' : 'Расписание коллеги — только просмотр'}>
              {hours.map((m) => <div key={m} className="grid-hour" style={{ top: y(m) }} />)}
              {to > DAY && <div className="grid-midnight" style={{ top: y(DAY) }} aria-hidden="true" />}
              {past > 0 && <div className="grid-past" style={{ height: past }} />}
              <Hours slots={sl} date={date} from={from} to={to} height={height} y={y} />
              {editable && date >= today && sl?.workingDay && (sl.free ?? []).map((w) => {
                const start = Math.max(dayMinutes(w.start, date), date === today ? nowMinutes : 0, from)
                const end = Math.min(dayMinutes(w.end, date), to)
                if (end - start < 30) return null
                const text = `${hhmm(start)}–${hhmm(end)}`
                return (
                  <button key={w.start} type="button" className="grid-free week-free" style={{ top: y(start) + 2, height: (end - start) * PX - 4 }}
                    aria-label={`${dayTitle(date)}: свободно с ${text.replace('–', ' до ')}, записать`} onClick={() => onNew(date, Math.ceil(start / 5) * 5)}>
                    <span className="grid-free-text">Свободно <span className="num">{text}</span></span>
                  </button>
                )
              })}
              <ChairTimeBands slots={sl} date={date} y={y} from={from} to={to} appointments={own} />
              {date === today && showNow && <div className="grid-now" style={{ top: y(nowMinutes) }} />}
              {own.map((a) => (
                <Block key={a.id} a={a} date={date} limit={limit} room={room.get(a.id) ?? 0} me={me} y={y} selected={selectedId === a.id} hover={hover.bind(a)} paint={paintOf(a)}
                  chair={colleagueTimeOf(a, sl?.chairTime)}
                  moving={ghost?.appointment.id === a.id || (move.isPending && move.variables?.appointment.id === a.id)}
                  drag={canDrag(a, me) && !fromYesterday(a, date) ? handlers(a) : undefined}
                  onClick={() => { if (!consumeDrag()) onOpen(a) }} onQuick={onQuick} />
              ))}
              {ghost?.day === i && <GhostBlock ghost={ghost} y={y} />}
            </div>
          )
        })}
      </div>
      {!ghost && hover.card}
      <CancelledList items={(week.data ?? []).filter((a) => a.status === 'CANCELLED' && !fromYesterday(a, monday))} onOpen={onOpen} selectedId={selectedId} withDate />
      {week.isPending && <Loading text="Загрузка недели…" />}
    </div>
  )
}

function isOff(sl: Slots | undefined): boolean {
  return Boolean(sl && !sl.workingDay)
}

/** Нерабочее: выходной целиком, до начала и после конца рабочего дня, перерывы. */
function Hours({ slots: sl, date, from, to, height, y }: {
  slots: Slots | undefined; date: string; from: number; to: number; height: number; y: (m: number) => number
}) {
  if (!sl) return null
  if (!sl.workingDay) {
    return <div className="grid-off" style={{ top: 0, height }}><span>{sl.dayOff ? `${sl.dayOff.emoji ?? ''} ${sl.dayOff.title ?? ''}` : 'Выходной'}</span></div>
  }
  // Нерабочее до начала, после конца и между утром ночной смены и новой сменой
  return (
    <>
      {offSpans(workSpans(sl, date), from, to).map(([s, e]) => (
        <div key={`off-${s}`} className="grid-off" style={{ top: s <= from ? 0 : y(s), height: (e >= to ? height : y(e)) - (s <= from ? 0 : y(s)) }} />
      ))}
      {(sl.breaks ?? []).map((b) => (
        <div key={b.start} className="grid-break" style={{ top: y(dayMinutes(b.start!, date)), height: Math.max(y(dayMinutes(b.end!, date)) - y(dayMinutes(b.start!, date)), 14) }}
          title={`${timeOf(b.start!)}–${timeOf(b.end!)} ${b.title ?? ''}`}>
          <span>{b.emoji}</span>
        </div>
      ))}
    </>
  )
}

/** Ниже этой высоты блок недели — одной строкой (приём на 15–20 минут вплотную к следующему). */
const WEEK_SHORT = 40

/** Приём в колонке дня: заливка статуса, время и имя; можно тащить — курсор «рука». */
function Block({ a, date, limit, room, me, y, selected, moving, drag, hover, onClick, onQuick, chair, paint }: {
  a: Appointment
  /** «Красить по врачу / услуге»: цвет заливки (schedule/paint.ts); по статусу — undefined */
  paint?: string
  /** Докуда видно приём в своём дне: 1440 — полночь, больше — сетка продлена после полуночи. */
  limit: number
  /** Минут от начала приёма до следующего в этот день (roomOf). */
  room: number
  /** Часы коллеги по креслу, в которые попал приём (colleagueTimeOf), — значок 🪑 */
  chair?: Schemas['SlotsViewChairTime']
  /** День колонки: приём через полночь виден в обоих днях, каждый раз — своей частью. */
  date: string
  /** Всплывающая карточка при наведении (useApptHover); нажатие прячет её и начинает перетаскивание. */
  hover: ReturnType<ReturnType<typeof useApptHover>['bind']>
  me: Me
  y: (m: number) => number
  selected: boolean
  moving: boolean
  drag?: ReturnType<ReturnType<typeof useDrag>['handlers']>
  onClick: () => void
  onQuick?: (a: Appointment, at: { x: number; y: number }) => void
}) {
  const s = statusOf(a)
  const [start, end] = apptSpan(a, date, limit)
  const carried = fromYesterday(a, date)
  const continues = untilTomorrow(a, date, limit)
  // Карточка как в «Дне»: не ниже приёма на 30 минут (время и статус, имя, услуга), если до следующего есть место
  const h = blockHeight(end - start, room, carried || continues)
  const short = h < WEEK_SHORT
  const range = `${timeOf(a.startAt)}–${timeOf(a.endAt)}`
  return (
    <Fragment>
    <button type="button" {...drag} {...hover} onClick={onClick}
      onPointerDown={(e) => { hover.onPointerDown(); drag?.onPointerDown(e) }}
      onContextMenu={onQuick ? (e) => { e.preventDefault(); e.stopPropagation(); onQuick(a, { x: e.clientX, y: e.clientY }) } : undefined}
      className={`appt s-${s.kind}${short ? ' short' : ''}${selected ? ' active' : ''}${drag ? ' can-drag' : ''}${moving ? ' moving' : ''}${carried ? ' carried' : ''}${continues ? ' continues' : ''}${a.unscheduled ? ' walked' : ''}${isShaky(a) ? ' shaky' : ''}${paint ? ' painted' : ''}`}
      style={paint ? { top: y(start), height: h, '--paint': paint } as CSSProperties : { top: y(start), height: h }} aria-label={`${carried ? 'со вчера ' : ''}${range}, ${a.patient.fullName}: ${s.label}`}
      title={drag ? 'Перетащите мышью на другое время или день' : canEditPast(a, me) ? 'Прошедший приём не переносят' : undefined}>
      <span className="appt-time num">
        {carried && <span className="appt-carried">со вчера </span>}
        {continues ? <>{timeOf(a.startAt)} <span className="appt-cut">→ до {timeOf(a.endAt)}</span></> : short ? timeOf(a.startAt) : range}
      </span>
      <span className="appt-name">{a.patient.fullName}</span>
      <ApptBadges appointment={a} money={seesMoneyOf(me, a.doctorId)} chair={chair} max={narrowAppt(a) ? 1 : MAX_BADGES} />
      {short && <span className="ico" aria-hidden="true">{s.icon}</span>}
      {!short && <span className="appt-state"><span className="ico" aria-hidden="true">{s.icon}</span> {s.label}</span>}
      {!short && a.serviceName && <span className="appt-sub"><span className="appt-note">{serviceLabel(a)}</span></span>}
    </button>
    {/* «⋯» — как в «Дне» (DayAppt): соседом блока (кнопка в кнопке недопустима), в правом нижнем углу */}
    {onQuick && (
      <button type="button" className="appt-more" style={{ top: y(start) + h - 24 }} aria-label="Быстрые действия с записью"
        title="Действия" onClick={(e) => {
          // Колонка недели по нажатию открывает новую запись — до неё нажатие не доходит
          e.stopPropagation()
          const r = e.currentTarget.getBoundingClientRect()
          onQuick(a, { x: r.left, y: r.bottom + 4 })
        }}>⋯</button>
    )}
    </Fragment>
  )
}

function canEditPast(a: Appointment, me: Me): boolean {
  return canEditDoctor(me, a.doctorId) && a.startAt != null && new Date(a.startAt) <= new Date()
}

/** Тень на месте, куда встанет приём: время словом; нельзя (прошлое) — красная рамка. */
export function GhostBlock({ ghost, y }: { ghost: NonNullable<ReturnType<typeof useDrag>['ghost']>; y: (m: number) => number }) {
  const duration = durationOf(ghost.appointment)
  return (
    <div className={`week-ghost${ghost.allowed ? '' : ' blocked'}`} style={{ top: y(ghost.minutes), height: Math.max(duration * PX - 2, 22) }}
      aria-hidden="true">
      <span className="num">{hhmm(ghost.minutes)}–{hhmm((ghost.minutes + duration) % DAY)}</span>
    </div>
  )
}
