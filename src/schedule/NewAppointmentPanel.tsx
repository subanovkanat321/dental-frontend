import { advanceOnEnter, reveal } from '../lib/advance'
import { ask, notify } from '../lib/confirm'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type FormEvent } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { useSettings, useWaitlist } from '../api/settings'
import { useClose } from '../lib/useClose'
import { freeSlotText, whatsappUrl } from '../lib/texts'
import { openLink } from '../lib/telegram'
import { addDays, dateOf as dateOfInstant, earliestTime, formatPhone, minutesOfTime, nowMinutes5, PAST_START_TEXT, shortDate, shortDay, slotInstant, somText, notYet, startInPast, timeOf, todayIn } from '../lib/time'
import { PhoneInput } from '../clinic/PhoneInput'
import { phoneFromInput, phoneFromText } from '../clinic/phone'
import { servicesOfDoctor } from '../lib/doctorServices'
import { sourceChoices, useSources } from '../lib/sources'
import { expired, usePromoCodes } from '../lib/promo'
import { isChairError, withChairConfirm } from './chairTime'
import { ChairTimeHint } from './ChairTimeHint'
import { useChairChoice } from './chairChoice'
import { DurationField } from './DurationField'
import { TimePicker } from './TimePicker'
import { DoctorChoice } from './DoctorChoice'
import { NearestBySpecialty } from './NearestBySpecialty'
import { WeekDays } from './WeekDays'
import { refreshAppointmentData } from './useAppointmentAction'
import { editableDoctors, isAssistant, seesAllMoney } from '../lib/roles'
import { BirthInput } from '../layout/BirthInput'
import { DateInput } from '../layout/DateInput'
import { useFreeDays } from '../lib/freeDays'
import { TimeInput } from '../layout/TimeInput'
import { Select } from '../layout/Select'
import { ServicePicker } from '../clinic/ServicePicker'
import { Spinner } from '../layout/Loading'
import { HelpHint } from '../help/HelpHint'
import { nameFromText } from './contactText'
import { BirthLine } from '../patients/BirthLine'
import { ContactPick } from '../patients/ContactPick'
import { iosAutofill, useContactButton } from '../patients/contactButton'
import { NoBookingNote } from '../patients/NoBooking'
import { BookingContext } from './BookingContext'
import { Fold } from '../layout/Fold'
import { shortName } from '../lab/text'
import { useMedia } from '../lib/useMedia'
import { ageYears, yearsText } from '../lib/age'
import { contactPhone, GUARDIAN_RELATION } from '../lib/guardian'
import { NameNote } from '../lib/NameNote'
import { activeUpcoming, treatingDoctorId, usePatientCard } from './patientCard'
import type { QueryClient } from '@tanstack/react-query'
import { BookingTags } from '../tags/BookingTags'
import { WarrantyHint } from '../warranty/WarrantyHint'
import { CHANNELS, LEADS, type LeadChannel } from '../patients/leadsApi'
import { CallbackDay, ReasonChips } from './Callbacks'
import { defaultCallbackDay, NEW_LEAD_REASONS, outcome, savedText, type Reason } from './callbacksModel'
import { usePatientSearch } from '../patients/patientSearch'
import '../patients/leads.css'
import { useUnsaved } from '../lib/unsaved'

type Me = Schemas['BookingViewsMe']
type Patient = Schemas['PatientView']
type Appointment = Schemas['AppointmentView']
type Service = Schemas['ServiceTypeView']

/**
 * Куда записать: врач, день и минуты от полуночи по Бишкеку (слот, на который нажали); duration — длительность по
 * умолчанию («Записать снова» — как прошлый приём). minutes: null — время не выбрано: в форме сетка свободного времени.
 * serviceId — услуга сразу выбрана («Записать» из «Позвать снова → Отменили»).
 *
 * soft — врач подставлен по умолчанию, а не выбран колонкой сетки: выбрали пациента — врачом станет лечащий (врач его
 * последнего состоявшегося приёма). next — «Записать на следующий визит» / «Записать снова» из карточки приёма: услуга и
 * врач следующего этапа плана лечения, время — ближайшее свободное у врача (день — тот же или следующие). plan — «Записать»
 * из «Пациентов» («Позвать снова», «Бросили лечение», карточка пациента): план согласован или в работе — услуга и врач
 * следующего этапа (время — как обычно, сеткой).
 */
/** «1 ч 45 мин», «45 мин» — длительность нескольких услуг. */
function durationText(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h ? `${h} ч${m ? ` ${m} мин` : ''}` : `${m} мин`
}

export type Slot = { doctorId: number; date: string; minutes: number | null; duration?: number; serviceId?: number; soft?: boolean; next?: boolean; plan?: boolean }

/** «Записать позже»: частые сроки чипами — «Через неделю», «Через месяц» */
const LATER_DAYS: [number, string][] = [[7, 'Через неделю'], [14, 'Через 2 недели'], [30, 'Через месяц']]

const UNTOUCHED = { doctor: false, time: false, service: false, duration: false }

/**
 * Выбранная карточка «Из плана лечения» (QA 2026-11-24): этапы одной услуги в одном этапе лечения — одна строка × N с их
 * зубами; сервер считает цену и переносит скидки этапов (lines[].planStepIds). known — зубы и число этапов известны (план
 * виден); регистратуре — только номера этапов: зубы и количество подставит сервер.
 */
type PlanPick = { key: string; serviceId: number; stepIds: number[]; teeth: number[]; count: number; known: boolean }

/** Длительность услуг с количеством (зубы из плана — × N), до 8 часов, как раньше. */
function minutesOf(ids: number[], all: Service[], qty: (id: number) => number): number {
  return Math.min(ids.reduce((m, id) => m + (all.find((sv) => sv.id === id)?.durationMinutes ?? 0) * qty(id), 0), 480)
}

/** Врачей не больше — чипами, а не списком (телефон: одно касание). */
const DOCTOR_CHIPS = 6

/** Сколько недавних пациентов показать под пустым поиском. */

/** «38 лет · был 5 нояб · +996 555 123 456», ребёнок — «7 лет · мама Гульнара Т.»: различать тёзок в найденных. */
function foundMeta(p: Patient, lastVisit?: string | null): string {
  const age = ageYears(p.birthDate)
  const g = p.guardian
  const guardian = g?.fullName ? `${g.relation && g.relation !== 'OTHER' ? `${GUARDIAN_RELATION[g.relation]} ` : 'предст. '}${shortName(g.fullName)}` : null
  return [
    age != null ? yearsText(age) : null,
    lastVisit ? `визит ${shortDate(lastVisit, true).replace(/,.*$/, '')}` : null,
    guardian,
    (p.phone ?? g?.phone) ? formatPhone((p.phone ?? g?.phone)!) : null,
  ].filter(Boolean).join(' · ')
}

/** Сколько дней вперёд искать свободное время для «следующего визита». */
const SNAP_DAYS = 14

/**
 * Ближайшее свободное начало у врача: в день date — ближе всего к minutes (null — первое), нет — первое в следующие
 * дни. Те же запросы и ключи, что у сетки времени (TimePicker): выбранный день потом откроется из кэша.
 */
async function freeTimeNear(client: QueryClient, doctorId: number, date: string, duration: number, minutes: number | null): Promise<{ date: string; time: string } | null> {
  for (let i = 0; i < SNAP_DAYS; i++) {
    const day = addDays(date, i)
    const data = await client.fetchQuery({
      queryKey: ['slots', day, doctorId, duration, null],
      queryFn: () => unwrap(api.GET('/api/slots', { params: { query: { date: day, doctorId, duration } } })),
    }).catch(() => null)
    const starts = (data?.starts ?? []).filter((s) => Date.parse(s) > Date.now()).map(timeOf)
    if (!starts.length) continue
    const time = i === 0 && minutes != null
      ? starts.reduce((best, t) => Math.abs(minutesOfTime(t) - minutes) < Math.abs(minutesOfTime(best) - minutes) ? t : best)
      : starts[0]!
    return { date: day, time }
  }
  return null
}


