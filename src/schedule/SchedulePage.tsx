import { useQueries, useQuery } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { useTaskSummary } from '../tasks/api'
import { openSub } from '../lib/sub'

import { api, unwrap, type Schemas } from '../api/client'
import { openClinic, type Page } from '../lib/route'
import { addDays, dateOf, dayMinutes, dayTitle, emptyDayText, minutesOf, minutesOfTime, somText, timeOf, todayIn, weekLabel, weekStart, ZONE } from '../lib/time'
import { EmptyState } from '../layout/EmptyState'
import { Loading } from '../layout/Loading'
import { MedicalRecord } from '../medical/MedicalRecord'
import { AppointmentPanel } from './AppointmentPanel'
import { BadgesLegend } from './ApptBadges'
import { DayAppt } from './DayAppt'
import { DayList } from './DayList'
import { CancelledList } from './CancelledList'
import { ChairTimeBands } from './ChairTimeBands'
import { DaySummary } from './DaySummary'
import { ListAside } from './ListAside'
import { freeMinutes } from './free'
import { DateInput } from '../layout/DateInput'
import { useFreeDays } from '../lib/freeDays'
import { useMedia } from '../lib/useMedia'
import { DoctorPicker } from './DoctorPicker'
import { PhoneBell } from './PhoneBell'
import { DoctorOrderDialog } from './DoctorOrderDialog'
import { orderDoctors, useDoctorOrder } from './doctorOrder'
import { useHiddenDoctors, visibleDoctors } from './doctorVisibility'
import { OffDaysHint } from './OffDaysHint'
import './doctorChips.css'
import { colorOf as doctorColor, initials, specialtyOf } from '../lib/avatars'
import { NewAppointmentPanel, type Slot } from './NewAppointmentPanel'
import { BookedToast, NoteToast } from './BookedToast'
import { CallbacksDialog, CallbacksLine } from './Callbacks'
import { callbacksOn } from './callbacksModel'
import { useLeads, type Lead } from '../patients/leadsApi'
import { itemOf } from '../lib/route'
import { QuickMenu } from './QuickMenu'
import { DoctorCalendar } from './DoctorCalendar'
import { PaintSwitch } from './PaintSwitch'
import { usePaintOf } from './paint'
import { apptSpan, DAY, fromYesterday, gridRange, hourLabel, offSpans, slotsHoursText, workSpans } from './workSpans'
import { statusOf } from './status'
import { PAD, PX, roomOf, useFitToWindow, useNowMinutes } from './gridScale'
import { readMode, saveMode, type Mode } from './viewMode'
import { useToolbarFit } from './useToolbarFit'
import { useWeekAppointments } from './week/useWeek'
import { GhostBlock, WeekGrid } from './week/WeekGrid'
import { canDrag } from './week/weekModel'
import { useDayDrag } from './useDayDrag'
import { useEarnings } from '../earnings/earnings'
import { canEditDoctor, isAssistant, myDoctorDefault, seesMoneyOf, seesToPay, seesAllMoney } from '../lib/roles'
import { HelpHint } from '../help/HelpHint'
import { Icon } from '../layout/Icon'
import { useApptHover } from './useApptHover'
import { ChairBadge } from '../team/ChairBadge'
import { useChairs } from '../team/chairs'
import { MonthGrid } from './month/MonthGrid'
import { addMonths, monthTitle } from './month/monthModel'
import { useMonthData } from './month/useMonth'
import { ReviewAsksChip, ReviewAsksDialog } from './AskReview'
import { useReviewAsks } from './reviewLinks'
import { FreeWindowsDialog, FreeWindowsHint } from './FreeWindows'
import { useFreeWindows } from './windowsModel'
import { BirthdaysChip, BirthdaysDialog } from '../patients/Birthdays'
import { useBirthdays } from '../patients/birthdaysModel'

type Me = Schemas['BookingViewsMe']
type Appointment = Schemas['AppointmentView']

/** Расписание само перечитывается раз в минуту: кто-то записал с телефона — видно без F5. */
const REFRESH_MS = 60_000

type Side = { kind: 'appointment'; id: number; fallback?: Appointment; intent?: 'move' | 'pay' } | { kind: 'new'; slot: Slot; patient?: Schemas['PatientView']; contact?: SharedContact; leadId?: number } | null

/** Имя и номер контакта, присланного боту (кнопка «📅 Записать», ?contact=токен). */
export type SharedContact = Schemas['SharedContactsContact']

/** Узкий экран (телефон): там «День» списком, а не сетка колонок. */
function isNarrow(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 760px)').matches
}

/** До стольких врачей на компьютере — ряд чипов; больше — одна кнопка «Врачи: 4 из 10 ▾» (DoctorPicker). */
const MAX_CHIPS = 6

/** «День», «Список», «Неделя» или «Месяц» — запоминается на устройстве (viewMode.ts). */
function useMode(): [Mode, (mode: Mode) => void] {
  const [mode, setMode] = useState<Mode>(readMode)
  const change = (next: Mode) => {
    setMode(next)
    saveMode(next)
  }
  return [mode, change]
}

/** Ширина экрана меняется (повернули телефон, сузили окно) — перерисовать. */
function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(isNarrow)
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const query = window.matchMedia('(max-width: 760px)')
    const onChange = () => setNarrow(query.matches)
    query.addEventListener?.('change', onChange)
    return () => query.removeEventListener?.('change', onChange)
  }, [])
  return narrow
}

/**
 * «Расписание»: день всех врачей колонками, как настольный календарь. Нажать на приём — карточка
 * справа с действиями; на пустое место — «Новая запись» на это время. Расписание остаётся на экране.
 */
/** Сводка дня справа открыта или скрыта — на этом устройстве (не персональные данные). */
const SUMMARY_KEY = 'crm.daySummary'

/** Выбор «Чьё расписание» на компьютере (2026-11-25: .v2 — после смены умолчания на своего врача) */
export const VIEW_KEY = 'crm.schedule.view.v2'

export function SchedulePage({ me, bookPatient = null, bookContact = null, bookPreset, bookLeadId, onBookingShown, onNavigate, onOpenEarnings, initialDate, initialDoctor, openAppointment, onOpenPatient }: {
  /** Кнопка бота «приёмы коллеги» (?doctor=ID): сразу этот врач. */
  initialDoctor?: number
  me: Me
  /** Имя пациента в карточке приёма → его карточка в «Пациентах». */
  onOpenPatient?: (patientId: number) => void
  /** Кнопка бота: «Открыть завтра» — сразу этот день; «Открыть приём» — его день и карточка. */
  initialDate?: string
  openAppointment?: Appointment
  /** Переход в другой раздел из полосы «Сегодня» (касса, склад). */
  onNavigate?: (page: Page) => void
  /** «Мой заработок» врача → «Касса → Мой заработок». */
  onOpenEarnings?: () => void
  /** Пришли из «Пациентов» по «Записать»: сразу «Новая запись» на этого пациента. */
  bookPatient?: Schemas['PatientView'] | null
  /** Кнопка бота «📅 Записать» под присланным контактом: «Новая запись» с его именем и номером. */
  bookContact?: SharedContact | null
  /** Вместе с bookPatient: врач, услуга и длительность (из «Позвать снова → Отменили»); день и время — из
   * черновика помощника в боте (?assist=…; open — открыть «Новую запись» и без пациента) */
  bookPreset?: { doctorId?: number; serviceId?: number; duration?: number; date?: string; minutes?: number; open?: boolean }
  /** «Записать» из «Пациенты → Обращения»: после записи обращение станет «Записан» (fromLeadId) */
  bookLeadId?: number
  onBookingShown?: () => void
}) {
  const today = todayIn()
  const [date, setDate] = useState(() => (openAppointment?.startAt
    ? new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(new Date(openAppointment.startAt)) : initialDate ?? today))
  // Медкарта пациента во всю рабочую область — открыта с приёма; «Назад» вернёт к этому приёму
  const [medical, setMedical] = useState<{ patient: Schemas['PatientView']; from: number; tab?: 'anamnesis' } | null>(null)
  const [side, setSide] = useState<Side>(() => {
    if (openAppointment) return { kind: 'appointment', id: openAppointment.id, fallback: openAppointment }
    // Врач отменённой записи (если к нему можно записать), иначе — свой
    const doctor = (me.doctors ?? []).find((d) => d.id === bookPreset?.doctorId && d.active !== false && canEditDoctor(me, d.id))
      ?? (me.doctors ?? []).find((d) => d.id === me.doctorId && d.active !== false)
      ?? (me.doctors ?? []).find((d) => d.active !== false && canEditDoctor(me, d.id))
    if (!doctor || (!bookPatient && !bookContact && !bookPreset?.open)) return null
    // Время — только из черновика помощника (его выбрали в боте); иначе сетка свободного покажет, что есть
    // Врач не задан пресетом — по умолчанию (soft): выбран пациент — станет его лечащий врач
    // «Записать» из «Пациентов» (plan): план согласован или в работе — услуга и врач следующего этапа (QA 2026-11-24)
    const slot = { doctorId: doctor.id, date: bookPreset?.date ?? today, minutes: bookPreset?.minutes ?? null, duration: bookPreset?.duration, serviceId: bookPreset?.serviceId,
      soft: bookPreset?.doctorId == null, plan: bookPatient != null }
    if (bookPatient) return { kind: 'new', patient: bookPatient, slot, leadId: bookLeadId }
    return bookContact ? { kind: 'new', contact: bookContact, slot, leadId: bookLeadId } : { kind: 'new', slot }
  })
  // Пациента для записи взяли — забыть, чтобы при следующем заходе «Расписание» открылось как обычно
  useEffect(() => {
    if (bookPatient) onBookingShown?.()
  }, [bookPatient, onBookingShown])
  const close = useCallback(() => setSide(null), [])
  // «Записано: … — Открыть» после новой записи (форма закрыта, сетка на виду)
  const [booked, setBooked] = useState<Appointment | null>(null)
  const hideBooked = useCallback(() => setBooked(null), [])
  // «Не записался» в «Новой записи» — тост «Сохранено: перезвонить завтра»
  const [note, setNote] = useState<string | null>(null)
  const hideNote = useCallback(() => setNote(null), [])
  // «📞 Перезвонить» (2026-11-30, вместо «Пациенты → Обращения»): кому перезвонить в этот день — строкой внизу дня.
  // Ассистенту обращений нет (сервер — 403); врачу сервер отдаёт только его обращения
  const leads = useLeads(!isAssistant(me))
  const calls = callbacksOn(leads.data ?? [], date, today)
  const [callsOpen, setCallsOpen] = useState(false)
  // #/schedule/calls — кнопка «Открыть» под «📞 Пора перезвонить» и старая закладка «Пациенты → Обращения»: сегодня и
  // список открыт; адрес — обратно на #/schedule (обновление страницы список снова не откроет)
  useEffect(() => {
    const check = () => {
      if (itemOf('schedule') !== 'calls') return
      window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}#/schedule`)
      setDate(todayIn())
      setCallsOpen(true)
    }
    check()
    window.addEventListener('hashchange', check)
    return () => window.removeEventListener('hashchange', check)
  }, [])
  // Ассистент видит только своих врачей (V68): чужие расписания ему не нужны
  const clinicDoctors = (me.doctors ?? []).filter((d) => d.active !== false && (!isAssistant(me) || me.assistantOf!.includes(d.id)))
  // Порядок колонок, чипов и выбора врача: свой на устройстве (окно «Порядок врачей»), а если его нет —
  // свой врач первым: третьему врачу на телефоне не листать вбок до своей колонки
  const [doctorOrder, setDoctorOrder] = useDoctorOrder()
  const [ordering, setOrdering] = useState(false)
  const doctors = orderDoctors(clinicDoctors, doctorOrder, me.doctorId)
  // Цвет врача — по списку клиники, не по порядку на экране: поменяли порядок — цвета не перепутались
  const colorOf = (d: (typeof doctors)[number]) => doctorColor(clinicDoctors, d.id)
  // «Чем красить запись»: статус (по умолчанию), врач или раздел услуги — выбор на устройстве (schedule/paint.ts)
  const { paintOf } = usePaintOf(clinicDoctors)
  // Мини-календарь врача: шапка колонки (компьютер — окно под ней) или кнопка 📅 у выбора врача (телефон — лист снизу)
  const [calendar, setCalendar] = useState<{ id: number; anchor: DOMRect | null } | null>(null)
  const calendarDoctor = calendar ? doctors.find((d) => d.id === calendar.id) : undefined
  // Чьё расписание: все врачи колонками или один. По умолчанию врач (и ассистент одного врача) видит своё — на телефоне
  // и на компьютере (владелец 2026-11-25: «по дефолту — по врачу авторизованному»). На компьютере свой выбор
  // («Все врачи» или другой врач) запоминается на устройстве — только id врача, не личные данные; ключ .v2 — прежние
  // выборы (до смены умолчания) не действуют. Телефон — как в прежнем приложении: каждый раз свой день
  const [view, setViewState] = useState<number | 'all'>(() => {
    if (initialDoctor && doctors.some((d) => d.id === initialDoctor)) return initialDoctor
    const mine = myDoctorDefault(me, doctors.map((d) => d.id))
    if (isNarrow() && mine != null) return mine
    if (isNarrow() && isAssistant(me) && doctors[0]) return doctors[0].id
    try {
      const saved = localStorage.getItem(VIEW_KEY)
      if (saved === 'all') return 'all'
      if (saved && doctors.some((d) => String(d.id) === saved)) return Number(saved)
    } catch {
      // приватный режим
    }
    if (mine != null) return mine
    // Админ без кресла: компьютер — все врачи, телефон — первый врач списком
    if (!isNarrow()) return 'all'
    return doctors[0]?.id ?? 'all'
  })
  const setView = (next: number | 'all') => {
    setViewState(next)
    try {
      localStorage.setItem(VIEW_KEY, String(next))
    } catch {
      // приватный режим
    }
  }
  // Кто колонкой в «Все врачи»: без скрытых в окне «Врачи в расписании» (на этом устройстве) и без тех,
  // у кого сегодня выходной и нет приёмов (ниже, когда загружены часы). Один врач — всегда он, даже скрытый
  const [hiddenDoctors, setHiddenDoctors] = useHiddenDoctors()
  const visible = visibleDoctors(doctors, hiddenDoctors)
  // Календарь у стрелок: на расписании одного врача — его свободные дни зелёной точкой (месяц — какой открыт)
  const [calMonth, setCalMonth] = useState<string | null>(null)
  const freeDays = useFreeDays(typeof view === 'number' ? view : null, calMonth ?? '')
  // «показать» у подсказки «Выходной: …» — до смены дня: запоминаем день, на который нажали
  const [offShownFor, setOffShownFor] = useState<string | null>(null)
  const narrow = useNarrow()
  // Один врач на телефоне — «День» списком (лента дней, свободные окна)
  // Телефон — всегда «День» списком (как в прежнем приложении): один врач или «Все врачи» вместе
  // «Неделя» — только на компьютере (от 1024px) и всегда один врач: семь дней × несколько врачей
  // не читаются, а перетаскивание между врачами и днями сразу легко промахнуться. «Все врачи» → свой врач или первый
  const [mode, setMode] = useMode()
  // «Месяц» — и на компьютере, и на телефоне (на телефоне ячейка — число дня и число записей); врач — выбранный или все
  const monthMode = mode === 'month' && doctors.length > 0 && !narrow
  // «Список» на компьютере (2026-11-23, просьба владельца) — тот же «День» списком, что на телефоне: только записи, между ними
  // «свободно 10:00–11:30», без сетки по часам. Шапка расписания (дата, вид, «＋ Новая запись») — компьютерная
  const listMode = mode === 'list' && !narrow && doctors.length > 0
  // Выбрали день в «Месяце» или «Неделе» — открываем его «Списком» (владелец 2026-11-27); на телефоне «День» и так список
  const openDayList = (day: string) => { setDate(day); setMode(narrow ? 'day' : 'list') }
  // День берём без ночных хвостов со вчера — как список дня (DayList) на телефоне: тот же ключ кэша, один запрос на врача
  const listy = narrow || listMode
  const desktop = useMedia('(min-width: 1024px)')
  // Телефон — «День» списком (dayList ниже), «Недели» там нет
  const weekMode = mode === 'week' && desktop && !(narrow && !monthMode) && doctors.length > 0
  const weekDoctor = typeof view === 'number' && doctors.some((d) => d.id === view) ? view
    : (doctors.find((d) => d.id === me.doctorId) ?? doctors[0])?.id ?? null
  const monday = weekStart(date)
  const week = useWeekAppointments(monday, weekDoctor, weekMode)
  const month = date.slice(0, 7)
  // «Месяц» всех врачей считает записи всех, как заголовок дня, — скрытие касается только колонок «Дня»
  const monthData = useMonthData(month, (view === 'all' ? doctors : doctors.filter((d) => d.id === view)).map((d) => d.id), monthMode)
  const monthCount = monthData.appointments.filter((a) => a.status !== 'CANCELLED' && a.startAt && dateOf(a.startAt).startsWith(month)).length
  /** Другой месяц: сегодняшний день, если он в этом месяце, иначе 1-е число. */
  const goMonth = (m: string) => setDate(today.startsWith(m) ? today : `${m}-01`)

  const days = useQueries({
    queries: doctors.map((d) => ({
      // overnight — и приёмы со вчера, которые идут после полуночи (ночная смена): сетка рисует их хвост.
      // Свой ключ: «День» списком на телефоне берёт день без них (тот же префикс — действия обновляют оба).
      // Телефон — сетки нет, а «День» списком (DayList) просит день без хвостов: тот же запрос и ключ,
      // что у него, — один запрос на врача вместо двух
      queryKey: listy ? ['appointments', date, d.id] : ['appointments', date, d.id, 'overnight'],
      queryFn: () => unwrap(api.GET('/api/appointments', { params: { query: listy ? { date, doctorId: d.id } : { date, doctorId: d.id, overnight: true } } })),
      refetchInterval: REFRESH_MS,
      // В «Неделе» и «Месяце» дни не нужны: у них свой запрос на несколько дней
      enabled: !weekMode && !monthMode,
    })),
  })

  // Часы врача, перерывы и выходной — тот же ответ, что у «Дня» на телефоне (кэш общий)
  const slots = useQueries({
    queries: doctors.map((d) => ({
      queryKey: ['slots', date, d.id],
      queryFn: () => unwrap(api.GET('/api/slots', { params: { query: { date, doctorId: d.id } } })),
      staleTime: 60_000,
      // Свободные окна в сетке меняются вместе с приёмами — обновлять так же
      refetchInterval: REFRESH_MS,
      // Телефон: «Все врачи» тоже — по ним видно, у кого выходной (кэш общий с «Днём» списком, лишних запросов нет)
      enabled: !weekMode && !monthMode && (!listy || view === 'all'),
    })),
  })

  // Выходной врача — колонки нет: /api/slots говорит «не рабочий день», и приёмов у врача нет (с приёмом
  // колонка остаётся). Пока часы или приёмы не загружены — колонка есть: лучше лишняя, чем пропавший приём
  const dayOff = (d: (typeof doctors)[number]) => {
    const i = doctors.indexOf(d)
    const q = days[i]
    return slots[i]?.data?.workingDay === false && q?.isSuccess === true && !(q.data ?? []).some((a) => a.status !== 'CANCELLED')
  }
  const offToday = view === 'all' && !weekMode && !monthMode ? visible.filter(dayOff) : []
  // Выходной у всех — колонки остаются, как раньше («Выходной» в каждой): пустая сетка ничего не объяснит
  const offHidden = offToday.length < visible.length && offShownFor !== date ? offToday : []
  const shown = view === 'all' ? visible.filter((d) => !offHidden.includes(d)) : doctors.filter((d) => d.id === view)
  const dayList = listy && !monthMode && !weekMode && shown.length > 0 ? shown : null
  // «показано 4 из 10» — когда колонок «Все врачи» меньше, чем врачей (скрыты или выходной)
  const partial = view === 'all' && shown.length < doctors.length ? `показано ${shown.length} из ${doctors.length}` : null
  const offHint = <OffDaysHint doctors={offHidden} onShow={() => setOffShownFor(date)} />

  // Приёмы этого дня; вчерашние через полночь — только в сетке (их считает вчерашний день)
  const withCarried = days.flatMap((q) => q.data ?? [])
  const loaded = withCarried.filter((a) => !fromYesterday(a, date))
  const all = loaded.filter((a) => a.status !== 'CANCELLED')
  // Карточка — всегда свежая версия приёма: из кэша дня (после действий и автообновления), а приём,
  // перенесённый на другой день, — из ответа на действие (useAppointmentAction кладёт его в ['appointment', id])
  const openedId = side?.kind === 'appointment' ? side.id : null
  const lastAction = useQuery({
    queryKey: ['appointment', openedId],
    queryFn: () => unwrap(api.GET('/api/appointments/{id}', { params: { path: { id: openedId! } } })),
    enabled: false,
  })
  const selected = side?.kind === 'appointment'
    ? withCarried.find((a) => a.id === side.id) ?? week.data?.find((a) => a.id === side.id) ?? lastAction.data ?? side.fallback ?? null : null
  // Сетка — рабочие часы врачей на экране (а пока не загружены или все выходные — часы клиники), по
  // целым часам: без длинных пустых «хвостов» до полуночи. Приём раньше или позже — сетка растягивается до него
  // Рабочие отрезки — у ночной смены их два (00:00–08:00 и 18:00–24:00): сетка тогда на все сутки
  // Приём вечером через полночь (23:45–00:45) — сетка продлевается после 24:00 до его конца, не больше 4 часов (gridRange)
  const spans = shown.flatMap((d) => workSpans(slots[doctors.indexOf(d)]?.data, date))
  const { from, to, limit } = gridRange(spans,
    shown.flatMap((d) => days[doctors.indexOf(d)]?.data ?? []).filter((a) => a.status !== 'CANCELLED'), [date],
    [minutesOfTime(me.clinic?.workStart ?? '09:00'), minutesOfTime(me.clinic?.workEnd ?? '18:00')])
  const hours = Array.from({ length: Math.ceil((to - from) / 60) }, (_, i) => from + i * 60)
  const height = (to - from) * PX + PAD * 2
  // Линия «сейчас» — только у сегодняшнего дня и внутри сетки; выше неё день приглушён
  const nowMinutes = useNowMinutes()
  const nowTop = date === today && nowMinutes >= from && nowMinutes <= to ? PAD + (nowMinutes - from) * PX : null
  // Открыли день — сетка сама к «сейчас» (сегодня) или к первому приёму; один раз на день
  const grid = useRef<HTMLDivElement>(null)
  const scrolledFor = useRef<string | null>(null)
  const ready = days.length > 0 && days.every((q) => !q.isPending) && (dayList != null || slots.every((q) => !q.isPending))
  const firstTop = all.length ? PAD + (Math.min(...all.map((a) => minutesOf(a.startAt))) - from) * PX : null
  // Сетка — до низа окна, где бы она ни начиналась (напоминания, строка врачей сверху)
  useFitToWindow(grid, `${date}|${shown.length}|${weekMode ? 'week' : monthMode ? 'month' : 'day'}`)
  const toolbar = useRef<HTMLElement>(null)
  // «Неделя» или «Месяц» — сетки дня нет: вернулись на «День» — сетка новая (прокрутка с 00:00), снова к «сейчас»
  const gridShown = !weekMode && !monthMode
  useEffect(() => {
    if (!gridShown) { scrolledFor.current = null; return }
    if (!ready || !grid.current || scrolledFor.current === date) return
    scrolledFor.current = date
    const target = nowTop ?? firstTop
    if (target != null) grid.current.scrollTop = Math.max(0, target - 80)
  }, [gridShown, ready, date, nowTop, firstTop])
  // Перетаскивание приёма в сетке «Дня» мышью: другое время у того же врача или (в «Все врачи») к коллеге
  const gridColumns = useRef<(HTMLElement | null)[]>([])
  const dayDrag = useDayDrag({ me, date, doctors: shown, from, to, columns: gridColumns, scroller: grid })

  // Полоса «Сегодня»: что требует действия — одним рядом (DESIGN.md → Components)
  const seesMoney = seesAllMoney(me) || me.doctorId != null
  const toPay = useQuery({
    queryKey: ['to-pay'],
    queryFn: () => unwrap(api.GET('/api/appointments/to-pay')),
    enabled: seesToPay(me),
  })
  const supplies = useQuery({
    queryKey: ['supplies', null],
    queryFn: () => unwrap(api.GET('/api/supplies')),
    staleTime: 5 * 60_000,
  })
  const moneyScope = seesAllMoney(me) ? {} : { doctorId: me.doctorId ?? undefined }
  const revenue = useQuery({
    queryKey: ['revenue', date, date, seesAllMoney(me) ? null : me.doctorId],
    queryFn: () => unwrap(api.GET('/api/appointments/revenue', { params: { query: { from: date, to: date, ...moneyScope } } })),
    enabled: seesMoney,
  })
  // «Мой заработок» врача: компактно — чипом в полосе «Сегодня» или блоком в «Сводке дня»
  const earnings = useEarnings(me)
  const openEarnings = onOpenEarnings ?? (() => onNavigate?.('cash'))
  const requests = all.filter((a) => a.status === 'REQUESTED')
  const waiting = all.filter((a) => a.status === 'SCHEDULED' && statusOf(a).kind === 'wait')
  const low = (supplies.data ?? []).filter((x) => x.low).length
  // Мои просроченные задачи — «Пациенты → Задачи»
  const overdueTasks = useTaskSummary().data?.overdue ?? 0
  const tasksChip = (compact: boolean) => overdueTasks > 0 && (
    <button type="button" className="stat s-bad" onClick={() => openSub('patients', 'tasks')}
      aria-label={`Просроченные задачи: ${overdueTasks}`} title="Просроченные задачи — открыть «Задачи»">
      {compact ? <><b>{overdueTasks}</b> просрочено</> : <>Просроченные задачи: <b>{overdueTasks}</b></>}
    </button>
  )
  // «💬 Попросить отзыв у N пациентов» — пациенты без Telegram за сегодня и вчера (бот их не спросит); только на сегодняшнем дне
  const [reviewAsksOpen, setReviewAsksOpen] = useState(false)
  // Шаг 6Б: «🔔 Окна» — свободное время сегодня и завтра, в которое подходят пациенты из листа ожидания (подбирает сервер);
  // «🎂 Дни рождения» — регистратуре и руководителю, только на сегодняшнем дне
  const [windowsOpen, setWindowsOpen] = useState(false)
  const [birthdaysOpen, setBirthdaysOpen] = useState(false)
  const windowsDay = date === today || date === addDays(today, 1)
  const freeWindows = useFreeWindows(windowsDay).data ?? []
  const shownWindows = windowsDay ? freeWindows : []
  // Телефон («День» списком): окна этого дня у врачей на экране — пометкой «🔔 2 из листа» у свободного времени; плашки
  // «N окон» сверху на телефоне нет (владелец 2026-11-25). Компьютер — плашка «🔔 Окна» в строке над сеткой, как была
  const inlineWindows = shownWindows.filter((w) => dateOf(w.start) === date && (dayList ?? []).some((d) => d.id === w.doctorId))
  const greets = Boolean(me.reception || me.admin)
  const birthdayRows = useBirthdays(greets).data?.items
  const shownBirthdays = date === today && greets ? birthdayRows : undefined
  const reviewAsks = useReviewAsks(date === today).data?.length ?? 0
  // Не срочно — не в «Требует внимания» сверху (там «⭐ 4» читалось как оценка), а тихой строкой под расписанием
  const reviewLine = date === today && <ReviewAsksChip count={reviewAsks} onOpen={() => setReviewAsksOpen(true)} />
  const firstOf = (list: Appointment[]) => () => {
    const first = [...list].sort((a, b) => (a.startAt < b.startAt ? -1 : 1))[0]
    if (first) setSide({ kind: 'appointment', id: first.id })
  }

  /** Пустое место в колонке врача → «Новая запись» на это время, вниз до 15 минут. */
  const pick = (doctorId: number) => (e: MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('.appt, .appt-more, .grid-free, .grid-chair')) return
    // Расписание коллеги — только просмотр: записать к нему может он сам, регистратура или админ
    if (!canEditDoctor(me, doctorId)) return
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top - PAD
    const minutes = Math.min(Math.max(from + Math.floor(y / PX / 15) * 15, from), to - 15)
    // После полуночи (сетка продлена) — это уже следующий день
    setSide({ kind: 'new', slot: minutes >= DAY ? { doctorId, date: addDays(date, 1), minutes: minutes - DAY } : { doctorId, date, minutes } })
  }
  // К кому записать с кнопки: выбранный врач, если его расписание можно менять, иначе свой, иначе первый доступный
  const bookable = doctors.filter((d) => canEditDoctor(me, d.id))
  const firstBookable = () => (view === 'all' ? null : bookable.find((d) => d.id === view)) ?? bookable.find((d) => d.id === me.doctorId) ?? bookable[0]
  const newHere = () => {
    const first = firstBookable()
    // Без времени: в форме — сетка свободного, а не 09:00, которое могло пройти или быть занято
    // На «Все врачи» врач — по умолчанию: выберут пациента — подставим лечащего
    if (first) setSide({ kind: 'new', slot: { doctorId: first.id, date, minutes: null, soft: view === 'all' } })
  }
  // «Записать» из списка «📞 Перезвонить»: «Новая запись» на карточку обращения (или имя и номер); после записи сервер
  // отметит обращение «Записан» (fromLeadId)
  const bookLead = (l: Lead) => {
    const first = firstBookable()
    if (!first) return
    setCallsOpen(false)
    const slot: Slot = { doctorId: first.id, date: date < today ? today : date, minutes: null, soft: true }
    if (l.patientId != null) {
      setSide({ kind: 'new', slot, leadId: l.id, patient: { id: l.patientId, fullName: l.patientName ?? l.fullName ?? '', phone: l.phone, telegram: false } })
    } else setSide({ kind: 'new', slot, leadId: l.id, contact: { fullName: l.fullName ?? '', phone: l.phone ?? '' } })
  }
  const callsLine = calls.length > 0 ? <CallbacksLine count={calls.length} onOpen={() => setCallsOpen(true)} /> : null

  // Широкий экран: справа от сетки — сводка дня (кто следующий, что требует внимания, свободное время).
  // Открыли карточку приёма — она встаёт на это место; ноутбук поуже — сводка рядом над сеткой, как была
  const wide = useMedia('(min-width: 1280px)')
  // Сводка — по кнопке: при 4+ врачах по умолчанию скрыта, чтобы колонки врачей поместились; выбор помним
  const [summaryOpen, setSummaryOpen] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(SUMMARY_KEY)
      if (saved != null) return saved === '1'
    } catch { /* нет хранилища */ }
    return (me.doctors ?? []).filter((d) => d.active !== false).length <= 3
  })
  // Сводку открыли кнопкой — показать её сразу большой (DaySummary.startFull); сбоку при загрузке — обычной
  const [summaryClicked, setSummaryClicked] = useState(false)
  const toggleSummary = () => {
    const next = !summaryOpen
    setSummaryOpen(next)
    setSummaryClicked(next)
    try { localStorage.setItem(SUMMARY_KEY, next ? '1' : '0') } catch { /* нет хранилища */ }
  }
  const canSummary = wide && !dayList && !weekMode && !monthMode && doctors.length > 0
  // «Новая запись» на компьютере — модалка посередине (crm.css .panel.new-appt): «Сводка дня» под ней остаётся на месте
  const summary = canSummary && (!side || (side.kind === 'new' && !narrow)) && summaryOpen
  // «Список» одного врача на компьютере (владелец 2026-11-27): строки не во всю ширину (время слева, «✓ отправлено» справа —
  // глаз терял связь), а до ~900px у меню; справа на широком экране — панель «Сегодня» (ListAside). «Все врачи» — как были
  const listOne = listMode && dayList?.length === 1
  const aside = listOne && wide && (!side || (side.kind === 'new' && !narrow))
  // Шапка перемеряется, когда меняется её содержимое (ширину окна, зум и размер текста ловит сам хук)
  useToolbarFit(toolbar, [date, all.length, doctors.length, partial, summary, canSummary, Boolean(side), weekMode, monthMode, bookable.length, Boolean(dayList), Boolean(medical)].join('|'))
  const nowOrNull = date === today ? nowMinutes : null
  const free = shown.map((d) => {
    const sl = slots[doctors.indexOf(d)]?.data
    const f = sl?.workingDay ? freeMinutes(sl.free ?? [], nowOrNull) : { minutes: 0, first: null }
    return { doctorId: d.id, name: d.fullName ?? '', color: colorOf(d), canBook: canEditDoctor(me, d.id), ...f }
  })
  const bookAt = (doctorId: number, minutes: number) => setSide({ kind: 'new', slot: { doctorId, date, minutes } })

  // Общие кресла (V185): значок «🪑 Кресло 1» в шапке колонки врача
  const chairs = useChairs(!dayList && !weekMode && !monthMode)
  const doctorName = (id: number) => doctors.find((d) => d.id === id)?.fullName ?? ''

  // Всплывающая карточка приёма при наведении мышью (компьютер) — общая для «Дня»
  const hover = useApptHover(me, (id) => doctors.find((d) => d.id === id)?.fullName ?? '')
  const hide = hover.hide
  // Нажали на блок приёма — карточка справа; стабильная функция, чтобы DayAppt (memo) не перерисовывался
  // Конец перетаскивания — тоже click по блоку: карточку тогда не открываем
  const consumeDrag = dayDrag.consume
  const openAppt = useCallback((id: number) => { if (!consumeDrag()) setSide({ kind: 'appointment', id }) }, [consumeDrag])
  // Меню быстрых действий на записи: «⋯» или правая кнопка в сетке (у точки), долгое нажатие в списке дня (лист снизу)
  const [quick, setQuick] = useState<{ a: Appointment; at: { x: number; y: number } | null } | null>(null)
  const openQuick = useCallback((a: Appointment, at: { x: number; y: number } | null) => { hide(); setQuick({ a, at }) }, [hide])
  const closeQuick = useCallback(() => setQuick(null), [])

  // Чьё расписание. Телефон: переключателя «День | Месяц» нет — месяц открывается нажатием на дату (лист снизу)
  const doctorSwitch = doctors.length > 1 && (narrow || doctors.length > MAX_CHIPS ? (
    // Телефон (и больше 6 врачей на компьютере — ряд чипов уже не помещается): одна кнопка со списком
    <DoctorPicker me={me} doctors={doctors} view={weekMode && weekDoctor != null ? weekDoctor : view} date={date} onChange={setView}
      colorDoctors={clinicDoctors} onOrder={() => setOrdering(true)} shownCount={shown.length} compact={!narrow}
      onCalendar={(id) => setCalendar({ id, anchor: null })} />
  ) : (
    // Компьютер: чипы с тем же цветным кружком, что у колонки врача, — видно, кто где
    <div className="doctor-chips" role="group" aria-label="Чьё расписание">
      {!weekMode && (
        <button type="button" className="doctor-chip" aria-pressed={view === 'all'} onClick={() => setView('all')}>
          <span className="avatar all" aria-hidden="true">👥</span>Все врачи
        </button>
      )}
      {doctors.map((d) => (
        <button key={d.id} type="button" className="doctor-chip" aria-pressed={(weekMode ? weekDoctor : view) === d.id} onClick={() => setView(d.id)}>
          <span className="avatar" style={{ background: colorOf(d) }} aria-hidden="true">{initials(d.fullName)}</span>
          {d.fullName}{d.id === me.doctorId ? ' (я)' : ''}
        </button>
      ))}
      <button type="button" className="doctor-chip order" title="Врачи в расписании: кого показывать и в каком порядке" aria-label="Врачи в расписании…" onClick={() => setOrdering(true)}>⇅</button>
    </div>
  )) || (doctors.length === 1 && (
    // Один врач — переключать нечего, но чьё расписание, видно (владелец, 2026-11-26): тот же вид, что у выбора врача,
    // только без ▾ и списка
    <DoctorPicker me={me} doctors={doctors} view={doctors[0]!.id} date={date} onChange={() => {}} colorDoctors={clinicDoctors}
      compact={!narrow} readOnly onCalendar={(id) => setCalendar({ id, anchor: null })} />
  ))

  if (medical) {
    return (
      <div className="schedule">
        <MedicalRecord patient={medical.patient} backLabel="← К приёму" readOnly={isAssistant(me)} tab={medical.tab}
          onBack={() => { setSide({ kind: 'appointment', id: medical.from }); setMedical(null) }} />
      </div>
    )
  }

  return (
    <div className={[side && !(side.kind === 'new' && summary) ? 'schedule with-panel' : summary ? 'schedule with-summary' : 'schedule', listOne ? 'list-one' : ''].filter(Boolean).join(' ')}>
      <section className="schedule-main">
        {/* Телефон: без заголовка дня — день выбирают в ленте (там же месяц и «📅 другой день») */}
        {(!dayList || listMode) && (
          <header ref={toolbar} className="toolbar schedule-toolbar">
            <div className="day-switch">
              <button type="button" className="btn ghost" aria-label={monthMode ? 'Предыдущий месяц' : weekMode ? 'Предыдущая неделя' : 'Предыдущий день'}
                onClick={() => (monthMode ? goMonth(addMonths(month, -1)) : setDate(addDays(date, weekMode ? -7 : -1)))}>‹</button>
              <button type="button" className="btn ghost" aria-label={monthMode ? 'Следующий месяц' : weekMode ? 'Следующая неделя' : 'Следующий день'}
                onClick={() => (monthMode ? goMonth(addMonths(month, 1)) : setDate(addDays(date, weekMode ? 7 : 1)))}>›</button>
              {/* Календарь — значком рядом со стрелками: дата и так крупно в заголовке */}
              <DateInput id="schedule-date" iconOnly aria-label="Выбрать дату" value={date} marks={freeDays} onMonthView={setCalMonth}
                onChange={(e) => e.target.value && setDate(e.target.value)} />
            </div>
            {monthMode ? (
              <div className="day-title">
                <div className="with-hint"><h1><button type="button" className="day-title-pick" title="Выбрать дату"
                  onClick={() => document.getElementById('schedule-date')?.click()}>{monthTitle(month)} <span className="caret" aria-hidden="true">▾</span></button></h1><HelpHint hint="schedule" /></div>
                <span className="hint">
                  {today.startsWith(month) ? 'этот месяц · ' : ''}{view === 'all' || shown.length !== 1 ? 'все врачи' : shown[0]!.fullName}
                  {monthData.pending ? '' : ` · ${monthCount ? `записей ${monthCount}` : 'записей нет'}`}
                </span>
              </div>
            ) : weekMode ? (
              <div className="day-title">
                <div className="with-hint"><h1><button type="button" className="day-title-pick" title="Выбрать дату"
                  onClick={() => document.getElementById('schedule-date')?.click()}>Неделя {weekLabel(monday)} {monday.slice(0, 4)} <span className="caret" aria-hidden="true">▾</span></button></h1><HelpHint hint="schedule" /></div>
                <span className="hint">
                  {monday === weekStart(today) ? 'эта неделя · ' : ''}{doctors.find((d) => d.id === weekDoctor)?.fullName}
                  {week.data ? ` · записей ${week.data.filter((a) => a.status !== 'CANCELLED' && !fromYesterday(a, monday)).length}` : ''}
                </span>
              </div>
            ) : (
              <div className="day-title">
                {/* Дата кликабельна — открывает тот же календарь, что значок рядом со стрелками */}
                <div className="with-hint"><h1><button type="button" className="day-title-pick" title="Выбрать дату"
                  onClick={() => document.getElementById('schedule-date')?.click()}>{dayTitle(date)} <span className="caret" aria-hidden="true">▾</span></button></h1><HelpHint hint="schedule" /></div>
                <span className="hint">
                  {date === today ? 'сегодня · ' : ''}{all.length ? `Записей: ${all.length}` : 'Записей нет'}
                  {doctors.length > 1 ? ` · врачей ${doctors.length}` : ''}
                  {partial && <span className="shown-of"> · {partial}</span>}
                </span>
              </div>
            )}
            {monthMode
              ? !today.startsWith(month) && <button type="button" className="btn" onClick={() => setDate(today)}>Этот месяц</button>
              : weekMode
                ? monday !== weekStart(today) && <button type="button" className="btn" onClick={() => setDate(today)}>Эта неделя</button>
                : date !== today && <button type="button" className="btn" onClick={() => setDate(today)}>Сегодня</button>}
            <ViewModes mode={monthMode ? 'month' : weekMode ? 'week' : listMode ? 'list' : 'day'} week={desktop} list={!narrow} onChange={setMode} />

            {/* Действия — одной неразрывной группой справа. Тесно (крупный текст, зум, узкое окно) — useToolbarFit
                оставляет у «Сводки дня» только значок; группа строки не делит. Пришёл без записи — «⚡ Сейчас» в «Новой записи» */}
            <div className="toolbar-actions push">
              {bookable.length > 0 && <button type="button" className="btn primary" data-tour="new-appointment" onClick={newHere}>＋ Новая запись</button>}
              {/* Открытую сводку закрывает «×» в ней самой — в шапке кнопка только чтобы вернуть */}
              {canSummary && !summary && (
                <button type="button" className="btn small toolbar-summary" onClick={toggleSummary} aria-label="Сводка дня"
                  title="Сводка дня: кто следующий, что требует внимания, свободное время">
                  <Icon name="summary" /><span className="toolbar-summary-label">Сводка дня</span>
                </button>
              )}
            </div>
          </header>
        )}

        <ListCols on={listOne} aside={aside && dayList && (
          <ListAside date={date} today={today} all={all.filter((x) => x.doctorId === dayList[0]!.id)} doctor={{ id: dayList[0]!.id, name: dayList[0]!.fullName ?? '' }}
            requests={requests} waiting={waiting} toPay={toPay.data?.length ?? 0} low={low}
            onOpen={(a) => setSide({ kind: 'appointment', id: a.id, fallback: a })} onNavigate={onNavigate} onDate={setDate}
            extra={<>
              {tasksChip(false)}
              <BirthdaysChip rows={shownBirthdays} onOpen={() => setBirthdaysOpen(true)} />
              {(revenue.data?.totalSom ?? 0) > 0 && (
                <button type="button" className="stat s-quiet" onClick={() => onNavigate?.('cash')}>
                  <b>{somText(revenue.data!.totalSom).replace(' сом', '')}</b> сом {date === today ? 'сегодня' : 'за день'}
                </button>
              )}
            </>} />
        )}>
        {/* «Что настроить» и «Заполните профиль» — с 2026-11-30 в «Настройках», не над расписанием (владелец: на главном
            экране — ни одной настроечной плашки, расписание сразу) */}
        {dayList && !listMode ? (
          <>
            {/* Телефон: только то, что нужно сделать сейчас, — заявки и оплата на кассе. «Ждём ответа» видно в строках
                дня, «склад: мало» — в «Складе» и сообщением бота: на главной это было лишнее. Деньги — одной суммой «За день» в
                шапке дня (2026-11-30: чип «… сом мой день» убрали, он — в «Касса → Мой заработок») */}
            {(requests.length > 0 || (toPay.data?.length ?? 0) > 0 || overdueTasks > 0
              || (shownBirthdays?.length ?? 0) > 0) && (
              <div className="today-strip compact" role="group" aria-label="Требует внимания">
                {tasksChip(true)}
                {/* Окна листа ожидания на телефоне — только «🔔 2 из листа» у свободного времени дня; плашки «3 окна» сверху нет
                    (владелец 2026-11-25: «убери, внизу колокольчика достаточно»). Завтра — те же пометки в завтрашнем дне */}
                <BirthdaysChip compact rows={shownBirthdays} onOpen={() => setBirthdaysOpen(true)} />
                {requests.length > 0 && (
                  <button type="button" className="stat s-request" onClick={firstOf(requests)}>
                    <b>{requests.length}</b> {requests.length === 1 ? 'заявка' : 'заявки'}
                  </button>
                )}
                {(toPay.data?.length ?? 0) > 0 && (
                  <button type="button" className="stat s-cashier" onClick={() => onNavigate?.('cash')}><b>{toPay.data!.length}</b> к оплате</button>
                )}
              </div>
            )}
            {/* Телефон: врачи и 🔔 уведомлений одной строкой (владелец 2026-11-30: «пуши — на главной, колокольчик») */}
            <div className="phone-switch-row">{doctorSwitch}<PhoneBell /></div>
          </>
        ) : (
          // Компьютер: врачи, полоса «Сегодня» и «Отменено: N» — одной строкой над сеткой (врачи слева,
          // плашки справа): каждое отдельной строкой съедало полэкрана над расписанием
          <div className="schedule-bar">
            {doctorSwitch}
            {offHint}
            {!summary && !aside && !weekMode && !monthMode && (
              <div className="today-strip" role="group" aria-label="Требует внимания">
                {tasksChip(false)}
                {/* «🔔 Окна» плашкой больше нет (владелец 2026-11-25): окна — в «Пациенты → Лист ожидания» и «Сводке дня» */}
                <BirthdaysChip rows={shownBirthdays} onOpen={() => setBirthdaysOpen(true)} />
                {requests.length > 0 && (
                  <button type="button" className="stat s-request" onClick={firstOf(requests)}
                    aria-label={`${requests.length} ${requests.length === 1 ? 'заявка из бота' : 'заявки из бота'} — подтвердить`} title="Заявки из бота — подтвердить">
                    <b>{requests.length}</b> {requests.length === 1 ? 'заявка' : 'заявки'}
                  </button>
                )}
                {waiting.length > 0 && (
                  <button type="button" className="stat s-wait" onClick={firstOf(waiting)}
                    aria-label={`${waiting.length} ждём ответа на напоминание`} title="Ждём ответа на напоминание">
                    <b>{waiting.length}</b> ждут ответа
                  </button>
                )}
                {(toPay.data?.length ?? 0) > 0 && (
                  <button type="button" className="stat s-cashier" onClick={() => onNavigate?.('cash')}
                    aria-label={`${toPay.data!.length} ждут оплаты на кассе`} title="Ждут оплаты на кассе">
                    <b>{toPay.data!.length}</b> к оплате
                  </button>
                )}
                {/* «Список» на компьютере: сумма — «За день» в шапке дня (DayList), второй такой же плашки не нужно */}
                {revenue.data && !dayList && (
                  <button type="button" className="stat s-quiet" onClick={() => onNavigate?.('cash')}>
                    <b>{somText(revenue.data.totalSom).replace(' сом', '')}</b> сом {date === today ? 'сегодня' : 'за день'}
                  </button>
                )}
                {low > 0 && (
                  <button type="button" className="stat s-wait" onClick={() => onNavigate?.('stock')}
                    aria-label={`${low} на складе заканчивается`} title="На складе заканчивается">
                    <b>{low}</b> мало на складе
                  </button>
                )}
                {!requests.length && !waiting.length && !toPay.data?.length && !low && !shownWindows.some((w) => w.matches.some((m) => !m.declined)) && !(shownBirthdays ?? []).some((r) => !r.greetedAt) && (
                  <span className="stat s-quiet calm" title="Всё под контролем: заявок и срочных дел нет" aria-label="Всё под контролем: заявок и срочных дел нет">✓ Всё спокойно</span>
                )}
              </div>
            )}
            {/* Отменённые в сетке не рисуем, но и не прячем молча: «Отменено: N ›» — ссылкой в конце строки над
                сеткой (под сеткой строка уходила за край экрана и её не замечали); раскрытый список — строкой ниже */}
            {!weekMode && !monthMode && !dayList && shown.length > 0 && (
              <CancelledList inline items={loaded.filter((a) => a.status === 'CANCELLED' && (view === 'all' || shown.some((d) => d.id === a.doctorId)))} others={loaded}
                selectedId={selected?.id} onOpen={(a) => setSide({ kind: 'appointment', id: a.id, fallback: a })}
                doctorName={view === 'all' ? (id) => doctors.find((d) => d.id === id)?.fullName ?? '' : undefined} />
            )}
          </div>
        )}
        {ordering && (
          <DoctorOrderDialog doctors={doctors} hidden={hiddenDoctors} myDoctorId={me.doctorId} colorDoctors={clinicDoctors}
            onSave={(ids, hidden) => { setDoctorOrder(ids); setHiddenDoctors(hidden); setOrdering(false) }}
            onReset={() => { setDoctorOrder(null); setHiddenDoctors([]); setOrdering(false) }}
            onClose={() => setOrdering(false)} />
        )}

        {dayList ? (
          <DayList me={me} doctors={dayList.map((d) => ({ id: d.id, name: d.fullName ?? '', color: colorOf(d) }))} date={date} onDate={setDate} selectedId={selected?.id}
            paintOf={paintOf} onCalendar={(id) => setCalendar({ id, anchor: null })}
            all={view === 'all' && doctors.length > 1} inToolbar={listMode}
            doctorsNote={!listMode && (partial || offHidden.length) ? <>{partial && <span className="shown-of">{partial.replace(/^./, (c) => c.toUpperCase())}</span>}{partial && offHidden.length ? ' · ' : ''}{offHint}</> : undefined}
            onNewHere={bookable.length > 0 && !listMode ? newHere : undefined}
            onOpen={(a) => setSide({ kind: 'appointment', id: a.id, fallback: a })} onQuick={openQuick}
            onNew={(doctorId, minutes) => setSide({ kind: 'new', slot: { doctorId, date, minutes } })}
            windows={inlineWindows} onWindows={() => setWindowsOpen(true)} bottom={callsLine}
            emptyActions={listMode ? <>
              {bookable.length > 0 && date >= today && <button type="button" className="btn" onClick={newHere}>＋ Новая запись</button>}
              <button type="button" className="btn" onClick={() => setDate(addDays(date, 1))}>{date === today ? 'Открыть завтра' : 'Следующий день'} ›</button>
            </> : undefined} />
        ) : monthMode ? (
          <MonthGrid month={month} today={today} selected={date} data={monthData} compact={narrow}
            doctors={(view === 'all' ? doctors : []).map((d) => ({ id: d.id, name: d.fullName ?? '', color: colorOf(d) }))}
            onOpenDay={openDayList} />
        ) : weekMode && weekDoctor != null ? (
          <WeekGrid me={me} doctorId={weekDoctor} monday={monday} today={today} selectedId={selected?.id}
            onOpen={(a) => setSide({ kind: 'appointment', id: a.id, fallback: a })}
            onNew={(day, minutes) => setSide({ kind: 'new', slot: { doctorId: weekDoctor, date: day, minutes } })}
            onOpenDay={openDayList} />
        ) : doctors.length === 0 ? (
          <EmptyState title="В клинике пока нет врачей" action={<button type="button" className="btn primary" onClick={() => openClinic('staff')}>Добавить врача</button>}>
            Добавьте врачей в «Клиника → Персонал» — появится расписание.
          </EmptyState>
        ) : (
          <div className="grid-wrap">
            {/* multi — несколько врачей колонками: полоска слева у записи — цвет врача (статус — заливкой и словом) */}
            {dayDrag.notice}
            <div ref={grid} className={`${shown.length > 1 ? 'grid multi' : 'grid'}${dayDrag.ghost ? ' dragging' : ''}`} style={{ gridTemplateColumns: `56px repeat(${shown.length}, minmax(140px, 1fr))`, '--cols': shown.length } as CSSProperties}>
              <div className="grid-corner" />
              {shown.map((d) => {
                // Свой цвет врача — полоса над колонкой и слева на карточках; часы работы и кресло — под именем
                const color = colorOf(d)
                const sl = slots[doctors.indexOf(d)]?.data
                const hoursText = slotsHoursText(sl)
                return (
                  // Нажатие — мини-календарь врача на месяц (в нём же «Только этот врач», прежнее действие шапки)
                  <button key={d.id} type="button" className="grid-head" title={`Календарь врача: ${d.fullName}`} aria-haspopup="dialog"
                    aria-expanded={calendar?.id === d.id}
                    style={{ '--doc': color } as CSSProperties} onClick={(e) => setCalendar({ id: d.id, anchor: e.currentTarget.getBoundingClientRect() })}>
                    {d.photoUrl
                      ? <img className="avatar photo" src={d.photoUrl} alt="" />
                      : <span className="avatar" style={{ background: color }} aria-hidden="true">{initials(d.fullName)}</span>}
                    {/* Две строки: имя; ниже мелко «специальность · часы · 🪑 кресло» одной строкой с многоточием */}
                    <span className="grid-head-text">
                      <span className="grid-head-name">{d.fullName}{d.id === me.doctorId ? ' (я)' : ''}</span>
                      <span className="grid-head-sub">
                        {specialtyOf(d.about) && <span className="grid-head-spec" title={d.about}>{specialtyOf(d.about)}</span>}
                        {hoursText && <span className="grid-head-hours num">{hoursText}</span>}
                        <ChairBadge chairs={chairs.data} doctorId={d.id} nameOf={doctorName} />
                      </span>
                    </span>
                  </button>
                )
              })}
              <div className="grid-times" style={{ height }}>
                {/* Час рядом с меткой «сейчас» прячем — иначе «11:00» и «11:10» наезжают друг на друга */}
                {hours.filter((m) => nowTop == null || Math.abs(m - nowMinutes) > 15).map((m) => (
                  <span key={m} className={`num${m === DAY ? ' grid-midnight-time' : ''}`} style={{ top: PAD + (m - from) * PX }}>
                    {hourLabel(m)}{m === DAY && <small>завтра</small>}
                  </span>
                ))}
                {nowTop != null && <span className="now-label num" style={{ top: nowTop }}>{timeOf(new Date().toISOString())}</span>}
              </div>
              {shown.map((d, column) => {
                const q = days[doctors.indexOf(d)]
                const sl = slots[doctors.indexOf(d)]?.data
                const y = (minutes: number) => PAD + (Math.min(Math.max(minutes, from), to) - from) * PX
                const off = sl?.workingDay ? offSpans(workSpans(sl, date), from, to) : []
                const live = (q?.data ?? []).filter((a) => a.status !== 'CANCELLED')
                // До следующего приёма: короткий приём — карточкой на 30 минут, но не поверх следующего
                const room = roomOf(live.map((a) => ({ id: a.id, start: apptSpan(a, date, limit)[0] })), to)
                return (
                  <div key={d.id} ref={(el) => { gridColumns.current[column] = el }} className="grid-col" style={{ height, '--doc': colorOf(d) } as CSSProperties} role="group" aria-label={d.fullName}
                    title={canEditDoctor(me, d.id) ? 'Нажмите на свободное время — новая запись' : 'Расписание коллеги — только просмотр'} onClick={pick(d.id)}>
                    {hours.map((m) => <div key={m} className="grid-hour" style={{ top: PAD + (m - from) * PX }} />)}
                    {/* Сетка продлена после полуночи: черта «полночь» с датой следующего дня (подпись — справа в последней колонке: слева обычно приёмы) */}
                    {to > DAY && (
                      <div className="grid-midnight" style={{ top: PAD + (DAY - from) * PX }} aria-hidden="true">
                        {d === shown[shown.length - 1] && <span>полночь · {dayTitle(addDays(date, 1)).toLowerCase()}</span>}
                      </div>
                    )}
                    {nowTop != null && <div className="grid-past" style={{ height: nowTop }} />}
                    {sl && !sl.workingDay && (
                      <div className="grid-off" style={{ top: 0, height }}><span>{sl.dayOff ? `${sl.dayOff.emoji ?? ''} ${sl.dayOff.title ?? ''}` : 'Выходной'}</span></div>
                    )}
                    {/* Нерабочее до начала, после конца и между хвостом ночной смены и новой сменой */}
                    {off.map(([s, e]) => (
                      <div key={`off-${s}`} className="grid-off" style={{ top: s <= from ? 0 : y(s), height: (e >= to ? height : y(e)) - (s <= from ? 0 : y(s)) }} />
                    ))}
                    {(sl?.breaks ?? []).map((b) => (
                      <div key={b.start} className="grid-break" style={{ top: y(dayMinutes(b.start!, date)), height: Math.max(y(dayMinutes(b.end!, date)) - y(dayMinutes(b.start!, date)), 14) }}
                        title={`${timeOf(b.start!)}–${timeOf(b.end!)} ${b.title ?? ''}`}>
                        <span>{b.emoji} {b.title}</span>
                      </div>
                    ))}
                    {/* Кресло врача занято другим врачом (общее кресло, V185): не свободно, нажатие не создаёт запись */}
                    {sl?.workingDay && (sl.chairBusy ?? []).map((b) => {
                      const top = y(dayMinutes(b.start, date))
                      const text = `${timeOf(b.start)}–${timeOf(b.end)}: кресло занято (${b.doctorName})`
                      return (
                        <div key={`chair-${b.start}`} className="grid-break grid-chair" role="note" aria-label={text}
                          title={`${text} — «${b.chairName}» в это время у другого врача`}
                          style={{ top, height: Math.max(y(dayMinutes(b.end, date)) - top, 14) }}>
                          <span>🪑 кресло занято ({b.doctorName})</span>
                        </div>
                      )
                    })}
                    {sl?.workingDay && (sl.free ?? []).map((w) => {
                      // Свободное окно — светлый блок «Свободно 13:00–18:00 · ＋ записать»; сегодня — только то, что впереди
                      const start = Math.max(dayMinutes(w.start, date), nowOrNull ?? 0, from)
                      const end = Math.min(dayMinutes(w.end, date), to)
                      if (end - start < 15) return null
                      const text = `${String(Math.floor(start / 60)).padStart(2, '0')}:${String(start % 60).padStart(2, '0')}–${timeOf(w.end)}`
                      const h = (end - start) * PX - 4
                      const style = { top: PAD + (start - from) * PX + 2, height: h }
                      if (!canEditDoctor(me, d.id)) return <div key={w.start} className="grid-free readonly" style={style}><span className="num">{text}</span> свободно</div>
                      return (
                        <button key={w.start} type="button" className={`grid-free${h < 52 ? ' short' : ''}`} style={style}
                          aria-label={`Свободно с ${text.replace('–', ' до ')}, записать`} onClick={() => bookAt(d.id, Math.ceil(start / 5) * 5)}>
                          <span className="grid-free-text">Свободно <span className="num">{text}</span></span>
                          <span className="grid-free-add">＋ записать</span>
                        </button>
                      )
                    })}
                    {/* Часы коллеги по креслу (V187) — поверх «Свободно»: записать можно, но с вопросом */}
                    <ChairTimeBands slots={sl} date={date} y={y} from={from} to={to}
                      appointments={(q?.data ?? []).filter((a) => a.status !== 'CANCELLED')} />
                    {nowTop != null && <div className="grid-now" style={{ top: nowTop }} />}
                    {q?.isPending && <Loading variant="inline" className="grid-loading" />}
                    {q?.error && <div className="error grid-loading">{q.error.message}</div>}
                    {live.map((a) => (
                      <DayAppt key={a.id} a={a} date={date} from={from} limit={limit} room={room.get(a.id)} active={selected?.id === a.id} money={seesMoneyOf(me, a.doctorId)}
                        chairTime={sl?.chairTime} hover={hover.bind} onOpen={openAppt} onQuick={openQuick} paint={paintOf(a)}
                        drag={canDrag(a, me) && !fromYesterday(a, date) ? dayDrag.bind : undefined} moving={dayDrag.movingId === a.id} />
                    ))}
                    {dayDrag.ghost?.day === column && <GhostBlock ghost={dayDrag.ghost} y={y} />}
                  </div>
                )
              })}
            </div>
            {!dayDrag.ghost && hover.card}
            {/* Ни одного приёма в дне — Тишка «водяным знаком» поверх видимой части сетки (вне прокрутки); нажатия проходят к свободным окнам */}
            {/* Одна колонка: при нескольких врачах надпись ложилась поверх чужих колонок и полос «время коллеги» */}
            {shown.length === 1 && shown.every((d) => days[doctors.indexOf(d)]?.isSuccess)
              && shown.every((d) => !(days[doctors.indexOf(d)]?.data ?? []).some((a) => a.status !== 'CANCELLED')) && (
              <div className="grid-empty">
                <EmptyState title={emptyDayText(date, today)}>{date >= today ? 'Нажмите на свободное время, чтобы записать.' : null}</EmptyState>
              </div>
            )}
          </div>
        )}
        {!weekMode && !monthMode && reviewLine}
        {/* Сетка «Дня» (компьютер): «📞 Перезвонить» — в конце дня, как в списке */}
        {!dayList && !weekMode && !monthMode && callsLine && <div className="day-bottom grid-bottom">{callsLine}</div>}
        {!dayList && !monthMode && doctors.length > 0 && (
          <div className="schedule-legend">
            <BadgesLegend chair={Boolean(chairs.data?.some((c) => (c.doctorIds?.length ?? 0) > 1))} money={!isAssistant(me)} />
            <PaintSwitch compact />
          </div>
        )}
        </ListCols>
      </section>
      {summary && (
        <DaySummary date={date} today={today} all={all} requests={requests} waiting={waiting} toPay={toPay.data?.length ?? 0}
          revenueSom={revenue.data ? revenue.data.totalSom : null} earnings={earnings.data ?? null} onOpenEarnings={openEarnings} low={low} free={shown.length > 0 && date >= today ? free : []}
          doctorName={(id) => doctors.find((d) => d.id === id)?.fullName ?? ''}
          onOpen={(a) => setSide({ kind: 'appointment', id: a.id, fallback: a })} onBook={bookAt} onNavigate={onNavigate} onClose={toggleSummary} startFull={summaryClicked}
          reviewAsks={date === today ? reviewAsks : 0} onReviewAsks={() => setReviewAsksOpen(true)}
          extra={<>
            <BirthdaysChip rows={shownBirthdays} onOpen={() => setBirthdaysOpen(true)} />
          </>}
          windowsHint={<FreeWindowsHint windows={shownWindows} doctorName={doctorName} onOffer={() => setWindowsOpen(true)} />} />
      )}
      {/* key: другой приём — новая карточка, формы и «Вернуть» прежнего не переносятся */}
      {selected && <AppointmentPanel key={`${selected.id}-${side?.kind === 'appointment' ? side.intent ?? '' : ''}`} appointment={selected} me={me} onClose={close} onOpenPatient={onOpenPatient}
        intent={side?.kind === 'appointment' ? side.intent : undefined}
        onMedical={(patient, tab) => setMedical({ patient, from: selected.id, tab })}
        onBook={(slot, patient) => setSide({ kind: 'new', slot: { ...slot, next: true }, patient })} />}
      {/* «Записать на следующий визит» / «снова» из карточки приёма (next): этап плана и ближайшее свободное время */}
      {side?.kind === 'new' && (
        <NewAppointmentPanel slot={side.slot} me={me} initialPatient={side.patient} initialContact={side.contact} fromLeadId={side.leadId} nowDoctorId={firstBookable()?.id} onClose={close}
          onCreated={(a, how) => {
            // «⚡ Сейчас» — приём начинается: карточку сразу; обычная запись — форма закрывается, внизу тост с «Открыть»
            if (how?.walkIn) setSide({ kind: 'appointment', id: a.id, fallback: a })
            else {
              setSide(null)
              setBooked(a)
            }
          }} onOpenAppointment={(a) => setSide({ kind: 'appointment', id: a.id, fallback: a })}
          onLeadSaved={(text) => { setSide(null); setNote(text) }} />
      )}
      {note && <NoteToast text={note} onClose={hideNote} />}
      {callsOpen && <CallbacksDialog leads={leads.data ?? []} date={date} onBook={bookLead} onClose={() => setCallsOpen(false)} />}
      {booked && <BookedToast appointment={booked} onClose={hideBooked}
        onOpen={() => { setSide({ kind: 'appointment', id: booked.id, fallback: booked }); setBooked(null) }} />}
      {quick && (
        <QuickMenu key={quick.a.id} appointment={withCarried.find((x) => x.id === quick.a.id) ?? quick.a} me={me} at={quick.at} onClose={closeQuick}
          onOpen={(a, intent) => setSide({ kind: 'appointment', id: a.id, fallback: a, intent })}
          onOpenPatient={onOpenPatient} onBook={(slot, patient) => setSide({ kind: 'new', slot: { ...slot, next: true }, patient })} />
      )}
      {calendar && calendarDoctor && (
        <DoctorCalendar doctor={{ id: calendarDoctor.id, name: calendarDoctor.fullName ?? '', color: colorOf(calendarDoctor) }} date={date} today={today}
          anchor={calendar.anchor} onClose={() => setCalendar(null)}
          onPick={(day) => { if (monthMode) openDayList(day); else setDate(day) }}
          onOnly={view === 'all' && shown.length > 1 ? () => setView(calendarDoctor.id) : undefined} />
      )}
      {reviewAsksOpen && <ReviewAsksDialog doctorName={doctorName} onClose={() => setReviewAsksOpen(false)} />}
      {windowsOpen && <FreeWindowsDialog doctorName={doctorName} onClose={() => setWindowsOpen(false)}
        onBook={(doctorId, day, minutes) => setSide({ kind: 'new', slot: { doctorId, date: day, minutes } })} />}
      {birthdaysOpen && <BirthdaysDialog onClose={() => setBirthdaysOpen(false)} onOpen={onOpenPatient} />}
    </div>
  )
}