function timeText(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

/** Время в форме для слота: не выбрано — пусто, в форме сетка свободного времени. */
function initialTime(slot: Slot): string {
  return slot.minutes == null ? '' : timeText(slot.minutes)
}

/**
 * «Новая запись» справа: нажали на пустое место в колонке врача — время уже стоит (кратно 15
 * минутам). Пациента — найти по имени или номеру, или завести нового (+996). Занятое время
 * не пустит база (appointment_no_overlap → 409): показываем её ответ.
 *
 * Пришёл без записи — чип «⚡ Сейчас» над временем (раньше — отдельная кнопка «Принять сейчас» в шапке):
 * сегодня, время — эта минута вниз до 5, врач — тот, к кому записывает кнопка шапки; вместо сетки
 * свободного — поле времени, главная кнопка — «Начать приём». Сервер walk-in не отличает: это та же запись.
 * <p>
 * «Принял без записи» (2026-12-24, владелец: «полный график… пришёл пациент без записи и врач его тоже успел принять»):
 * визит уже был — сегодняшнее прошедшее время, может лечь поверх занятого (сервер помечает его `unscheduled`).
 */
export function NewAppointmentPanel({ slot, me, initialPatient = null, initialContact = null, fromLeadId, nowDoctorId, onClose, onCreated, onOpenAppointment, onLeadSaved }: {
  slot: Slot
  me: Me
  /** К кому «⚡ Сейчас»: выбранный в расписании врач, иначе свой, иначе первый доступный. Нет — врач формы. */
  nowDoctorId?: number
  /** Пациент уже выбран — «Записать» из его карточки в «Пациентах». */
  initialPatient?: Patient | null
  /** Контакт, присланный боту (кнопка «📅 Записать»): найти пациента по номеру, нет — «Новый пациент» с именем и номером.
   * Без номера (помощник в боте: «Пациента … нет в базе») — сразу «Новый пациент» с этим именем. */
  initialContact?: { fullName: string; phone: string } | null
  /** «Записать» из «Обращений»: сервер отметит обращение «Записан» с этой записью */
  fromLeadId?: number
  onClose: () => void
  /** walkIn — «⚡ Сейчас»: приём начинается, карточку открыть сразу; обычная запись — тост «Записано: … — Открыть» */
  onCreated: (a: Appointment, how?: { walkIn: boolean }) => void
  /** «Уже записан: … Открыть ›» — карточка той записи. */
  onOpenAppointment?: (a: Appointment) => void
  /**
   * «Не записался — сохранить как обращение» (2026-11-30): есть — внизу формы переключатель; сохранили — форма
   * закрывается, текст — для тоста («Сохранено: перезвонить завтра»).
   */
  onLeadSaved?: (text: string) => void
}) {
  const close = useClose(onClose)

  const client = useQueryClient()
  // Только врачи, к которым мне можно записать (свой, мои врачи у ассистента; админ и регистратура — все)
  const doctors = editableDoctors(me, (me.doctors ?? []).filter((d) => d.active !== false))
  const [doctorId, setDoctorId] = useState(() => (doctors.some((d) => d.id === slot.doctorId) ? slot.doctorId : doctors[0]?.id ?? slot.doctorId))
  const [date, setDate] = useState(slot.date)
  const [time, setTime] = useState(() => initialTime(slot))
  // «⚡ Сейчас»: пациент пришёл сам — приём с этой минуты, без сетки свободного и листа ожидания
  const [now, setNow] = useState(false)
  // «Принял без записи»: визит уже состоялся, вносим задним числом
  const [past, setPast] = useState(false)
  // Оба случая — пациент не из расписания: без сетки свободного, листа ожидания и «Хочет раньше»
  const walkIn = now || past
  const [birthDate, setBirthDate] = useState('')
  // Метки нового пациента (2026-11-24): отмечены в форме — поставим сразу после того, как пациент заведётся
  const [newTags, setNewTags] = useState<number[]>([])
  const [source, setSource] = useState('')
  const sources = useSources()
  const [wantsEarlier, setWantsEarlier] = useState(false)
  const [duration, setDuration] = useState(slot.duration ?? 30)
  // Месяц, открытый в календаре «День», — для зелёных дней врача (useFreeDays, кэш по месяцу)
  const [calMonth, setCalMonth] = useState(slot.date.slice(0, 7))
  const freeDays = useFreeDays(doctorId, calMonth, duration)
  // Компьютер: неделя кружками и время сеткой сразу в форме; телефон — те же поля, что были
  const wide = useMedia('(min-width: 1000px)')
  // Несколько услуг на запись (шаг 5А): первая — главная; serviceId — она (подстановки этапа плана, «Записать снова»)
  const [serviceIds, setServiceIds] = useState<number[]>(slot.serviceId != null ? [slot.serviceId] : [])
  // Сменили врача, а он не делает выбранную услугу — она снята; почему — пишем под полем «Услуга»
  const [droppedNote, setDroppedNote] = useState<string | null>(null)
  // Карточки плана, выбранные к услугам: «Лечение кариеса · зубы 16, 26» — строка × 2
  const [planPicks, setPlanPicks] = useState<PlanPick[]>([])
  const serviceId: number | '' = serviceIds[0] ?? ''
  const timeRef = useRef<HTMLDivElement>(null)
  const submitRef = useRef<HTMLButtonElement>(null)
  const [comment, setComment] = useState('')
  const [commentOpen, setCommentOpen] = useState(false)
  const [promoCode, setPromoCode] = useState('')
  const promoCodes = usePromoCodes()
  const [patient, setPatient] = useState<Patient | null>(initialPatient)
  const [query, setQuery] = useState('')
  // Помощник в боте: пациента нет в базе — сразу «Новый пациент» с именем (номер введут здесь)
  const nameOnly = initialContact != null && !initialContact.phone
  const [adding, setAdding] = useState(nameOnly)
  const [name, setName] = useState(nameOnly ? initialContact.fullName.trim() : '')
  const [phone, setPhone] = useState('')
  const [duplicate, setDuplicate] = useState<Patient | null>(null)
  const [problem, setProblem] = useState('')
  // «Записать сюда» в подсказке листа ожидания: после записи сервер уберёт эту строку листа
  const [fromWaitlist, setFromWaitlist] = useState<WaitlistEntry | null>(null)
  // «Не записался» (2026-11-30): вместо записи — обращение на этого пациента: что ответил, когда перезвонить, откуда.
  // По умолчанию — обычная запись. Ассистенту обращений нет (сервер — 403); из «Записать» по обращению — не нужно:
  // там «Не записался» — в списке «📞 Перезвонить»
  const canNotBook = onLeadSaved != null && !isAssistant(me) && fromLeadId == null
  const [notBooked, setNotBooked] = useState(false)
  const [reason, setReason] = useState<Reason | null>(null)
  const [callbackDay, setCallbackDay] = useState(() => defaultCallbackDay())
  const [channel, setChannel] = useState<LeadChannel>('CALL')
  // «Записать позже» (бэкенд V383): врач и услуга — из формы, если уже выбраны; день — когда напомнить и примерно записать
  const [laterDoctor, setLaterDoctor] = useState<number | ''>('')
  const [laterService, setLaterService] = useState<number | ''>('')
  const [laterTime, setLaterTime] = useState('')

  // Новый слот (нажали в другое место) — новое время и врач, введённое о пациенте остаётся.
  // Меняем состояние прямо при отрисовке, а не в эффекте: React перерисует сразу, без мигания
  const [shown, setShown] = useState(slot)
  // Подстановка по пациенту (ниже) — для какого слота и пациента уже сделана; snap — поиск ближайшего свободного времени
  const [presetDone, setPresetDone] = useState<{ slot: Slot; patientId: number } | null>(null)
  const [snap, setSnap] = useState<{ slot: Slot; doctorId: number; duration: number } | null>(null)
  // Что сотрудник уже выбрал сам — подстановка по пациенту и плану этого не меняет (данные приходят позже).
  // Состояние — для отрисовки, ref — для ответа поиска свободного времени, пришедшего позже
  const [touched, setTouched] = useState(UNTOUCHED)
  const touchedNow = useRef(UNTOUCHED)
  const touch = (kind: keyof typeof UNTOUCHED) => {
    touchedNow.current = { ...touchedNow.current, [kind]: true }
    setTouched(touchedNow.current)
  }
  // Набранное руками (новый пациент, комментарий, пациент с услугами) — Esc, «назад» и ✕ спросят, а не сотрут посреди звонка
  const typedPatient = adding && initialContact == null && (name.trim() !== '' || phone !== '')
  const chosenByHand = patient != null && initialPatient == null && initialContact == null && touched.service
  useUnsaved(typedPatient || chosenByHand || comment.trim() !== '')
  if (shown !== slot) {
    setShown(slot)
    setDoctorId(slot.doctorId)
    setDate(slot.date)
    setTime(initialTime(slot))
    setNow(false)
    setPast(false)
    setTouched(UNTOUCHED)
    setSnap(null)
    // Ошибка прошлой попытки («Выберите время») к новому слоту не относится
    setProblem('')
  }
  useEffect(() => { touchedNow.current = UNTOUCHED }, [shown])

  const services = useQuery({
    queryKey: ['service-types'],
    queryFn: () => unwrap(api.GET('/api/service-types')),
    staleTime: 5 * 60_000,
    select: (list) => list.filter((s) => s.active !== false),
  })

  // Выбранный пациент: его карточка (уже записан, лечащий врач) и — для «следующего визита» — план лечения. План — медданные:
  // сервер отдаёт его тем, кто видит медкарту (врач, руководитель, ассистент); регистратуре — нет, тогда без этапа
  const card = usePatientCard(patient?.id)
  const seesPlan = seesAllMoney(me) || me.doctorId != null || isAssistant(me)
  // Этапы плана для выбора услуг (2026-11-23, владелец: «записать из „Позвать снова“ — услуги сразу из плана или другая»):
  // тот же запрос и кэш, что у «следующего визита», но для любого выбранного пациента, кто видит план
  const planSteps = useQuery({
    queryKey: ['plan', patient?.id],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/plan', { params: { path: { patientId: patient!.id } } })),
    enabled: patient?.id != null && seesPlan,
    retry: false,
  })
  // Следующий этап для записи — по правилу сервера (GET /plan/next, всем, кто записывает): первый несделанный с услугой
  // прайса, его врач, срок, согласован ли план и этапы той же услуги в этом этапе лечения. Без названия, зуба и диагноза:
  // регистратуре план закрыт; зубы — из плана тем, кто его видит
  const nextWanted = Boolean(shown.next || shown.plan) && patient?.id != null
  const nextStep = useQuery({
    queryKey: ['plan-next', patient?.id],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/plan/next', { params: { path: { patientId: patient!.id } } })),
    enabled: nextWanted,
    retry: false,
  })
  // Подстановка — один раз на слот и пациента, когда пришли данные: врач (лечащий / этапа плана), услуга этапа; время —
  // ближайшее свободное (запросом, ниже). Меняем состояние при отрисовке, как у нового слота выше: без лишнего круга
  const presetKey = patient?.id != null && (shown.soft || shown.next || shown.plan) ? shown : null
  const ready = card.isFetched && (!nextWanted || nextStep.isFetched) && (!nextWanted || !seesPlan || planSteps.isFetched) && services.data != null
  if (presetKey && ready && patient?.id != null && !(presetDone?.slot === presetKey && presetDone.patientId === patient.id)) {
    setPresetDone({ slot: presetKey, patientId: patient.id })
    const bookable = (id?: number) => id != null && doctors.some((d) => d.id === id)
    // «Следующий визит» — всегда по плану; «Записать» из «Пациентов» — если план согласован или в работе
    const next = nextWanted ? nextStep.data : undefined
    const step = presetKey.next || (presetKey.plan && next?.planActive) ? next : undefined
    let doctor = doctorId
    if (!touched.doctor) {
      const pick = [step?.doctorId, presetKey.next ? presetKey.doctorId : treatingDoctorId(card.data)].find(bookable)
      if (pick != null) {
        doctor = pick
        setDoctorId(pick)
      }
    }
    let length = duration
    if (step?.serviceTypeId != null && presetKey.serviceId == null && !touched.service) {
      const sv = servicesOfDoctor(services.data ?? [], me.doctorServices, doctor).find((x) => x.id === step.serviceTypeId)
      if (sv) {
        // Вся группа этапа: два зуба одной услуги в этапе — карточка «× 2»
        const ids = step.stepIds ?? []
        const known = (planSteps.data ?? []).filter((st) => ids.includes(st.id))
        const count = Math.max(1, ids.length)
        setServiceIds([sv.id])
        setPlanPicks(ids.length ? [{
          key: known[0] ? `${sv.id}:${known[0].stage}` : `${sv.id}:next`, serviceId: sv.id, stepIds: ids, count,
          teeth: [...new Set(known.map((st) => st.tooth).filter((t): t is number => t != null))], known: known.length === ids.length,
        }] : [])
        if (sv.durationMinutes && !touched.duration) {
          length = Math.min(sv.durationMinutes * count, 480)
          setDuration(length)
        }
      }
    }
    // Срок этапа раньше предложенного дня — ищем время к сроку (с него, не раньше сегодня)
    const due = step?.dueOn && step.dueOn >= todayIn() && step.dueOn < presetKey.date ? step.dueOn : null
    if (presetKey.next && !touched.time) setSnap({ slot: due ? { ...presetKey, date: due, minutes: null } : presetKey, doctorId: doctor, duration: length })
  }
  useEffect(() => {
    if (!snap) return
    let live = true
    void freeTimeNear(client, snap.doctorId, snap.slot.date, snap.duration, snap.slot.minutes).then((free) => {
      // Пока искали, сотрудник выбрал время сам или открыл другой слот — не трогаем
      if (!live || !free || touchedNow.current.time) return
      setDate(free.date)
      setCalMonth(free.date.slice(0, 7))
      setTime(free.time)
    })
    return () => { live = false }
  }, [snap, client])

  const { search, found } = usePatientSearch(query, !patient)

  // Недавние пациенты — только для «был 5 нояб» в строках найденных (различать тёзок); списком под пустым полем
  // их больше не показываем (владелец 2026-12-10)
  const recent = useQuery({
    queryKey: ['patients', 'recent', null],
    queryFn: () => unwrap(api.GET('/api/patients/recent')),
    enabled: !patient && !adding,
    staleTime: 60_000,
  })
  const lastVisitOf = (id: number) => recent.data?.find((r) => r.id === id)?.lastVisit

  const createPatient = useMutation<Patient, ApiError, { allowDuplicate: boolean }>({
    mutationFn: ({ allowDuplicate }) => unwrap(api.POST('/api/patients', {
      body: { fullName: name.trim(), phone: phoneFromInput(phone), allowDuplicate, birthDate: birthDate || undefined, sourceId: source ? Number(source) : undefined },
    })),
  })
  // Вопрос «Пациент с этим номером уже есть» появляется ниже экрана — показать его, а не молча «не работает» кнопку
  const dupRef = useRef<HTMLDivElement>(null)
  const dupCode = createPatient.error?.code
  useEffect(() => {
    if (dupCode === 'duplicate-patient') dupRef.current?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
  }, [dupCode])

  /** Строка листа ожидания — только пока выбран тот же пациент («Другой» — уже обычная запись). */
  const waitlistId = (p: Patient) => (fromWaitlist && fromWaitlist.patient?.id === p.id ? fromWaitlist.id : undefined)
  const pickWaiting = (e: WaitlistEntry) => {
    setPatient(e.patient ?? null)
    setAdding(false)
    setFromWaitlist(e)
    if (e.durationMinutes) setDuration(e.durationMinutes)
    reveal(submitRef.current, true)
  }

  const [hh, mm] = time.split(':').map(Number)
  const startAt = time ? slotInstant(date, (hh ?? 0) * 60 + (mm ?? 0)) : null
  // Кресло (V210): без поля — кресло врача; другое — только нажатием в блоке «Свободно: …» при конфликте
  const chair = useChairChoice(doctorId, undefined, `${startAt ?? ''}|${duration}`)

  const create = useMutation<Appointment, ApiError, Patient>({
    mutationFn: async (p) => {
      // В часы коллеги по креслу (V187) сервер спросит «Коллега предупреждён?» — «Записать» повторит с подтверждением
      // Кресло занято, а другое свободно (V210) — «записать туда?» и повтор с chairId
      const created = await withChairConfirm((confirm, chairId) => unwrap(api.POST('/api/appointments', {
        body: {
          doctorId,
          patientId: p.id,
          startAt: startAt!,
          durationMinutes: duration,
          serviceTypeId: serviceId === '' ? undefined : serviceId,
          serviceTypeIds: serviceIds.length > 1 ? serviceIds : undefined,
          lines: linesOf(),
          comment: comment.trim() || undefined,
          promoCode: promoCode || undefined,
          confirmChairTime: confirm || undefined,
          fromWaitlistId: waitlistId(p),
          fromLeadId,
          chairId: chairId ?? chair.picked,
          unscheduled: past || undefined,
        },
      })))
      // «Хочет раньше»: запись есть, а освободится время раньше — предложим (лист ожидания).
      // Запись уже создана — не проваливаем её, но и не молчим: скажем, что в лист не попал
      if (wantsEarlier) {
        await unwrap(api.POST('/api/waitlist', { body: { patientId: p.id, doctorId, durationMinutes: duration } })).catch((error: unknown) => {
          void notify(`Запись создана, но в лист ожидания пациент не попал${error instanceof Error && error.message ? `: ${error.message}` : ''}.`
            + ' Добавьте его из карточки приёма — «В лист ожидания».')
        })
      }
      // «⚡ Сейчас» → «Начать приём»: пациент уже в кресле — сразу «В кресле» (сервер отметит и «Пришёл»). Раньше запись
      // оставалась «Записан» с «Опаздывает +5 мин» и «Неявкой» — для того, кто сидит в кресле, нелогично (владелец, 2026-12-18)
      if (now) {
        return unwrap(api.POST('/api/appointments/{id}/in-chair', { params: { path: { id: created.id } }, body: { version: created.version, inChair: true } }))
          .catch(() => created)
      }
      return created
    },
    onSuccess: (a) => {
      // Новая запись — и в «Пациентах» (недавние, карточка, «Позвать на профосмотр»)
      refreshAppointmentData(client, ['patients', 'recall', ...(wantsEarlier || fromWaitlist ? ['waitlist'] : [])])
      onCreated(a, { walkIn })
    },
  })

  // «Не записался»: обращение на пациента — что ответил и когда перезвонить; номер возьмёт сервер из карточки (если есть)
  const saveLead = useMutation<Schemas['LeadView'], ApiError, Patient>({
    mutationFn: (p) => {
      const o = outcome(reason!, callbackDay, comment)
      const later = reason === 'later'
        ? { wantDoctorId: laterDoctor || undefined, wantServiceId: laterService || undefined, wantOn: callbackDay, wantTime: laterTime.trim() || undefined }
        : {}
      return unwrap(api.POST('/api/leads', {
        body: { patientId: p.id, fullName: p.fullName || undefined, channel, wish: o.wish, callbackAt: o.callbackAt, status: o.status, reason: o.reason, ...later },
      }))
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: LEADS })
      void client.invalidateQueries({ queryKey: ['patient-timeline'] })
      onLeadSaved?.(savedText(reason!, callbackDay))
    },
  })

  /** Пациент формы: выбранный или новый (заводим сейчас — с метками). null — не вышло (ошибка уже на экране). */
  const ensurePatient = async (allowDuplicate: boolean): Promise<Patient | null> => {
    if (patient) return patient
    if (!adding) {
      setProblem(query.trim() ? 'Выберите пациента из списка или «＋ Новый пациент»' : 'Введите имя или номер пациента')
      return null
    }
    let who: Patient
    try {
      who = await createPatient.mutateAsync({ allowDuplicate })
      setDuplicate(null)
    } catch (error) {
      // Номер уже есть — скорее всего, тот же человек: предлагаем выбрать его (D19 бэкенда)
      if (error instanceof ApiError && error.code === 'duplicate-patient') {
        setDuplicate((error.problem.patient as Patient | undefined) ?? null)
      }
      return null
    }
    if (newTags.length) {
      // Тот же PUT, что строка меток в карточке пациента; не поставилась — запись всё равно создаём, но скажем
      const failed = (await Promise.all(newTags.map((tagId) => unwrap(api.PUT('/api/patients/{id}/tags/{tagId}', {
        params: { path: { id: who.id, tagId } }, body: { on: true },
      })).then(() => false, () => true)))).some(Boolean)
      void client.invalidateQueries({ queryKey: ['patient-tags'] })
      if (failed) void notify('Пациент добавлен, но не все метки поставились — поставьте их в карточке пациента.')
      setNewTags([])
    }
    setPatient(who)
    setAdding(false)
    return who
  }

  const submitLead = async (allowDuplicate: boolean) => {
    if (!reason) {
      setProblem('Выберите, что ответил пациент')
      return
    }
    const who = await ensurePatient(allowDuplicate)
    if (who) saveLead.mutate(who)
  }

  const submit = async (e: FormEvent, allowDuplicate = false) => {
    e.preventDefault()
    setProblem('')
    create.reset()
    saveLead.reset()
    if (notBooked) {
      await submitLead(allowDuplicate)
      return
    }
    if (!time) {
      setProblem('Выберите время')
      return
    }
    // В прошлое — нельзя (2026-11-30): запас 15 минут — «⚡ Сейчас» и пациент с порога. Сервер проверит так же (422 startAt)
    if (past && startAt && notYet(startAt)) {
      setProblem('Это время ещё не наступило — укажите, во сколько приняли')
      return
    }
    if (!past && startAt && startInPast(startAt)) {
      setProblem(PAST_START_TEXT)
      return
    }
    // Уже записан на этот день (строка «Уже записан на этот день» под именем) — переспросить: двойная запись чаще ошибка
    const same = patient && !walkIn ? activeUpcoming(card.data).find((a) => a.startAt.length > 0 && dateOfInstant(a.startAt) === date) : undefined
    if (same && !(await ask(`${patient!.fullName} уже записан на этот день: ${timeOf(same.startAt)}. Записать ещё одну запись?`, { ok: 'Записать ещё' }))) return
    const who = await ensurePatient(allowDuplicate)
    if (who) create.mutate(who)
  }

  /**
   * Имя и номер из контакта (записная книжка, буфер, бот) → пациент. Номер ищем среди пациентов: тот же
   * номер и то же имя или единственный с этим номером — он; несколько (семья на одном номере) — список
   * найденных по номеру, выбрать; никого — «Новый пациент» с именем и номером. Номер — общим разбором
   * phoneFromText: «+996 555 12-34-56», «0555123456» → «555123456».
   * @return false — номера в тексте нет
   */
  const applyContact = async (contactName: string, raw: string): Promise<boolean> => {
    const number = phoneFromText(raw)
    if (!number) return false
    const list = await unwrap(api.POST('/api/patients/search', { body: { query: number } })).catch(() => [] as Patient[])
    const lower = contactName.trim().toLowerCase()
    const same = (lower ? list.find((p) => p.fullName?.toLowerCase() === lower) : undefined) ?? (list.length === 1 ? list[0] : undefined)
    if (same) {
      setPatient(same)
      setAdding(false)
      return true
    }
    if (list.length > 1) {
      setAdding(false)
      setQuery(number)
      return true
    }
    setAdding(true)
    setDuplicate(null)
    // Имени в контакте нет — введённое не стираем
    setName((n) => contactName.trim() || n)
    setPhone(number)
    return true
  }
  // Круглая кнопка «Выбрать из контактов» в поле номера нового пациента (Android — записная книжка, iPhone — подсказка)
  const nameRef = useRef<HTMLInputElement>(null)
  const contactButton = useContactButton(applyContact, nameRef)

  // Контакт из бота — один раз при открытии формы
  const contactApplied = useRef(false)
  useEffect(() => {
    if (!initialContact || !initialContact.phone || contactApplied.current) return
    contactApplied.current = true
    void applyContact(initialContact.fullName, initialContact.phone.startsWith('+') ? initialContact.phone : `+${initialContact.phone}`)
    // Только при открытии: дальше форма — в руках сотрудника
  }, [initialContact])

  // «＋ Новый пациент «…»»: что ввели в поиск — подставим (номер — в телефон, иначе — в имя)
  const startAdding = () => {
    if (adding) return
    setAdding(true)
    setProblem('')
    const number = query.replace(/\D/g, '').length >= 9 ? phoneFromText(query) : null
    if (number) setPhone(number)
    else if (query.trim()) setName(query.trim())
  }
  // «← назад к поиску»: введённое в поиск остаётся — список найденных снова на месте
  const backToSearch = () => {
    setAdding(false)
    setName('')
    setPhone('')
    setDuplicate(null)
    createPatient.reset()
  }

  const fieldError = (field: string) =>
    create.error?.fieldErrors[field] ?? createPatient.error?.fieldErrors[field]
  // «Выберите время» — только пока время и правда не выбрано (выбрали потом нажатием в свободное окно — ошибки нет)
  const error = (problem === 'Выберите время' && time ? '' : problem)
    || (notBooked && saveLead.error?.message)
    || (create.error && !create.error.fieldErrors.startAt && (walkIn || create.error.code !== 'time-taken') && create.error.message)
    || (createPatient.error && !Object.keys(createPatient.error.fieldErrors).length && createPatient.error.code !== 'duplicate-patient'
      && createPatient.error.message)
  const busy = create.isPending || createPatient.isPending || saveLead.isPending
  const offeredCodes = (promoCodes.data ?? []).filter((p) => p.active !== false && !expired(p, todayIn()))
  // Длительность врач может поставить сам (2026-11-21, владелец: коронки на 3 зуба — 90 минут, а у услуги 30): выбрал
  // вручную — выбор услуг его больше не перетирает; по умолчанию — сумма длительностей услуг
  const durationField = <DurationField value={duration} onChange={(d) => { touch('duration'); setDuration(d) }} />
  // Услуги выбранного врача (выбраны у него — только они, иначе все услуги клиники)
  const activeServices = servicesOfDoctor(services.data ?? [], me.doctorServices, doctorId)
  // Врач сменился (и нажатием в другую колонку), а выбранную услугу он не оказывает — снять выбор и сказать об этом
  // (2026-12-13, владелец: «услуга просто сбрасывается — покажи, что врач её не делает»), с теми, кто делает
  if (services.data && serviceIds.some((id) => !activeServices.some((sv) => sv.id === id))) {
    const dropped = serviceIds.filter((id) => !activeServices.some((sv) => sv.id === id))
    const names = dropped.map((id) => services.data.find((sv) => sv.id === id)?.name).filter(Boolean)
    const who = doctors.find((d) => d.id === doctorId)?.fullName ?? 'Этот врач'
    const can = doctors.filter((d) => d.id !== doctorId && dropped.every((id) => servicesOfDoctor(services.data, me.doctorServices, d.id).some((sv) => sv.id === id)))
    setServiceIds(serviceIds.filter((id) => activeServices.some((sv) => sv.id === id)))
    setDroppedNote(`${who} не делает ${names.length > 1 ? 'услуги' : 'услугу'} ${names.map((n) => `«${n}»`).join(', ')} — снята.`
      + (can.length ? ` Делает: ${can.map((d) => d.fullName).join(', ')}.` : ' Выберите другую услугу.'))
  }
  const picked = serviceIds.map((id) => activeServices.find((sv) => sv.id === id)).filter((sv): sv is Service => sv != null)
  // Карточки плана — только у выбранных услуг (врач сменился и услугу снял — её карточки не в счёт)
  const activePicks = planPicks.filter((p) => serviceIds.includes(p.serviceId))
  const qtyOf = (id: number, picks = activePicks) => Math.max(1, picks.filter((p) => p.serviceId === id).reduce((n, p) => n + p.count, 0))
  const byServices = minutesOf(serviceIds, activeServices, qtyOf)
  const durationHint = touched.duration && byServices > 0 && byServices !== duration && (
    <p className="hint small duration-hint">По услугам — {durationText(byServices)}.{' '}
      <button type="button" className="link" onClick={() => {
        touchedNow.current = { ...touchedNow.current, duration: false }
        setTouched(touchedNow.current)
        setDuration(byServices)
      }}>Вернуть</button></p>
  )
  // Несделанные этапы плана, сгруппированные по услуге прайса и этапу лечения: «Пломба композит · этап 1 · зубы 16, 17» —
  // одно касание добавляет услугу строкой × 2 (повторное — убирает). Этап без услуги из прайса — подсказкой: выбрать вручную
  const planGroups = (() => {
    const open = (planSteps.data ?? []).filter((st) => !st.doneAt).sort((x, y) => x.stage - y.stage)
    const groups: PlanPick[] = []
    for (const st of open) {
      const sv = st.serviceTypeId != null ? activeServices.find((x) => x.id === st.serviceTypeId) : undefined
      if (!sv) continue
      const key = `${sv.id}:${st.stage}`
      let g = groups.find((x) => x.key === key)
      if (!g) groups.push(g = { key, serviceId: sv.id, stepIds: [], teeth: [], count: 0, known: true })
      g.stepIds.push(st.id)
      g.count++
      if (st.tooth != null && !g.teeth.includes(st.tooth)) g.teeth.push(st.tooth)
    }
    const unpriced = open.filter((st) => st.serviceTypeId == null || !activeServices.some((x) => x.id === st.serviceTypeId))
    return { groups, unpriced }
  })()
  const serviceOf = (id: number) => activeServices.find((sv) => sv.id === id)
  const chosenChip = (g: PlanPick) => activePicks.some((p) => p.key === g.key)
  const togglePlanGroup = (g: PlanPick) => {
    const on = chosenChip(g)
    const picks = on ? activePicks.filter((p) => p.key !== g.key) : [...activePicks, g]
    const keep = !on || picks.some((p) => p.serviceId === g.serviceId)
    pickServices(keep ? (serviceIds.includes(g.serviceId) ? serviceIds : [...serviceIds, g.serviceId]) : serviceIds.filter((x) => x !== g.serviceId), picks)
  }
  // Подсказка суммы — сумма цен «от» выбранных услуг × количество (итог считает сервер в «Оплате»)
  const pricedTotal = picked.some((sv) => sv.priceSom) ? picked.reduce((sum, sv) => sum + (sv.priceSom ?? 0) * qtyOf(sv.id), 0) : null
  // Услуги — одним полем с поиском (ServicePicker, 2026-11-20): несколько — чипами с ✕ и «＋ Ещё услуга…»
  const pickServices = (next: number[], picks: PlanPick[] = activePicks) => {
    touch('service')
    setDroppedNote(null)
    const added = next.length > serviceIds.length
    const kept = picks.filter((p) => next.includes(p.serviceId))
    setServiceIds(next)
    setPlanPicks(kept)
    // Длительность — сумма длительностей услуг × количество (дальше её можно поправить), до 8 часов
    const minutes = minutesOf(next, activeServices, (id) => qtyOf(id, kept))
    if (minutes > 0 && !touchedNow.current.duration) setDuration(minutes)
    // Первую услугу выбрали — дальше время (на телефоне сам прокрутим к нему); время уже стоит (нажали в свободное окно,
    // «⚡ Сейчас») — сразу к «Записать»
    if (added && next.length === 1) reveal(walkIn || time ? submitRef.current : timeRef.current, walkIn || Boolean(time))
  }
  /**
   * Строки записи с количеством, зубами и этапами плана — если выбрана хоть одна карточка плана; иначе — как раньше,
   * serviceTypeIds. Две карточки одной услуги (этапы 1 и 2) — одна строка.
   */
  function linesOf() {
    if (activePicks.length === 0) return undefined
    return serviceIds.map((id) => {
      const picks = activePicks.filter((p) => p.serviceId === id)
      if (picks.length === 0) return { serviceTypeId: id }
      const planStepIds = picks.flatMap((p) => p.stepIds)
      if (!picks.every((p) => p.known)) return { serviceTypeId: id, planStepIds }
      // Цена «за один канал» (V335): количество — по каналам этапов, считает сервер
      const perCanal = activeServices.find((sv) => sv.id === id)?.perCanal
      return { serviceTypeId: id, qty: perCanal ? undefined : qtyOf(id), teeth: [...new Set(picks.flatMap((p) => p.teeth))], planStepIds }
    })
  }

  /** «⚡ Сейчас» — включить: сегодня, эта минута, врач по умолчанию; ещё раз — обратно к выбору времени. */
  const toggleNow = () => {
    touch('time')
    setProblem('')
    setPast(false)
    if (now) {
      setNow(false)
      setTime('')
      return
    }
    setNow(true)
    setDate(todayIn())
    setTime(timeText(nowMinutes5()))
    // Врача, которого уже выбрали в форме, не меняем: «Сейчас» — только про время. Врач по умолчанию — если форма
    // открыта без врача
    if (doctorId == null && nowDoctorId != null && doctors.some((d) => d.id === nowDoctorId)) setDoctorId(nowDoctorId)
  }
  /** «Принял без записи»: сегодня, время вписывает сам — во сколько принял. */
  const togglePast = () => {
    touch('time')
    setProblem('')
    setNow(false)
    setTime('')
    setPast(!past)
    if (!past) {
      setDate(todayIn())
      if (doctorId == null && nowDoctorId != null && doctors.some((d) => d.id === nowDoctorId)) setDoctorId(nowDoctorId)
    }
  }

  const doctorFull = doctors.find((d) => d.id === doctorId)?.fullName
  // Итог записи — в шапке и на кнопке: «13:00 · пт 20 нояб · Айгерим Садыкова», «Записать · пт 20 нояб, 13:00»
  const when = `${shortDay(date)}, ${time}`
  const pickDoctor = (id: number) => {
    touch('doctor')
    setDoctorId(id)
  }

  // Компьютер — модалка посередине поверх расписания (владелец 2026-11-30), фон затемнён (layout/PanelModal); телефон — во весь
  // экран, как было. Нажатие на фон не закрывает (data-modal-static): набранное не теряется от случайного клика мимо (закрыть — ✕ или Esc)
  return (
    <>
    <aside className="panel new-appt" aria-label="Новая запись" data-modal-static="">
      <header className="panel-head">
        <div>
          <div className="with-hint"><h2>Новая запись</h2><HelpHint hint="newAppointment" /></div>
          <span className="hint new-appt-where">{notBooked ? 'Без записи — обращение' : [time, shortDay(date), doctors.length > 1 ? doctorFull : null].filter(Boolean).join(' · ')}</span>
        </div>
        <button type="button" className="btn ghost" aria-label="Закрыть" onClick={close}>✕</button>
      </header>
      <form className="form" onSubmit={(e) => void submit(e)} data-advance onKeyDown={advanceOnEnter}>
        <fieldset className="field">
          <legend>Пациент</legend>
          {/* Одно поле «Имя или номер» (2026-11-30, владелец): нашли — выбрать; нет — «＋ Новый пациент «…»» в конце списка.
              Переключателя «Из пациентов | Новый пациент» больше нет: выбирать путь заранее не нужно */}
          {patient ? (
            <>
              <div className="chosen">
                {/* Номер — своей строкой, без «·»: на телефоне он переносится, и точка висела в конце имени */}
                <span className="chosen-who"><strong>{patient.fullName}</strong>
                  {patient.phone && <span className="hint nowrap num">{formatPhone(patient.phone)}</span>}
                  {waitlistId(patient) != null && <span className="hint small">из листа ожидания — после записи уберём из листа</span>}</span>
                <button type="button" className="btn ghost small" onClick={() => setPatient(null)}>Другой</button>
              </div>
              {/* Дата рождения — и у тех, кто давно в базе (владелец, 2026-12-25): нет — вписать здесь же */}
              {patient.id != null && card.data?.patient && <BirthLine key={patient.id} patient={card.data.patient} canEdit kidAge />}
              {/* «⛔ Не записывать» (V353) — предупреждение; записать можно, решает сотрудник */}
              <NoBookingNote patient={card.data?.patient?.noBooking ? card.data.patient : patient} booking />
              {/* Уже записан (на этот день — предупреждение), долг, ⚠ аллергия, когда был */}
              {patient.id != null && <BookingContext patientId={patient.id} me={me} date={date} onOpenAppointment={onOpenAppointment} />}
              {/* Действующая гарантия на прошлую работу — видно ещё при записи: случай может быть гарантийным */}
              {patient.id != null && <WarrantyHint patientId={patient.id} />}
              {/* Метки — сразу при записи: «Друг», «Родственник»… (у найденного в списке меток нет — берём из карточки) */}
              {patient.id != null && <BookingTags me={me} patientId={patient.id} tagIds={card.data?.patient?.tagIds ?? patient.tagIds} />}
            </>
          ) : adding ? (
            <>
              <button type="button" className="link back-to-search" onClick={backToSearch}>← назад к поиску</button>
              {/* key: иначе React взял бы <input> поиска и поменял ему свойства — autoFocus срабатывает только
                  у нового поля, и на телефоне после «＋ Новый пациент» курсора в имени не было */}
              <input key="name" ref={nameRef} aria-label="Имя и фамилия" placeholder="Имя и фамилия" value={name} required autoFocus={!name} enterKeyHint="next"
                autoComplete={iosAutofill() ? 'name' : 'off'}
                onChange={(e) => setName(e.target.value)} />
              <NameNote name={name} error={fieldError('fullName')} />
              <PhoneInput label="Телефон" value={phone} autoFocus={Boolean(name) && !phone} trailing={contactButton.button} autoFillTel={iosAutofill()}
                onChange={(v) => { setPhone(v); setDuplicate(null) }} />
              {contactButton.hint}
              {fieldError('phone') && <p className="error">{fieldError('phone')}</p>}
              {/* Как в тетради (2026-11-30): номер не обязателен — запишем по имени, номер добавят в карточке */}
              {!phone.trim() && !fieldError('phone') && <p className="hint small no-phone-hint">Номера нет под рукой — можно без него: добавите потом в карточке</p>}
              {/* Номер — из записной книжки (круглая кнопка в поле) или буфера, как у поиска: уже есть такой пациент — выберем его */}
              <ContactPick onContact={applyContact} picker={false} />
              {/* Дата рождения — сразу на виду (владелец, 2026-12-25), необязательная */}
              <label className="field"><span>Дата рождения</span>
                <BirthInput label="Дата рождения" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} /></label>
              {fieldError('birthDate') && <p className="error">{fieldError('birthDate')}</p>}
              {/* Остальное о новом пациенте — свёрнуто (2026-11-30, владелец: «программа должна быть простой»). Что выбрано —
                  видно справа в строке */}
              <Fold title="Ещё о пациенте" label="Ещё о пациенте: откуда узнал, метки"
                meta={[source ? 'откуда узнал' : null, newTags.length ? `меток: ${newTags.length}` : null].filter(Boolean).join(' · ')
                  || 'необязательно'}>
                <div className="rare">
                  <label className="field"><span>Откуда узнал о клинике</span>
                    <Select value={source} onChange={(e) => setSource(e.target.value)}>
                      <option value="">Не указано</option>
                      {sourceChoices(sources.data).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                    </Select></label>
                  <BookingTags me={me} tagIds={newTags} onChange={setNewTags} />
                </div>
              </Fold>
              {createPatient.error?.code === 'duplicate-patient' && (
                <div className="duplicate" role="alert" ref={dupRef}>
                  <p>{createPatient.error.message}{duplicate ? `: ${duplicate.fullName}` : ''}</p>
                  {duplicate && (
                    <button type="button" className="btn small" onClick={() => { setPatient(duplicate); setAdding(false); createPatient.reset() }}>
                      Выбрать его
                    </button>
                  )}
                  <button type="button" className="btn small" onClick={(e) => void submit(e, true)}>Это другой человек</button>
                </div>
              )}
            </>
          ) : (
            <>
              <input key="search" type="search" aria-label="Имя или номер" placeholder="Имя или номер" value={query} autoFocus
                onChange={(e) => setQuery(e.target.value)}
                onPaste={(e) => {
                  // Вставили номер (скопированный в Контактах, с именем или без) — как «📋 Вставить номер»
                  const text = e.clipboardData?.getData('text') ?? ''
                  if (!phoneFromText(text)) return
                  e.preventDefault()
                  void applyContact(nameFromText(text), text)
                }} />
              {/* Пустое поле — без списка недавних (владелец 2026-12-10: «не предлагать, а сразу вставить номер»):
                  под полем сразу «📋 Вставить номер» (или «📇 Из контактов»); нашёлся по номеру — выберем его */}
              <ContactPick onContact={applyContact} />
              {found.data && found.data.length > 0 && search.length >= 2 && (
                <ul className="found" aria-label="Найденные пациенты">
                  {found.data.map((p) => (
                    <li key={p.id}>
                      <button type="button" onClick={() => setPatient(p)}>
                        <strong>{p.fullName}</strong>
                        {/* Тёзок различают возраст, последний визит и представитель ребёнка */}
                        <span className="hint found-meta">{foundMeta(p, lastVisitOf(p.id))}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {/* «Как в блокноте» (2026-11-30): ввели имя — нет в списке (или не тот) — одно нажатие, и имя уже в новом
                  пациенте, курсор — в номере (ввели номер — он в телефоне, курсор — в имени). Ничего не нашлось — она одна */}
              {query.trim() && (search.length < 2 || !found.isFetching || found.data) && (
                <button type="button" className="btn new-from-search" onClick={startAdding}>
                  ＋ Новый пациент «{query.trim()}»</button>
              )}
            </>
          )}
        </fieldset>

        {notBooked ? (
          // «Не записался»: без дня, времени и врача — что ответил, когда перезвонить, откуда, комментарий
          <section className="not-booked" aria-label="Обращение без записи">
            <div className="field"><span>Что ответил</span>
              <ReasonChips reasons={NEW_LEAD_REASONS} value={reason} onChange={(r) => {
                setReason(r)
                setProblem('')
                // «Записать позже»: врач и первая услуга — уже выбранные в форме
                if (r === 'later' && laterDoctor === '') {
                  setLaterDoctor(doctorId)
                  if (serviceIds[0] != null) setLaterService(serviceIds[0])
                }
              }} /></div>
            {reason === 'callback' && <CallbackDay value={callbackDay} onChange={setCallbackDay} />}
            {reason === 'later' && (
              <fieldset className="book-later">
                <legend>Записать позже</legend>
                <label className="field"><span>Врач</span>
                  <Select value={laterDoctor} onChange={(e) => setLaterDoctor(e.target.value ? Number(e.target.value) : '')}>
                    <option value="">Любой</option>
                    {(me.doctors ?? []).filter((d) => d.active !== false).map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
                  </Select></label>
                <label className="field"><span>Услуга</span>
                  <Select value={laterService} onChange={(e) => setLaterService(e.target.value ? Number(e.target.value) : '')}>
                    <option value="">Не выбрана</option>
                    {(services.data ?? []).map((sv) => <option key={sv.id} value={sv.id}>{sv.name}</option>)}
                  </Select></label>
                <label className="field"><span>Примерно когда <span className="hint">— в этот день напомним в 10:00</span></span>
                  <DateInput weekday aria-label="Примерно когда" value={callbackDay} min={todayIn()} onChange={(e) => e.target.value && setCallbackDay(e.target.value)} /></label>
                {/* «Через месяц» одним нажатием — без листания календаря на телефоне */}
                <div className="chips-pick" role="group" aria-label="Быстро выбрать день">
                  {LATER_DAYS.map(([days, title]) => {
                    const day = addDays(todayIn(), days)
                    return <button key={days} type="button" className="chip" aria-pressed={callbackDay === day} onClick={() => setCallbackDay(day)}>{title}</button>
                  })}
                </div>
                <label className="field"><span>Время <span className="hint">— необязательно</span></span>
                  <input maxLength={80} placeholder="Например: после 18:00" value={laterTime} onChange={(e) => setLaterTime(e.target.value)} /></label>
              </fieldset>
            )}
            <label className="field"><span>{reason === 'refused' ? 'Почему' : 'Комментарий'} <span className="hint">— необязательно</span></span>
              <textarea rows={2} maxLength={300} placeholder={reason === 'refused' ? 'Например: дорого, далеко' : 'Например: цена импланта, перезвонить после зарплаты'}
                value={comment} onChange={(e) => setComment(e.target.value)} /></label>
            <div className="field"><span id="lead-channel-label">Откуда <span className="hint">— если знаете</span></span>
              <div className="chips-pick" role="group" aria-labelledby="lead-channel-label">
                {CHANNELS.filter(([key]) => key !== 'SITE' && key !== 'RECOMMENDATION').map(([key, title]) => (
                  <button key={key} type="button" className="chip" aria-pressed={channel === key} onClick={() => setChannel(key)}>{title}</button>
                ))}
              </div>
            </div>
          </section>
        ) : <>
        {activeServices.length > 0 && (
          <div className="field"><span>Услуга</span>
            {planGroups.groups.length > 0 && (
              <span className="plan-pick" role="group" aria-label="Из плана лечения">
                <span className="hint small">Из плана лечения — нажмите, чтобы добавить:</span>
                {planGroups.groups.map((g) => (
                  <button key={g.key} type="button" className="plan-pick-item" aria-pressed={chosenChip(g)}
                    onClick={() => togglePlanGroup(g)}>
                    <span className="plan-pick-check" aria-hidden="true">{chosenChip(g) ? '✓' : '＋'}</span>
                    <span className="plan-pick-text">
                      <span className="plan-pick-name">{serviceOf(g.serviceId)?.name}</span>
                      <span className="hint small">этап {g.key.split(':')[1]}{g.teeth.length ? ` · ${g.teeth.length === 1 ? 'зуб' : 'зубы'} ${g.teeth.join(', ')}` : ''}{g.count > 1 ? ` · × ${g.count}` : ''}</span>
                    </span>
                  </button>
                ))}
                {planGroups.unpriced.length > 0 && (
                  <span className="hint small">Нет в прайсе: {planGroups.unpriced.map((st) => `${st.tooth != null ? `${st.tooth} · ` : ''}${st.title ?? 'этап'}`).join('; ')} — выберите услугу ниже.</span>
                )}
              </span>
            )}
            <ServicePicker multiple aria-label="Услуга" services={activeServices} values={serviceIds} prices={!isAssistant(me)}
              placeholder={planGroups.groups.length > 0 ? 'Или другая услуга…' : 'Выберите услугу…'} onChange={pickServices} />
            {droppedNote && <p className="notice tone-bad small service-dropped" role="alert">{droppedNote}</p>}
            {(picked.length > 1 || picked.some((sv) => qtyOf(sv.id) > 1)) && (
              <span className="hint small" data-testid="services-sum">
                {picked.length > 1 ? `${picked.length} услуги` : `${picked[0]!.name} × ${qtyOf(picked[0]!.id)}`} · {durationText(byServices)}
                {pricedTotal != null && !isAssistant(me) ? ` · от ${somText(pricedTotal)}` : ''}
              </span>
            )}
          </div>
        )}
        {/* Врач — до дня и времени: свободное время зависит от врача (UX-аудит 2026-11-20) */}
        {/* До шести врачей — чипами (одно касание на телефоне), больше — списком */}
        {doctors.length <= DOCTOR_CHIPS ? (
          <DoctorChoice doctors={doctors} value={doctorId} duration={duration} nearest={!walkIn} onPick={(id, free) => {
            pickDoctor(id)
            if (!free || time) return
            touch('time')
            setDate(free.date)
            setTime(free.time)
          }} />
        ) : (
          <label className="field">
            <span>Врач</span>
            <Select value={doctorId} onChange={(e) => pickDoctor(Number(e.target.value))}>
              {doctors.map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
            </Select>
          </label>
        )}
        {/* Врачей много — «Ближайшие свободные» по специальности ссылкой; до шести — время уже на кнопках врачей */}
        {!walkIn && doctors.length > DOCTOR_CHIPS && (
          <NearestBySpecialty duration={duration} doctors={doctors}
            onPick={(id, day, t) => { pickDoctor(id); touch('time'); setDate(day); setTime(t); reveal(submitRef.current, true) }} />
        )}
        {/* Пришёл без записи — чипом «⚡ Сейчас» в строке «Когда»: сегодня, эта минута, врач по умолчанию */}
        <div className="field now-pick">
          <span>Когда</span>
          <div className="price-hints" role="group" aria-label="Когда">
            <button type="button" className="chip" aria-pressed={now} onClick={toggleNow}>⚡ Сейчас</button>
            <button type="button" className="chip" aria-pressed={past} onClick={togglePast}>✅ Принял без записи</button>
          </div>
          <HelpHint title="Без записи">«Сейчас» — пациент пришёл и садится в кресло: приём с этой минуты. «Принял без записи» — уже приняли между записями: укажите, во сколько, — визит встанет в расписание даже поверх занятого времени.</HelpHint>
        </div>
        {walkIn ? (
          <div className="row">
            <label className="field"><span>{past ? 'Во сколько приняли' : 'Время'}</span>
              <TimeInput value={time} required min={past ? undefined : earliestTime(todayIn())} onChange={(t) => { touch('time'); setTime(t) }} /></label>
            {durationField}
          </div>
        ) : (
          <div className="row">
            <label className="field"><span>День</span>
              <DateInput weekday short value={date} required marks={freeDays} onMonthView={setCalMonth} min={todayIn()}
                onChange={(e) => { touch('time'); setDate(e.target.value); setTime('') }} /></label>
            {durationField}
          </div>
        )}
        {!walkIn && wide && <WeekDays value={date} doctorId={doctorId} duration={duration}
          onPick={(d) => { if (d !== date) { touch('time'); setDate(d); setTime('') } }} />}

        {durationHint}
        {!walkIn && (
          <div ref={timeRef}><TimePicker key={`${date}-${doctorId}`} grid={wide} date={date} doctorId={doctorId} duration={duration} value={time} notBefore={earliestTime(date)}
            onChange={(t) => { touch('time'); setTime(t); if (t) reveal(submitRef.current, true) }} error={fieldError('startAt') ?? (create.error?.code === 'time-taken' ? create.error.message : null)} /></div>
        )}
        {walkIn && fieldError('startAt') && <p className="error">{fieldError('startAt')}</p>}
        {/* Кресло врача в это время занято (приёмом или часами коллеги) — короткий блок «Свободно: [Кресло 2]»; конфликта
            нет — ничего. Ответ сервера о кресле уже на экране — блока нет */}
        {startAt && !past && <ChairTimeHint doctorId={doctorId} startAt={startAt} duration={duration} chairId={chair.checkId} multi={chair.multi}
          picked={chair.picked} onPickChair={chair.pick} onReset={chair.reset}
          action={now ? 'Начать приём' : 'Записать'} hidden={isChairError(create.error)} />}

        {/* Кто из листа ожидания помещается в это свободное окно — только пока пациент не выбран; никого — блока нет */}
        {!walkIn && !patient && startAt && <WaitlistCandidates doctorId={doctorId} startAt={startAt} onPick={pickWaiting} onBooked={onCreated} />}

        {/* Комментарий — ссылкой «＋ Комментарий», как в карточке приёма: поле — когда нужно (2026-11-30, «просто») */}
        {commentOpen || comment ? (
          <label className="field">
            <span>Комментарий</span>
            <textarea rows={2} maxLength={500} autoFocus={commentOpen && !comment} placeholder="Например: болит справа внизу, придёт с ребёнком" value={comment} onChange={(e) => setComment(e.target.value)} />
          </label>
        ) : (
          <p className="appt-add-links"><button type="button" className="link" onClick={() => setCommentOpen(true)}>＋ Комментарий</button></p>
        )}
        {/* Редкое — свёрнуто в «Ещё»: промокод из рекламы и «Хочет раньше» (лист ожидания). Что выбрано — видно в заголовке */}
        {(offeredCodes.length > 0 || !walkIn) && (
          <Fold title="Ещё" label="Ещё: промокод, лист ожидания"
            meta={[promoCode ? `🎟 ${promoCode}` : null, wantsEarlier && !walkIn ? 'хочет раньше' : null].filter(Boolean).join(' · ')
              || [offeredCodes.length > 0 ? 'промокод' : null, !walkIn ? 'хочет раньше' : null].filter(Boolean).join(', ')}>
            <div className="rare">
              {/* Пациент назвал промокод из рекламы по телефону: выбор из действующих кодов клиники */}
              {offeredCodes.length > 0 && (
                <label className="field"><span>Промокод</span>
                  <Select value={promoCode} onChange={(e) => setPromoCode(e.target.value)}>
                    <option value="">Без промокода</option>
                    {offeredCodes.map((p) => <option key={p.id} value={p.code}>{`🎟 ${p.code}${p.description ? ` · ${p.description}` : ''}`}</option>)}
                  </Select>
                </label>
              )}
              {!walkIn && (
                <label className="check">
                  <input type="checkbox" checked={wantsEarlier} onChange={(e) => setWantsEarlier(e.target.checked)} />
                  Хочет раньше — в лист ожидания: освободится время, предложим
                </label>
              )}
            </div>
          </Fold>
        )}
        </>}
        {canNotBook && (
          <label className="not-booked-switch">
            <input type="checkbox" role="switch" checked={notBooked} onChange={(e) => { setNotBooked(e.target.checked); setProblem(''); saveLead.reset() }} />
            Не записался — сохранить как обращение
          </label>
        )}
        {/* Кнопка прилипает к низу панели (и на компьютере 1440×900, и на телефоне) и называет итог */}
        <div className="new-appt-bar">
          {error && <p className="error" role="alert">{error}</p>}
          <button ref={submitRef} type="submit" className="btn primary" disabled={busy}>
            {busy ? <><Spinner />{notBooked ? 'Сохраняем…' : 'Записываем…'}</> : notBooked ? 'Сохранить обращение'
              : past ? 'Добавить приём' : now ? 'Начать приём' : <>Записать{time && <>{' · '}<span className="new-appt-when">{when}</span></>}</>}
          </button>
        </div>
      </form>
    </aside>
    </>
  )
}

type WaitlistEntry = Schemas['WaitlistView']

/**
 * «Подходит из листа ожидания» — нажали на свободное окно, а его ждут. «Записать сюда» выбирает
 * пациента в форме и ставит его длительность; дальше обычное «Записать» — сервер уберёт его из листа
 * (fromWaitlistId). Уже записан позже — «Перенести сюда»: сервер перенесёт ту запись, а не сделает
 * вторую. WhatsApp — «освободилось время».
 */
function WaitlistCandidates({ doctorId, startAt, onPick, onBooked }: {
  doctorId: number
  startAt: string
  onPick: (e: WaitlistEntry) => void
  onBooked: (a: Appointment) => void
}) {
  const client = useQueryClient()
  const list = useWaitlist()
  const settings = useSettings()
  // Кто подходит — считает сервер (шаг 6Б): врач, длительность в свободном окне, «Когда удобно» пациента (часы, дни
  // недели, даты по Бишкеку) и уже записан — только раньше. Строки — из листа (там «записан на …» для «Перенести сюда»)
  const fitting = useQuery({
    queryKey: ['waitlist-fits', doctorId, startAt],
    queryFn: () => unwrap(api.GET('/api/waitlist/fits', { params: { query: { doctorId, startAt } } })),
    enabled: Boolean(list.data?.length),
  })
  const move = useMutation<Appointment, ApiError, WaitlistEntry>({
    mutationFn: (e) => withChairConfirm((confirm, chairId) => unwrap(api.POST('/api/waitlist/{id}/book',
      { params: { path: { id: e.id } }, body: { doctorId, startAt, confirmChairTime: confirm || undefined, chairId } }))),
    onSuccess: (a) => {
      // Перенесли — окна, счётчики и карточка пациента тоже меняются
      refreshAppointmentData(client, ['waitlist', 'patients', 'recall'])
      onBooked(a)
    },
  })
  const ids = new Set((fitting.data ?? []).map((m) => m.entryId))
  const fits = (list.data ?? []).filter((e) => ids.has(e.id))
  if (!fits.length) return null
  return (
    <section className="candidates" aria-label="Подходит из листа ожидания">
      <h3>Подходит из листа ожидания</h3>
      {fits.map((e) => (
        <div key={e.id} className="candidate">
          <span className="candidate-who">
            <strong>{e.patient?.fullName}</strong>
            <span className="hint small">{e.durationMinutes} мин · {e.upcoming?.startAt ? `записан на ${shortDate(e.upcoming.startAt, true)}` : 'без записи'}</span>
          </span>
          <span className="actions">
            <button type="button" className="btn small" disabled={!settings.data || !contactPhone(e.patient)}
              title={contactPhone(e.patient) ? undefined : 'Нет номера — добавьте его в карточке пациента'}
              onClick={() => openLink(whatsappUrl(contactPhone(e.patient) ?? '', freeSlotText(e.patient?.fullName ?? '', startAt, settings.data?.clinicSignature)))}>WhatsApp</button>
            {e.upcoming ? (
              <button type="button" className="btn small primary" disabled={move.isPending} onClick={() => move.mutate(e)}>Перенести сюда</button>
            ) : (
              <button type="button" className="btn small primary" onClick={() => onPick(e)}>Записать сюда</button>
            )}
          </span>
        </div>
      ))}
      {move.error && <p className="error">{move.error.message}</p>}
    </section>
  )
}