/**
 * «Список» одного врача: список дня слева (до ~900px), панель «Сегодня» справа (aside; нет — список один). Обёртка — только
 * в этом виде: в сетке «Дня», «Неделе» и «Месяце» разметка прежняя (на детей .schedule-main завязаны стили).
 */
function ListCols({ on, aside, children }: { on: boolean; aside: ReactNode; children: ReactNode }) {
  if (!on) return <>{children}</>
  return (
    <div className={aside ? 'list-cols with-aside' : 'list-cols'}>
      <div className="list-col">{children}</div>
      {aside}
    </div>
  )
}

/**
 * «День | Список | Неделя | Месяц»; «Неделя» — только на компьютере (семь колонок на телефоне не читаются), «Список» — не на
 * телефоне (там «День» и так списком).
 */
function ViewModes({ mode, week, list, onChange }: { mode: Mode; week: boolean; list: boolean; onChange: (mode: Mode) => void }) {
  return (
    <div className={`segments view-mode${week ? '' : ' compact'}`} role="group" aria-label="Вид расписания">
      <button type="button" aria-pressed={mode === 'day'} onClick={() => onChange('day')}>День</button>
      {list && <button type="button" aria-pressed={mode === 'list'} title="Только записи, между ними — свободное время" onClick={() => onChange('list')}>Список</button>}
      {week && <button type="button" aria-pressed={mode === 'week'} onClick={() => onChange('week')}>Неделя</button>}
      <button type="button" aria-pressed={mode === 'month'} onClick={() => onChange('month')}>Месяц</button>
    </div>
  )
}
