import { kindText, markText, statusTone } from '../lib/whatsapp'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CommentWithDuplicates } from '../patients/Duplicates'
import { BirthLine } from '../patients/BirthLine'
import { KidInfo } from '../patients/KidInfo'
import { ask } from '../lib/confirm'
import { confirmLeave, guarded } from '../lib/unsaved'
import { contactPhone } from '../lib/guardian'
import { AnamnesisOffer } from './AnamnesisOffer'
import { PatientHistory } from './PatientHistory'
import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { TaskDialog } from '../tasks/TaskDialog'
import { AppointmentLabOrder } from '../lab/AppointmentLabOrder'
import { DocumentPack } from '../print/DocumentPack'
import { LabSection } from '../lab/LabSection'
import { VisitPrescriptions } from './VisitPrescriptions'

import { SourceLine } from '../patients/SourceLine'
import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { useAnamnesis } from '../api/anamnesis'
import { AnamnesisBlock, AnamnesisFilled, MedAlertPill } from '../medical/Anamnesis'
import { QuickAllergy } from '../medical/QuickAllergy'
import { useVisitLayout } from '../lib/visitLayout'
import { VisitSteps } from './VisitSteps'
import { PatientFiles } from '../medical/PatientFiles'
import { WaitlistBox } from '../patients/WaitlistTab'
import { FreedHere } from './FreeWindows'
import { agoText } from '../lib/texts'
import { bookedByText } from '../lib/relations'
import { originText } from '../lib/channels'
import { useClose } from '../lib/useClose'
import { useBigByDefault } from '../lib/fullView'
import { useNowMinutes } from './gridScale'
import { addDays, dateOf, formatPhone, shortDayTitle, minutesOf, slotInstant, somText, timeOf, todayIn } from '../lib/time'
import { ChairEdit, CommentEdit, PromoEdit, Reschedule, Supplies, VisitNote } from './AppointmentExtras'
import { ServiceLines } from './ServiceLines'
import { lockedForMe, serviceLabel } from './lineLabel'
import { useChairs } from '../team/chairs'
import { ActionMenu } from '../layout/ActionMenu'
import { ContactMenu } from './ContactMenu'
import { useAppointmentContacts } from './useAppointmentContacts'
import { DebtRemindForm } from '../cash/DebtRemind'
import { ContinueTreatment } from './ContinueTreatment'
import { VisitTeeth } from './VisitTeeth'
import { ReferralUpcoming } from '../refer/ReferralNote'
import { DepositBox } from './DepositBox'
import { RepeatSeries } from './RepeatSeries'
import { useWaitlist } from '../api/settings'
import { PayReportNote } from './PayReportNote'
import { PaymentBox } from './PaymentBox'
import type { PaidNote } from './PaidNotice'
import { seesDebts, seesPatientDebts, usePatientDebts } from '../lib/debt'
import { mainActionKind, type MainKind } from './mainAction'
import { shortName } from '../lab/text'
import { useMedAlert } from '../lib/medAlerts'
import type { Slot } from './NewAppointmentPanel'
import { StatusPill } from './StatusPill'
import { EditButton } from '../layout/EditButton'
import { TagDots } from '../tags/TagDots'
import { BookingTags } from '../tags/BookingTags'
import { canTag } from '../tags/tags'
import { marksArrival, nextStep, statusOptions, type Reply } from './statusOptions'
import { NOWHERE_TEXT, useRemind } from './useRemind'
import { confirmRemind } from './remindAgain'
import { ReasonSheet } from './ReasonSheet'
import { REASON_TEXT, notifiesPatient, reasonLine, withNextStep, type CancelReason, type NextStep } from './cancelReasons'
import { colleagueMarkText, colleagueTimeOf } from './chairTime'
import { refreshAppointmentData, useAppointmentAction } from './useAppointmentAction'
import { SendBundle } from '../print/SendBundle'
import { BraveDocs } from '../print/BraveCertificate'
import { LessonPicker } from '../learn/LessonButton'
import { Fold } from '../layout/Fold'
import { RebookOffer } from './RebookOffer'
import { canEditDoctor, editableDoctors, isAssistant, mustSendToCashier, seesMoneyOf, seesAllMoney } from '../lib/roles'
import { GoodsBox } from './GoodsBox'
import { cancelledWhen } from './cancelled'
import { HelpHint } from '../help/HelpHint'
import { PlanDone } from './PlanDone'
import { VisitPlan } from './VisitPlan'
import { talkDraft } from './talk/open'
import { VisitTalk } from './talk/VisitTalk'
import { askPlanDone } from './planDoneStore'
import { usePhoneCard } from './usePhoneCard'

// «Направить к коллеге» нужно редко — отдельным чанком
const ReferOut = lazy(() => import('../colleague/ReferOut'))

type Me = Schemas['BookingViewsMe']
type Appointment = Schemas['AppointmentView']
type Patient = Schemas['PatientView']
type Status = NonNullable<Schemas['AppointmentRequestsChangeStatus']['status']>

/**
 * Карточка приёма — сверху вниз: шапка (время, «пт, 20 нояб · Айгерим С.»; 📖 «Показать пациенту») → пациент (имя,
 * номер «Связаться ▾», метка словом, ⚠ аллергия, чипы ❗ / 🧾 долг / ⭐, история одной строкой) → статус пилюлей
 * «🟢 Пришёл ▾» (все статусы одним списком; с 2026-11-20 — под пациентом, по просьбе владельца) и рядом главное
 * действие состояния (mainAction.ts) → блок момента: до прихода — ответ пациента, после — оплата → услуга
 * и комментарий («О записи» свёрнуто после визита); после приёма под оплатой — «Отправить пациенту» (SendBundle) →
 * «Приём» для врача по приоритету: «Альтрон» → продолжение лечения → заметка → «Зубы» → «План лечения» →
 * «Материалы» → «Лаборатория» (заказы приёма с ценой) → «Снимки» (раскрывашками).
 *
 * Только главное (2026-12-11, владелец о карточке на телефоне: «каша… лишние кнопки (задачи) не нужны, оставь только
 * основное»): пустые «＋ …» на карточке не стоят. Всё редкое — в одном «⋯» (`cardMenu`; телефон — внизу или в шапке,
 * компьютер — в шапке): «Новая задача», «Показать пациенту» (было 📖 в шапке) и группа
 * «Добавить» — комментарий, промокод, предоплата, лист ожидания, метки, «откуда узнал», «Продать товар». Нажали —
 * форма открывается в карточке, там же, где потом будет значение. Заполненное (промокод, комментарий, предоплата,
 * метки, «откуда узнал», проданный товар) видно строкой с ✎, как раньше. Одно действие — в одном месте.
 * Приём коллеги — только посмотреть и позвонить. Esc — закрыть.
 *
 * Шаг 3 (опыт Dentist Plus):
 * - телефон — внизу закреплена панель: главное действие состояния одной кнопкой (UX-аудит 2026-11-20: «Напомнить»,
 *   «Подтвердить», «Пришёл», «Начать приём», «Приём состоялся», «Принять оплату» / «Принять доплату» — открывает форму
 *   оплаты, «Записать на следующий визит», «Записать снова») и «⋯» (задача, показать пациенту,
 *   удалить); в ленте эти кнопки тогда не дублируются — «Принять оплату» на экране ровно одна;
 * - вторые действия статуса — строкой кнопок под статусом, и на телефоне, и на компьютере (2026-12-11): заявка —
 *   «🗓️ Другое время / врач» и «Отклонить», записан — «🗓️ Перенести»; форма переноса открывается там же;
 * - компьютер — шаг, «Напомнить» и «Записать снова» — рядом с пилюлей статуса, оплата и «следующий визит» — одной
 *   залитой кнопкой в своём блоке ленты;
 * - «врач» и «регистратура» — одна карточка, разный порядок: врачу своего приёма (и его ассистенту), когда пациент
 *   пришёл, в кресле или приём состоялся сегодня, клиническое («Приём») — сразу под статусом, а услуга, связь,
 *   промокод, «откуда узнал», задачи — ниже, в «О записи». Остальным — как раньше: контакты и оплата сверху.
 */
type Rare = 'deposit' | 'waitlist'

export function AppointmentPanel({ appointment: a, me, onClose, onOpenPatient, onBook, onMedical, intent }: {
  appointment: Appointment
  me: Me
  onClose: () => void
  /** Имя пациента → его карточка в «Пациентах». */
  onOpenPatient?: (patientId: number) => void
  /** «Записать снова» / «на следующий визит» — «Новая запись» на этого пациента. */
  onBook?: (slot: Slot, patient: Patient) => void
  /** «Карта зубов и план лечения ›» прямо с приёма — вся медкарта: зубы, план, анкета, снимки; «Назад» — к приёму. */
  /** @param tab «anamnesis» — сразу вкладка «Анкета» (из пилюли «⚠ Аллергия…») */
  /** visit — медкарта в режиме этого приёма: зубы пишутся в приём (как в карточке), «＋ Услуга на выбранные» — в его счёт */
  onMedical?: (patient: Patient, tab?: 'anamnesis' | 'teeth', visit?: Appointment) => void
  /** Открыли из меню быстрых действий на записи: «Перенести» — сразу форма переноса, «Принять оплату» — к оплате. */
  intent?: 'move' | 'pay'
}) {
  useClose(onClose)
  const client = useQueryClient()
  const action = useAppointmentAction(a)
  // Какая форма открыта внутри карточки: одна за раз, чтобы карточка не превращалась в анкету
  const [editing, setEditing] = useState<'move' | 'service' | 'comment' | 'promo' | 'chair' | null>(
    intent === 'move' && canEditDoctor(me, a.doctorId) && (a.status === 'REQUESTED' || a.status === 'SCHEDULED') ? 'move' : null)
  // «Принять оплату» из меню на записи — прокрутить карточку к оплате (а «Перенести» — к форме переноса)
  const payRef = useRef<HTMLDivElement>(null)
  const moveRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const target = intent === 'pay' ? payRef.current : intent === 'move' ? moveRef.current : null
    target?.scrollIntoView?.({ block: 'center' })
  }, [intent])
  // Только что отметили неявку или отмену — «Вернуть», как было (сервер проверит версию)
  const [undo, setUndo] = useState<{ label: string; previous: Status } | null>(null)
  const close = () => setEditing(null)
  // После переноса или передачи — что сделать дальше (напомнить заново)
  const [moved, setMoved] = useState('')
  const doctors = (me.doctors ?? []).filter((d) => d.active !== false)
  const doctor = (me.doctors ?? []).find((d) => d.id === a.doctorId)
  const date = a.startAt ? dateOf(a.startAt) : todayIn()
  // «Состоялся» сервер разрешает с дня приёма: будущий приём ещё не мог пройти
  const started = date <= todayIn()
  // На компьютере — сразу большой (2026-11-23, владелец: «все модалки сначала большие»); свернули — запомнится
  const [full, toggleFull] = useBigByDefault()
  const [tagging, setTagging] = useState(false)
  // Из «⋯ → Откуда узнал о клинике» и «⋯ → Продать товар» — форма по месту (пустые строки на карточке не стоят)
  const [sourceOpen, setSourceOpen] = useState(false)
  const [selling, setSelling] = useState(false)
  // «⋯ → Повторить запись»: курс или ортодонтия — серия записей вперёд (RepeatSeries)
  const [repeating, setRepeating] = useState(false)
  // Этап приёма: «Альтрон», заметка и материалы — когда приём начинается (за 15 минут), пациент пришёл или приём прошёл;
  // утром карточка дневного приёма короткая: напомнить, перенести, связаться (подсказку «Показать сейчас» убрали 2026-12-11)
  const nowMinutes = useNowMinutes()
  const inChair = date < todayIn() || (date === todayIn() && nowMinutes >= minutesOf(a.startAt) - 15)
  // «Пришёл» (V234) — пациент уже в кресле: заметка, зубы и материалы сразу
  const visitTools = a.status === 'DONE' || (a.status === 'SCHEDULED' && started && (inChair || Boolean(a.arrivedAt)))
  const future = a.startAt ? new Date(a.startAt) > new Date() : false
  const ended = a.endAt ? new Date(a.endAt) < new Date() : false
  const canEdit = canEditDoctor(me, a.doctorId)
  // «📖 Показать пациенту» — строка выбора темы под шапкой, по значку
  const [lesson, setLesson] = useState(false)
  const [referring, setReferring] = useState(false)
  // «＋ Задача» с пациентом этого приёма
  const [taskOpen, setTaskOpen] = useState(false)
  // «Оформить наряд технику» после «Приём состоялся» — тот же заказ, что в разделе «Лаборатория»
  const [labOpen, setLabOpen] = useState(false)
  // «⋯ → Документы пациенту»: договор, план, акт, квитанция, рекомендации этого приёма — одним PDF (2026-12-17)
  const [docsOpen, setDocsOpen] = useState(false)
  const active = a.status === 'REQUESTED' || a.status === 'SCHEDULED'
  const rare = ([
    // Пришёл или в кресле — предоплату не просят, лист ожидания не нужен
    active && !a.arrivedAt && !a.inChairAt && seesMoneyOf(me, a.doctorId) && !a.depositStatus ? 'deposit' : null,
    active && !a.arrivedAt && !a.inChairAt && future && a.patient ? 'waitlist' : null,
  ] as const).filter((x): x is Rare => x != null)
  // «⋯ → Попросить предоплату / В лист ожидания» — форма открывается внизу карточки
  const [extra, setExtra] = useState<Rare | null>(null)
  // «⋯ → Заказ в лабораторию» до прихода пациента
  const [ordering, setOrdering] = useState(false)
  // Пациент уже в листе ожидания — вместо ссылки сразу строка листа (из общего кэша листа)
  const waitlist = useWaitlist(canEditDoctor(me, a.doctorId) && rare.includes('waitlist'))
  const waiting = Boolean(waitlist.data?.some((e) => e.patient?.id === a.patient.id))
  // Аллергия и важное из анкеты — перед лечением, тому, кто видит медкарту (врач приёма, админ)
  // …и ассистенту этого врача (смотрит медкарту, как сервер — ChartService)
  const clinical = seesAllMoney(me) || a.doctorId === me.doctorId
    || Boolean(a.doctorId != null && me.assistantOf?.includes(a.doctorId))
  const anamnesis = useAnamnesis(a.patient.id, clinical && a.status !== 'CANCELLED')
  // Анкета пациенту заранее (AnamnesisOffer): те, кто может отправить ссылку, — и регистратура; только будущий принятый приём
  const [anamnesisNote, setAnamnesisNote] = useState('')
  const anamnesisAsk = canEdit && !isAssistant(me) && a.patient.id != null && a.status === 'SCHEDULED' && future && !a.arrivedAt && !a.inChairAt
  // Подтвердил сам, отметил сотрудник или пациент записался онлайн, а заявку приняли
  const patientConfirmed = a.reply === 'CONFIRMED' || a.source !== 'DOCTOR'
  // «Карта зубов и план лечения ›» — вся медкарта пациента; «Назад» — к приёму
  const medical = clinical && onMedical && a.patient ? () => onMedical(a.patient) : undefined
  const length = a.startAt && a.endAt ? (Date.parse(a.endAt) - Date.parse(a.startAt)) / 60_000 : 30
  // force — вместе с заметкой и оплатой (только владелец Tish; спрашиваем отдельно, что пропадёт)
  const remove = useMutation<unknown, ApiError, boolean>({
    mutationFn: (force) => unwrap(api.DELETE('/api/appointments/{id}', { params: { path: { id: a.id }, query: { force } } })),
    onSuccess: () => {
      // С записью удаляются её оплата и долг — «Касса» и отчёт тоже перечитываются
      refreshAppointmentData(client)
      onClose()
    },
  })

  // Деньги этого приёма: коллеге и «независимому» админу сервер присылает их пустыми — ни сумм, ни кнопок
  const seesMoney = seesMoneyOf(me, a.doctorId)
  // Приём с деньгами сервер не удалит (409 has-records) — сразу говорим, что делать вместо удаления
  const money = [
    a.paidSom ? `оплата ${somText(a.paidSom)}` : null,
    a.debtSom ? `долг ${somText(a.debtSom)}` : null,
    a.paidSom == null && a.chargeSom ? `счёт на кассу ${somText(a.chargeSom)}` : null,
    a.depositStatus === 'RECEIVED' && a.depositSom && !a.paidSom ? `предоплата ${somText(a.depositSom)}` : null,
  ].filter(Boolean)
  const removeQuestion = 'Удалить запись насовсем? Чтобы отменить запись, но сохранить её в истории, выберите статус «Отменён».'
  const forceQuestion = (what: string) => `У записи есть ${what}. Удалить всё вместе с ней? Оплаты пропадут из «Кассы» и отчётов, заметка — из медкарты. Вернуть нельзя.`
  // Владелец Tish: пустую запись — после обычного вопроса; с деньгами или заметкой — после второго,
  // где сказано, что пропадёт (сервер без force отвечает 409 has-records)
  const removeAppointment = async () => {
    if (money.length) {
      if (await ask(forceQuestion(money.join(', ')), { ok: 'Удалить всё', danger: true })) remove.mutate(true)
      return
    }
    if (!await ask(removeQuestion)) return
    remove.mutate(false, {
      onError: (e) => {
        if (e.code !== 'has-records') return
        void ask(forceQuestion('заметка о приёме или отметки зубов'), { ok: 'Удалить всё', danger: true })
          .then((ok) => { if (ok) { remove.reset(); remove.mutate(true) } })
      },
    })
  }

  /**
   * «Приём состоялся»: сказали Альтрону, а «Записать» не нажали — сначала это в карточку, иначе пропало бы вместе с ней.
   * Набранное руками и не сохранённое — спросим, как раньше.
   */
  const finishVisit = async () => {
    const said = talkDraft(a.id)
    if (said) {
      if (!await ask(`Записать в карточку то, что вы сказали (${said.what}), и отметить приём?`, { ok: 'Записать и отметить', cancel: 'Не сейчас' })) return
      // Не записалось — ошибка и список в блоке Альтрона, приём не закрываем
      const saved = await said.store().then(() => true, () => false)
      if (saved) void setStatus('DONE')
      return
    }
    if (confirmLeave()) void setStatus('DONE')
  }
  const setStatus = async (status: Status, opts: { question?: string; undo?: string; reason?: CancelReason | null; note?: string | null; next?: NextStep; notifyPatient?: boolean } = {}) => {
    if (opts.question && !await ask(opts.question)) return
    const previous = a.status as Status
    const next = opts.next && opts.next !== 'NONE' ? opts.next : undefined
    action.mutate({ kind: 'status', body: { version: a.version, status, reason: opts.reason ?? undefined, reasonNote: opts.note ?? undefined, next, notifyPatient: opts.notifyPatient || undefined } }, {
      onSuccess: () => {
        setUndo(opts.undo ? { label: opts.undo, previous } : null)
        // «Состоялся» — спросить, что из плана лечения сделали сегодня (блок ниже, если есть несделанные этапы)
        if (status === 'DONE') askPlanDone(a.id)
      },
    })
  }
  // «Приём состоялся» / «Неявка» по ошибке — приём снова запланирован (сервер не даст, если есть оплата)
  const reopen = async (current: Appointment) => {
    if (!await ask(current.status === 'DONE' ? 'Вернуть приём в запланированные? Отметка «Приём состоялся» снимется.'
      : 'Вернуть приём в запланированные? Отметка «Неявка» снимется.')) return
    action.mutate({ kind: 'undo', body: { version: current.version, previousStatus: 'SCHEDULED' } })
  }
  // «Пришёл» (V234) и ответ пациента «Подтвердил» — отметки у запланированного приёма, не статус на сервере
  const arrive = (arrived: boolean) => action.mutate({ kind: 'arrived', body: { version: a.version, arrived } })
  // «В кресле» (V235) — «Начать приём»: сервер отметит и «Пришёл», если её не ставили
  const seat = (inChair: boolean) => action.mutate({ kind: 'inChair', body: { version: a.version, inChair } })
  // «Опаздывает» (V448): пациент предупредил — в день приёма, пока не пришёл и приём не закончился; null — снять
  const late = (minutes: number | null) => action.mutate({ kind: 'late', body: { version: a.version, minutes: minutes ?? undefined } })
  const lateRow = canEdit && active && date === todayIn() && !a.arrivedAt && !a.inChairAt && !ended
  // «Отменён» / «Неявка» — окно с причинами (V235) вместо простого вопроса
  const [reasonFor, setReasonFor] = useState<'CANCELLED' | 'NO_SHOW' | null>(null)
  // Ответ пациента — пунктом списка статуса (вместо ряда «Подтвердил / Перенос / Нет ответа»). «Просит перенести» —
  // сразу предложить перенос: форма переноса в этой карточке
  const reply = (value: Reply) => action.mutate({ kind: 'reply', body: { version: a.version, reply: value } }, {
    onSuccess: async () => {
      if (value !== 'RESCHEDULE' || !await ask('Пациент просит перенести. Перенести сейчас?', { ok: 'Перенести' })) return
      setMoved('')
      setEditing('move')
      requestAnimationFrame(() => document.querySelector<HTMLElement>('.appt-card .appt-move')?.scrollIntoView?.({ block: 'center', behavior: 'smooth' }))
    },
  })
  const back = (updated: Appointment) => action.mutate({ kind: 'undo', body: { version: updated.version, previousStatus: undo!.previous } },
    { onSuccess: () => setUndo(null) })
  // Названное время или то же, что у этого приёма, — если оно ещё не прошло; иначе форма откроется без времени (сетка свободного)
  const bookAgain = (day: string, at?: string) => {
    if (!a.patient) return
    const said = /^(\d{1,2}):(\d{2})$/.exec(at ?? '')
    const minutes = said ? Number(said[1]) * 60 + Number(said[2]) : minutesOf(a.startAt)
    const past = Date.parse(slotInstant(day, minutes)) < Date.now()
    onBook?.({ doctorId: a.doctorId, date: day, minutes: past ? null : minutes, duration: length }, a.patient)
  }

  // Главная кнопка — одна на карточку (DESIGN.md): после приёма, пока не оплачено, это «Принять оплату»
  const payPending = a.status === 'DONE' && seesMoney && a.paidSom == null
  // Статус — пилюлей со списком; выбор делает то же, что раньше отдельные кнопки: вопросы, «Вернуть», «Что сделали сегодня?»
  // Клиника отмечает приход («Пришёл», «В кресле» — V245); по умолчанию нет: сразу «Приём состоялся» или «Неявка»
  const arrivals = marksArrival(me)
  const statusMenu = canEdit ? statusOptions(a, { started, begun: a.startAt ? new Date(a.startAt) <= new Date() : started, arrivals, paid: a.status === 'DONE' && seesMoney && (a.paidSom != null || a.chargeSom != null) }, {
    schedule: () => void setStatus('SCHEDULED'),
    reopen: () => void reopen(a),
    reply,
    arrive,
    seat,
    // Заметка или назначения набраны, но не сохранены — спросим, а не закроем приём без них
    done: () => void finishVisit(),
    noShow: () => setReasonFor('NO_SHOW'),
    cancel: () => setReasonFor('CANCELLED'),
  }) : null
  const reasonSheet = reasonFor === 'NO_SHOW'
    ? { question: `Отметить неявку: ${a.patient.fullName} не пришёл(ла) на приём? Почему — если знаете:`, ok: 'Отметить неявку', undo: 'Отмечено: неявка' }
    : a.status === 'REQUESTED'
      ? { question: 'Отклонить заявку? Пациенту придёт сообщение. Причина — для отчёта, пациент её не увидит:', ok: 'Отклонить заявку', undo: 'Заявка отклонена' }
      : { question: `Отменить запись ${a.patient.fullName}? Время освободится. Причина — для отчёта:`, ok: 'Отменить запись', undo: 'Запись отменена' }
  // Следующий шаг — одним касанием рядом со статусом: заявка → «Подтвердить», в день приёма → «Приём состоялся»;
  // клиника отмечает приход — до прихода «Пришёл», пришёл — «Начать приём» (В кресле), потом «Приём состоялся»
  const step = nextStep(a, { canEdit, started, ended, arrivals })
  // Без отметок прихода «Неявка» — ссылкой рядом с главной «Приём состоялся», когда время приёма наступило (одна главная
  // кнопка — DESIGN.md); раньше — в списке статусов и в меню записи
  const noShowLink = !arrivals && step?.kind === 'done' && a.status === 'SCHEDULED'
    && (date < todayIn() || nowMinutes >= minutesOf(a.startAt))
  const next = step && { label: step.label, run: {
    confirm: () => void setStatus('SCHEDULED'),
    arrive: () => arrive(true),
    seat: () => seat(true),
    done: () => void finishVisit(),
  }[step.kind] }
  // Долг пациента за все визиты (кто видит «Должников»; врачу — за его приёмы; регистратуре — по всей клинике, она
  // принимает оплату) и за прошлые — без этого приёма
  const debts = usePatientDebts(a.patient.id ?? undefined, seesPatientDebts(me))
  const patientDebt = (debts.data ?? []).reduce((sum, d) => sum + d.debtSom, 0)
  // «Связаться ▾»: позвонить, написать, напомнить о приёме, попросить оценку, напомнить о долге (форма — под статусом)
  const [debtForm, setDebtForm] = useState(false)
  const contacts = useAppointmentContacts(a, { canEdit, debtSom: patientDebt, onDebt: seesDebts(me) && a.patient.id ? () => setDebtForm(true) : undefined, invite: true })
  const earlierDebt = (debts.data ?? []).filter((d) => d.appointmentId !== a.id).reduce((sum, d) => sum + d.debtSom, 0)
  // Приём в рабочих часах коллеги по креслу (V187): слоты дня врача (те же, что у сетки и списка — обычно из кэша)
  const daySlots = useQuery({
    queryKey: ['slots', date, a.doctorId],
    queryFn: () => unwrap(api.GET('/api/slots', { params: { query: { date, doctorId: a.doctorId } } })),
    enabled: a.doctorId != null && a.status !== 'CANCELLED',
  })
  const colleague = colleagueTimeOf(a, daySlots.data?.chairTime)
  const medAlert = useMedAlert(a.patient.id)
  const chairs = useChairs()
  const chairName = chairs.data?.find((c) => c.id === a.chairId)?.name ?? 'кресло'
  // Телефон: нижняя панель с главной кнопкой и «⋯» (на компьютере — как было)
  const phone = usePhoneCard()
  // Порядок блоков по роли: врач этого приёма или его ассистент — на приёме (пришёл, в кресле, состоялся сегодня)
  const ownVisit = a.doctorId != null && (a.doctorId === me.doctorId || Boolean(me.assistantOf?.includes(a.doctorId)))
  const doctorView = ownVisit && canEdit && (
    (a.status === 'SCHEDULED' && started && Boolean(a.arrivedAt || a.inChairAt)) || (a.status === 'DONE' && date === todayIn()))
  // Регистратура на чужом приёме: без материалов и «В лабораторию» на виду, в кресле — ждёт врача (главной кнопки нет)
  const desk = Boolean(me.reception) && !seesAllMoney(me) && !ownVisit
  // «Карточка приёма: по шагам» (выбор сотрудника в «Я → Оформление», по умолчанию «всё сразу») — когда идёт работа врача:
  // те же блоки «Приёма», только полоской шагов «Анамнез → Осмотр → Зубы → Услуги → Итог» (VisitSteps)
  const [visitLayout] = useVisitLayout()
  const stepMode = visitLayout === 'steps' && canEdit && visitTools && clinical && !desk && a.patient.id != null && a.status !== 'CANCELLED'
  // До прихода — ответ пациента («Подтвердил / Перенос / Нет ответа»); пришёл — уже не нужно
  const beforeArrival = a.status === 'SCHEDULED' && !a.arrivedAt && !a.inChairAt

  // Главное действие состояния (UX-аудит 2026-11-20) — одно на карточку: телефон — внизу, компьютер — у пилюли статуса
  // или в своём блоке ленты (оплата, следующий визит)
  const canBook = Boolean(onBook && canEdit && a.patient)
  const thisDebt = a.status === 'DONE' && seesMoney && (a.debtSom ?? 0) > 0
  const kind: MainKind | null = mainActionKind(a, { step, payPending, debt: thisDebt, canBook, canRemind: contacts.remindMain != null, waitsDoctor: desk })
  // Оплата: нижняя «Принять оплату» открывает форму в блоке (ключ — по деньгам приёма, как у самого блока);
  // пока форма открыта, нижней кнопки нет — её «Сохранить» и есть «Принять оплату»
  const payKey = [a.id, a.version, a.paidSom, a.chargeSom, a.debtSom, a.dueOn, a.depositStatus, a.payReportSom].join('-')
  const [payOpen, setPayOpen] = useState<{ at: string; view: 'edit' | 'extra' | 'bill'; transfer?: boolean } | null>(null)
  // «Оплата принята»: что только что приняли. Блок оплаты после ответа сервера пересоздаётся (ключ — деньги приёма), поэтому
  // помнит карточка; сумма приёма с тех пор изменилась или открыт другой приём — подтверждение уже не про это
  const [paidNote, setPaidNote] = useState<PaidNote | null>(null)
  const justPaid = paidNote && paidNote.id === a.id && paidNote.paidSom === (a.paidSom ?? 0) ? paidNote : undefined
  const openNow = payOpen?.at === payKey ? payOpen.view : undefined
  const payMain = kind === 'pay' || kind === 'extra'
  // Врачу на приёме после «Приём состоялся», пока оплата не отмечена, — оплата сразу под статусом, клиническое ниже:
  // заметку и зубы заполняют во время приёма, а следующий шаг — взять оплату (2026-11-30, «просто»)
  const payFirst = doctorView && kind === 'pay'
  const nextVisitDay = () => addDays(date > todayIn() ? date : todayIn(), 7)
  const origin = originText(a.channel)
  const sourceHint = a.bookedBy ? bookedByText(a.bookedBy) : a.source === 'PATIENT' ? `Запись через бота${origin ? ` · ${origin}` : ''}`
    : a.source === 'WEB' && a.viaWhatsApp ? (a.status === 'REQUESTED' ? '💬 Заявка из WhatsApp, номер подтверждён — подтвердите, пациенту придёт «Вы записаны» в WhatsApp' : '💬 Записался через WhatsApp клиники')
    : a.source === 'WEB' ? (a.status === 'REQUESTED' ? `🌐 Заявка ${origin ?? 'с сайта'}, без Telegram — подтвердите звонком` : `🌐 Запись ${origin ?? 'с сайта'}, без Telegram — бот не напомнит`)
      // «Кто записал» (V360 бэкенда): сотрудник, который нажал «Записать»; у старых записей автора нет
      : a.createdBy ? `Записал(а): ${a.createdBy}`
        : null

  // Блоки карточки — одни и те же, меняется только порядок (врач / регистратура)
  // Откуда запись и «напоминание отправлено» — регистратуре сверху, врачу на приёме — в «О записи»
  const patientExtras = (
    <>
      {sourceHint && <p className="hint small">{sourceHint}</p>}
      {a.reminderOpenedAt && a.status === 'SCHEDULED' && <ReminderSent a={a} canEdit={canEdit} />}
      {a.whatsapp && a.status === 'SCHEDULED' && (
        <p className={`hint small wa-mark tone-${statusTone(a.whatsapp.status)}`} title={kindText(a.whatsapp.kind)}>{markText(a.whatsapp)}
          <span className="hint"> · {kindText(a.whatsapp.kind).toLowerCase()}</span></p>
      )}
    </>
  )
  // Комментарий записи («Боится уколов») — врачу на приёме у пациента, остальным — у услуги
  const commentBlock = editing === 'comment' ? <div className="appt-comment-edit"><CommentEdit appointment={a} onDone={close} /></div> : a.comment ? (
    <p className="comment line-edit">
      {/* Пациент написал при самозаписи («Комментарий врачу», V292) — подпись, чтобы не путать со своими заметками */}
      <CommentWithDuplicates comment={a.comment} byPatient={Boolean(a.commentByPatient)} patient={a.patient} me={me} />
      {canEdit && <EditButton label="Изменить комментарий" onClick={() => setEditing('comment')} />}</p>
  ) : null
  // Что за приём: услуга и комментарий — на виду
  const servicesBlock = <ServiceLines appointment={a} me={me} canEdit={canEdit} prices={!isAssistant(me)}
    guess={clinical && !desk && a.patient.id != null && (visitTools || Date.parse(a.startAt) <= new Date().getTime())} />
  const serviceBlock = (
    <>
      {/* Услуги приёма строками (шаг 5А): зубы, количество, цена, ✕ и «＋ Услуга»; прошлый состоявшийся — 🔒.
          Врачу на приёме — в «Приёме» (что делали — клиническое), остальным — здесь, на виду */}
      {!doctorView && servicesBlock}
      {!doctorView && commentBlock}
    </>
  )
  // Промокод ставят в оплате (рядом со скидкой: код может давать скидку) — у состоявшегося приёма тем, кто видит деньги
  const promoInPayment = a.status === 'DONE' && seesMoney
  // О записи — только заполненное (2026-12-11): кресло не врача, промокод, «откуда узнал»; пустое добавляют из «⋯»
  const chairShown = editing === 'chair' || Boolean(chairs.data && chairs.data.length > 1 && a.chairId != null && a.chairManual)
  const sourceShown = canEdit && a.patient.id != null && a.patient.sourceId != null
  const aboutBlock = (chairShown || a.promoCode || sourceShown) ? (
    <div className="appt-about">
        {/* Кресло приёма (V210) — только когда оно не кресло врача (chair_manual): у остальных и так кресло врача; сменить — у предстоящего */}
        {editing === 'chair' ? <ChairEdit appointment={a} onDone={close} /> : chairShown && (
          <p className="line-edit appt-chair"><span><span className="hint">Кресло:</span> 🪑 {chairName}<span className="hint"> · не кресло врача</span></span>
            {canEdit && active && future && <EditButton label="Сменить кресло" onClick={() => setEditing('chair')} />}</p>
        )}
        {/* Промокод рекламы: пациент ввёл в боте или назвал по телефону; нет — «⋯ → Промокод» */}
        {a.promoCode && (editing === 'promo' ? <PromoEdit appointment={a} onDone={close} /> : (
          <p className="line-edit"><span><span className="hint">Промокод:</span> <b>{`🎟 ${a.promoCode}`}</b></span>
            {canEdit && !promoInPayment && <EditButton label="Изменить промокод" onClick={() => setEditing('promo')} />}</p>
        ))}
        {/* Откуда узнал о клинике — выбрано: «… Instagram ✎»; не выбрано — «⋯ → Откуда узнал о клинике» */}
        {sourceShown && <SourceLine patient={a.patient} canEdit compact admin={Boolean(me.admin)} />}
    </div>
  ) : null
  // Регистратуре: услуга и заполненное о записи — строками (раньше после визита сворачивалось в «О записи» из-за «＋ …»)
  const whatSection = (
    <section className="appt-what">
      {serviceBlock}
      {aboutBlock}
    </section>
  )
  const workBlock = (
    <>
      {undo && (
        <div className="undo" role="status">
          <span>{undo.label}</span>
          <button type="button" className="btn small" disabled={action.isPending} onClick={() => back(a)}>Вернуть</button>
        </div>
      )}

      {!canEdit ? (
        <>
          <p className="readonly-note">Приём коллеги — менять может его врач{doctor?.fullName ? ` (${doctor.fullName})` : ''}, ассистент, регистратура или руководитель.</p>
        </>
      ) : (
        <>
          {moved && <p className="tone-ok" role="status">{moved}</p>}
          {/* Ответ пациента — в списке статуса (2026-11-20); здесь — только «напоминать некуда». Врачу на приёме — в «О записи» */}
          {beforeArrival && !doctorView && contacts.nowhere && <p className="hint small" role="note">{NOWHERE_TEXT}</p>}
          {/* Предоплату уже попросили — на виду; ещё не просили — под «Ещё». Ассистенту деньги не показываем */}
          {(a.status === 'REQUESTED' || a.status === 'SCHEDULED') && seesMoney && a.depositStatus && <DepositBox key={a.depositStatus} appointment={a} />}
          {/* «Приведи друга»: скидка видна заранее, дают её в оплате */}
          {(a.status === 'REQUESTED' || a.status === 'SCHEDULED') && seesMoney && <ReferralUpcoming appointment={a} />}

          {a.status === 'CANCELLED' && (
            <>
              {/* Почему (V235) и кто когда отменил (V160) — одной строкой, «Отменён» уже в пилюле:
                  «Перенёс на другое время · отменил(а) пациент в боте, сегодня 09:20»; старые отмены — без «кто» */}
              {cancelText(a) && <p className="cancel-reason">{cancelText(a)}</p>}
              {a.depositStatus === 'RECEIVED' && seesMoney && <p className="tone-wait">Предоплата {somText(a.depositSom ?? 0)} получена — верните пациенту или запишите его снова.</p>}
              {/* Шаг 6Б: это время освободилось, а его ждут из листа ожидания — «Предложить» прямо здесь */}
              {canEdit && <FreedHere appointment={a} me={me} />}
            </>
          )}

          {a.status === 'NO_SHOW' && (
            <>
              {reasonLine(a) && <p className="cancel-reason">{reasonLine(a)}</p>}
              {canEditDoctor(me, a.doctorId) && a.patient.telegram && <RebookOffer appointmentId={a.id} />}
            </>
          )}

          {/* «Что сделали сегодня?» — этапы плана лечения сразу после «Приём состоялся», над оплатой: блоком
              в этой же карточке, а не окном поверх неё. Главная кнопка — у оплаты, если она ещё не принята */}
          {a.status === 'DONE' && <PlanDone appointment={a} me={me} primary={kind == null} onLab={canEdit && !desk ? () => setLabOpen(true) : undefined} />}
          {/* Оплата — сразу после приёма. Ключ — по самим деньгам: оплата на сервере версию приёма не
              меняет, а блок после сохранения должен открыться заново («оплачено», а не форма) */}
          {payPending && earlierDebt > 0 && (
            <p className="appt-debt-hint tone-wait" role="status">🧾 У пациента долг {somText(earlierDebt)} за прошлые визиты — напомните при оплате.</p>
          )}
          {/* Пациент нажал «Я оплатил(а)» на странице оплаты: сверить в банке и подтвердить — та же форма оплаты, «Перевод» */}
          {seesMoney && openNow == null && (
            <PayReportNote a={a} onConfirm={a.status === 'DONE'
              ? () => setPayOpen({ at: payKey, view: a.paidSom != null ? 'extra' : 'edit', transfer: true })
              : undefined} />
          )}
          {a.status === 'DONE' && seesMoney && (
            <div ref={payRef} className="appt-pay appt-pay-anchor">
              <PaymentBox key={`${payKey}-${openNow ?? ''}`} appointment={a} me={me} open={openNow}
                viaTransfer={payOpen?.at === payKey && payOpen.transfer === true} quiet={!payMain || a.payReportSom != null}
                fresh={openNow == null ? justPaid : undefined} onPaid={setPaidNote} />
              {/* Товары (шаг 9Б): продажа щётки или ирригатора — отдельно от оплаты приёма; ассистент оплату не принимает.
                  Проданное — строками здесь; продать — «⋯ → Продать товар», форма — здесь же */}
              {!isAssistant(me) && <GoodsBox appointment={a} addLink={false} adding={selling} onAdding={setSelling} readOnly={mustSendToCashier(me)} />}
            </div>
          )}
          {/* «Записать на следующий визит»: главная — внизу (телефон) или здесь залитой (компьютер); при оплате или
              долге — обычной кнопкой, главная у них — оплата */}
          {a.status === 'DONE' && canBook && !(phone && !stepMode && kind === 'next-visit') && (
            <button type="button" className={!phone && !stepMode && kind === 'next-visit' ? 'btn primary' : 'btn'} onClick={() => bookAgain(nextVisitDay())}>Записать на следующий визит</button>
          )}
        </>
      )}

    </>
  )
  const patientId = a.patient.id
  // До прихода пациента «Лаборатория» видна, только если у него есть заказ («Коронка 36 — у техника»); новый — из «⋯»
  // (владелец, 2026-12-29: «почему до приёма выходит лаборатория отдельно?»). Суммы — врачу и руководителю;
  // регистратуре — только если заказы есть: их делает врач
  const seesExpenses = seesMoney && Boolean(me.admin || me.doctorId != null)
  const canOrderLab = canEdit && !desk && (active || a.status === 'DONE')
  const laboratory = patientId != null && (
    <LabSection appointment={a} me={me} patient={a.patient} doctorId={a.doctorId} money={seesExpenses} 
      canOrder={canOrderLab} quiet={!visitTools} ordering={ordering} onOrdered={() => setOrdering(false)} />
  )
  const teethReadOnly = lockedForMe(a, me) || !(seesAllMoney(me) || (a.doctorId != null && a.doctorId === me.doctorId))
  // «Альтрон» (2026-12-31): врач говорит, что сделал, — услуги, зубы, заметка и назначения встают сами. Поэтому он выше их всех,
  // сразу под статусом; место одно и до «Пришёл», и после — начатый разговор не обрывается. Ждём оплату — она первая, он в
  // «Приёме»; руководителю на чужом приёме — внутри свёрнутой строки
  const altron = canEdit && visitTools && clinical && !desk && a.patient.id != null && (
    <VisitTalk key={a.id} appointment={a} prices={!isAssistant(me)} onNext={canBook ? bookAgain : undefined}
      onFinish={a.status === 'SCHEDULED' && started ? () => { if (confirmLeave()) void setStatus('DONE') } : undefined} />
  )
  const managerFold = Boolean(me.admin) && !ownVisit
  const talkTop = altron && !managerFold && !payFirst
  const altronInside = talkTop ? null : altron
  const stepSection = stepMode && (
    <VisitSteps appointment={a} prices={!isAssistant(me)} phone={phone}
      canFinish={a.status === 'SCHEDULED' && started} finishing={action.isPending} onFinish={() => void finishVisit()}
      before={{ summary: <ContinueTreatment appointment={a} open={a.status === 'SCHEDULED'} onMedical={medical} /> }}
      note={(part) => <VisitNote appointment={a} me={me} part={part} />}
      after={{
        anamnesis: <AnamnesisBlock patientId={patientId} readOnly={isAssistant(me)} compact />,
        exam: <PatientFiles patientId={patientId} readOnly={isAssistant(me)} compact defaultKind="PHOTO" takenOn={date} phone={contactPhone(a.patient)} />,
        teeth: (
          <>
            <VisitTeeth appointment={a} me={me} onMedical={medical} readOnly={teethReadOnly} open />
            <VisitPlan appointment={a} me={me} />
          </>
        ),
        services: (
          <>
            {servicesBlock}
            <VisitPrescriptions appointment={a} />
            <Supplies appointment={a} me={me} />
            {laboratory}
          </>
        ),
        summary: null,
      }} />
  )
  // Блоки «Приёма» — одни и те же; руководителю на чужом приёме — внутри свёрнутой строки
  const teethRow = canEdit && visitTools && clinical && a.patient.id != null
  const visitBlocks = (
    <>
          {altronInside}
          {clinical && <ContinueTreatment appointment={a} open={visitTools && a.status === 'SCHEDULED'} onMedical={teethRow ? medical : undefined} />}
          {/* Строки «Зубы и медкарта» ещё нет (приём не начался: завтра, утром) — медкарта всё равно одной строкой, иначе
              «Приём» у руководителя раскрывался пустым (2026-12-15, владелец: «медкарта не открывается») */}
          {clinical && medical && !teethRow && (
            <button type="button" className="link appt-medical" onClick={medical}>🦷 Медкарта: зубы, план, снимки ›</button>
          )}
          {doctorView && servicesBlock}
          {/* Регистратуре заметку сервер не отдаёт (403) — не спрашиваем */}
          {canEdit && (visitTools || a.status === 'NO_SHOW') && !desk && <VisitNote appointment={a} me={me} />}
          {/* Назначения (V369): препарат, доза, как принимать — лист на печать и кабинет пациента; регистратуре сервер не отдаёт */}
          {canEdit && visitTools && !desk && <VisitPrescriptions appointment={a} />}
          {/* Одна строка «Зубы и медкарта» (2026-12-12, владелец: «а нельзя сразу перейти на зубы в медкарте, а то всё равно в
              медкарте сначала зубы открываются»): нажали — сразу «Зубы» медкарты в режиме этого приёма (отметки идут в приём,
              «＋ Услуга на выбранные» — в его счёт); справа — зубы этого приёма. Отдельных строк «План лечения» и «Снимки» нет.
              Править приём нельзя (закрыт, чужой, ассистент) — медкарта как обычно */}
          {teethRow && (
            <VisitTeeth appointment={a} me={me} onMedical={medical} readOnly={teethReadOnly} title={medical ? 'Зубы и медкарта' : undefined}
              onOpen={medical && onMedical ? guarded(() => onMedical(a.patient, 'teeth', teethReadOnly ? undefined : a)) : undefined} />
          )}
          {/* Приём открыт не из расписания (из карточки пациента) — медкарты рядом нет: план и снимки на месте, как раньше */}
          {visitTools && clinical && a.patient.id != null && !medical && <VisitPlan appointment={a} me={me} />}
          {canEdit && visitTools && clinical && a.patient.id != null && !medical && (
            <PatientFiles patientId={a.patient.id} readOnly={isAssistant(me)} compact defaultKind="PHOTO" takenOn={date} phone={contactPhone(a.patient)} />
          )}
          {/* Материалы списывает врач или ассистент — регистратуре не показываем */}
          {canEdit && visitTools && !desk && <Supplies appointment={a} me={me} />}
          {/* Заказы в лабораторию с ценой — врачу часто, поэтому не под «Ещё» и не только после «состоялся» */}
          {canEdit && visitTools && laboratory}
    </>
  )
  // Руководитель на чужом приёме (не врач и не его ассистент) — клиническое одной строкой «Приём ›», раскрыть — нажатием
  // (2026-12-11, владелец): ему важнее статус и оплата, заметку и зубы ведёт врач. Сам врач приёма видит всё как было
  const visitSection = managerFold ? (
    (clinical || (canEdit && (visitTools || a.status === 'NO_SHOW'))) && a.status !== 'CANCELLED'
      ? <Fold title="Приём" sub={doctor?.fullName ? `заметка, зубы, план — ведёт ${shortName(doctor.fullName)}` : undefined}>
          <div className="appt-visit appt-visit-folded">{stepSection ? <>{altronInside}{stepSection}</> : visitBlocks}</div></Fold>
      : null
  ) : stepSection ? <section className="appt-visit appt-steps" aria-label="Приём">{altronInside}{stepSection}</section> : (
    <>
      {/* «Приём» — работа врача, по приоритету: Альтрон, продолжение лечения, услуги, заметка, зубы, план
          лечения, снимки, материалы, лаборатория. Раскрывашками со счётчиками */}
      {(clinical || (canEdit && (visitTools || a.status === 'NO_SHOW'))) && a.status !== 'CANCELLED' && (
        <section className="appt-visit" aria-label="Приём">
          {visitBlocks}
        </section>
      )}

    </>
  )
  // Нижняя панель телефона: следующий шаг (тот же, что рядом со статусом) или «Принять оплату» — прокрутить к оплате
  // Карточка приёма на экране одна: блок ищем по классу (оплата, форма переноса)
  const scrollTo = (selector: string) => {
    const el = document.querySelector<HTMLElement>(`.appt-card ${selector}`)
    el?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
    el?.querySelector<HTMLElement>('input, button, select, textarea')?.focus({ preventScroll: true })
  }
  const main: { label: string; run: () => void; disabled?: boolean } | null = kind && {
    step: next ? { label: next.label, run: next.run } : null,
    remind: contacts.remindMain,
    reply: { label: 'Подтвердил', run: () => reply('CONFIRMED') },
    pay: { label: mustSendToCashier(me) ? 'Передать на кассу' : 'Принять оплату', run: () => { setPayOpen({ at: payKey, view: mustSendToCashier(me) ? 'bill' : 'edit' }); requestAnimationFrame(() => scrollTo('.appt-pay')) } },
    extra: { label: 'Принять доплату', run: () => { setPayOpen({ at: payKey, view: 'extra' }); requestAnimationFrame(() => scrollTo('.appt-pay')) } },
    'next-visit': { label: 'Записать на следующий визит', run: () => bookAgain(nextVisitDay()) },
    'book-again': { label: 'Записать снова', run: () => bookAgain(todayIn()) },
  }[kind]
  // Оплата — вся в своём блоке и на телефоне (2026-11-21, владелец: «Принять оплату» внизу казалась последней кнопкой,
  // а «Бесплатно» — отдельно сверху): в нижней панели её нет, там следующий шаг и «⋯»
  // По шагам на телефоне внизу — «Дальше ›» шагов; следующий шаг статуса — у пилюли, как на компьютере
  const barMain = main && !payMain && !stepMode ? main : null
  // Компьютер: шаг, «Напомнить», «Подтвердил», «Записать снова» — у пилюли; оплата и следующий визит — в ленте
  // По шагам «Приём состоялся» — кнопка внизу на «Итоге», отдельной кнопки у пилюли нет
  const statusMain = (!phone || stepMode) && main && kind !== 'pay' && kind !== 'extra' && kind !== 'next-visit'
    && !(stepMode && kind === 'step' && step?.kind === 'done') ? main : null
  const noShowButton = (
    <button type="button" className="link appt-noshow" disabled={action.isPending} onClick={() => setReasonFor('NO_SHOW')}>🚷 Неявка</button>
  )
  // Формы «⋯ → Добавить»: открываются внизу карточки (.appt-adding)
  const newPromo = editing === 'promo' && !a.promoCode
  const newSource = sourceOpen && a.patient.id != null && a.patient.sourceId == null
  const depositForm = rare.includes('deposit') && extra === 'deposit'
  const waitlistRow = rare.includes('waitlist') && (waiting || extra === 'waitlist')
  const toAdding = () => requestAnimationFrame(() => scrollTo('.appt-adding'))
  const more = 'Добавить'
  // Вторые действия статуса — на виду, строкой под статусом (2026-12-11, владелец: «если заявка пришла, то перенести и
  // т. д. чуть незаметно прячутся под три точки»): заявка — «🗓️ Другое время / врач» и «Отклонить» (окно с причиной,
  // как в списке статуса), записан — «🗓️ Перенести». В кресле не переносят. В «⋯» этих пунктов нет
  const movable = canEdit && active && !a.inChairAt
  const manyDoctors = editableDoctors(me, doctors).length > 1
  const moveLabel = a.status === 'REQUESTED' ? (manyDoctors ? 'Другое время / врач' : 'Другое время')
    : manyDoctors ? 'Перенести или передать врачу' : 'Перенести'
  const openMove = () => { setMoved(''); setEditing('move'); requestAnimationFrame(() => scrollTo('.appt-move')) }
  const declinable = canEdit && a.status === 'REQUESTED'
  // «⋯» карточки — одно место для всего редкого (2026-12-11): действие живёт только здесь, на карточке его кнопки нет
  const cardMenu = [
    a.patient.id ? { label: 'Новая задача', hint: 'позвонить, напомнить', icon: 'task' as const, onSelect: () => setTaskOpen(true) } : null,
    a.patient.id ? { label: 'Документы пациенту', hint: 'договор, план, акт — одним PDF', icon: 'contract' as const, onSelect: () => setDocsOpen(true) } : null,
    a.patient && a.status !== 'CANCELLED' ? { label: 'Показать пациенту', hint: 'презентация по услуге', icon: 'show' as const, onSelect: () => setLesson(true) } : null,
    canEdit && !desk && !isAssistant(me) && a.patient.id != null && a.status !== 'CANCELLED'
      ? { label: 'Направить к коллеге', hint: 'лист с диагнозом и снимками', icon: 'user' as const, onSelect: () => setReferring(true) } : null,
    canEdit && a.status !== 'CANCELLED' && !a.comment && editing !== 'comment'
      ? { label: 'Комментарий к записи', hint: '«боится уколов», «придёт с мамой»', icon: 'memo' as const, group: more,
          onSelect: () => { setEditing('comment'); requestAnimationFrame(() => scrollTo('.appt-comment-edit')) } } : null,
    // Промокод у состоявшегося приёма ставят в оплате, рядом со скидкой
    canEdit && !promoInPayment && a.status !== 'CANCELLED' && !a.promoCode && editing !== 'promo'
      ? { label: 'Промокод', hint: 'код из рекламы', icon: 'star' as const, group: more, onSelect: () => { setEditing('promo'); toAdding() } } : null,
    canEdit && rare.includes('deposit') && extra !== 'deposit'
      ? { label: 'Попросить предоплату', icon: 'pay' as const, group: more, onSelect: () => { setExtra('deposit'); toAdding() } } : null,
    canOrderLab && !visitTools && patientId != null
      ? { label: 'Заказ в лабораторию', icon: 'tooth' as const, group: more, onSelect: () => setOrdering(true) } : null,
    canEdit && rare.includes('waitlist') && !waiting && extra !== 'waitlist'
      ? { label: 'В лист ожидания', hint: 'хочет раньше', icon: 'clock' as const, group: more, onSelect: () => { setExtra('waitlist'); toAdding() } } : null,
    canEdit && a.status !== 'CANCELLED' && a.patient.id != null && !repeating
      ? { label: 'Повторить запись', hint: 'курс, ортодонтия', icon: 'repeat' as const, group: more, onSelect: () => { setRepeating(true); toAdding() } } : null,
    canTag(me) && a.status !== 'CANCELLED' && !tagging
      ? { label: 'Метки пациента', hint: (a.patient.tagIds?.length ?? 0) > 0 ? 'изменить' : 'ВИП, боится, друг…', icon: 'tag' as const, group: more,
          onSelect: () => { setTagging(true); requestAnimationFrame(() => scrollTo('.appt-tagging')) } } : null,
    canEdit && a.patient.id != null && a.patient.sourceId == null && !sourceOpen
      ? { label: 'Откуда узнал о клинике', hint: 'для отчёта о рекламе', icon: 'user' as const, group: more, onSelect: () => { setSourceOpen(true); toAdding() } } : null,
    // «Оплату принимает только регистратура»: товар — тоже деньги в кассу, врач его не продаёт (сервер откажет)
    a.status === 'DONE' && seesMoney && !isAssistant(me) && !mustSendToCashier(me) && !selling
      ? { label: 'Продать товар', hint: 'щётка, паста — отдельно от оплаты', icon: 'pay' as const, group: more,
          onSelect: () => { setSelling(true); requestAnimationFrame(() => scrollTo('.goods-box')) } } : null,
    // Удалить насовсем — только владелец Tish (клиники отменяют)
    me.owner ? { label: 'Удалить запись', icon: 'trash' as const, danger: true, onSelect: () => void removeAppointment() } : null,
  ].filter((x): x is NonNullable<typeof x> => x != null)

  return (
    <>
    <aside className={full ? 'panel panel-full appt-card' : 'panel panel-side appt-card'} aria-label="Карточка приёма">
      {/* Шапка: когда и у кого — коротко, без переноса («пт, 20 нояб · Айгерим С.»); справа — показать пациенту, на весь
          экран, закрыть */}
      <header className="panel-head">
        <div className="appt-when">
          <div className="with-hint"><h2>{timeOf(a.startAt)}–{timeOf(a.endAt)}</h2><HelpHint hint="appointment" /></div>
          <span className="hint appt-day">{shortDayTitle(date)}{doctors.length > 1 && doctor ? <> · <span className="nowrap">врач {shortName(doctor.fullName ?? '')}</span></> : null}</span>
        </div>
        <div className="panel-head-actions">
          {/* «⋯» — всё редкое карточки одним меню (2026-12-11): на компьютере — здесь, на телефоне — внизу у главной кнопки,
              а без неё — здесь. «Показать пациенту» (было 📖) — тоже в нём */}
          {(!phone || !barMain) && cardMenu.length > 0 && (
            <ActionMenu label="Ещё действия" buttonLabel="Ещё действия" className="btn ghost more-actions-btn" content="⋯" caret={false} align="right"
              title={`${timeOf(a.startAt)} · ${a.patient.fullName}`} disabled={remove.isPending} items={cardMenu} />
          )}
          <button type="button" className="btn ghost panel-expand" aria-pressed={full} onClick={toggleFull}
            aria-label={full ? 'Свернуть карточку' : 'Карточка на весь экран'} title={full ? 'Свернуть в колонку справа — расписание рядом' : 'Окном посередине'}>{full ? '⤡' : '⤢'}</button>
          <button type="button" className="btn ghost" aria-label="Закрыть" onClick={onClose}>✕</button>
        </div>
      </header>
      {lesson && a.patient && (
        <LessonPicker key={`${a.id}-${a.serviceName ?? ''}`} serviceName={a.serviceName} patientId={a.patient.id} appointmentId={a.id} onClose={() => setLesson(false)} />
      )}
      {referring && a.patient.id != null && (
        <Suspense fallback={null}>
          <ReferOut patient={{ id: a.patient.id, fullName: a.patient.fullName, birthDate: a.patient.birthDate }} doctorName={doctor?.fullName} appointmentId={a.id}
            teeth={[...new Set((a.services ?? []).flatMap((s) => s.teeth))]} onClose={() => setReferring(false)} />
        </Suspense>
      )}

      {/* Пациент — сразу под шапкой (по просьбе владельца, 2026-11-20): имя (→ его карточка), номер «Связаться ▾», метка
          словом, аллергия, чипы, история одной строкой. Статус — ниже */}
      <section className="appt-patient" aria-label="Пациент">
        <div className="appt-who">
          {onOpenPatient && a.patient.id
            ? <button type="button" className="link patient-name" onClick={() => onOpenPatient(a.patient.id)}>{a.patient.fullName} ›</button>
            : <strong className="patient-name">{a.patient.fullName}</strong>}
          {/* Номер — он же «📞 Связаться ▾»: позвонить, WhatsApp, напомнить, попросить оценку, долг (2026-11-19) */}
          {contacts.items.length
            ? <ContactMenu items={contacts.items} className="link appt-phone"
                content={a.patient.phone
                  // Заявку часто подтверждают звонком — у номера 📞, чтобы было видно: нажать — позвонить (2026-12-11)
                  ? <>{a.status === 'REQUESTED' && <span aria-hidden="true">📞 </span>}<span className="num">{formatPhone(a.patient.phone)}</span></>
                  : <><span aria-hidden="true">📞 </span>Связаться</>} />
            : a.patient.phone && <span className="num">{formatPhone(a.patient.phone)}</span>}
          {/* Записали без номера (V274): добавить — в карточке пациента */}
          {!contactPhone(a.patient) && !a.patient.telegram && (onOpenPatient && a.patient.id
            ? <button type="button" className="link appt-add-phone" onClick={() => onOpenPatient(a.patient.id)}>＋ Добавить номер</button>
            : <span className="hint">без номера</span>)}
        </div>
        {/* Метки пациента одной строкой, по важности: ⚠ аллергия из анкеты (кто видит медкарту; нажать — весь список и
            «Анкета ›»), ✏️ здоровье изменилось (ответ в боте), ❗ важно для врача (кому анкета закрыта), 🧾 долг, ⭐ ВИП, своя метка клиники словом (V239) */}
        {(() => {
          const pill = clinical && a.status !== 'CANCELLED'
            ? <MedAlertPill an={anamnesis.data} onOpen={onMedical ? () => onMedical(a.patient, 'anamnesis') : undefined} /> : null
          // ❗ без текста — тем, кому пилюля не видна: регистратуре, коллеге; анкета не открылась (403) — тоже чип
          const showAlert = Boolean(medAlert && a.status !== 'CANCELLED' && !(clinical && anamnesis.isSuccess))
          const showDebt = patientDebt > 0 && a.status !== 'CANCELLED' && !payPending
          const tags = (a.patient.tagIds?.length ?? 0) > 0
          // Пациент ответил в боте «Да, изменилось» (V435 бэкенда) и анкету ещё не заполнил — уточнить до лечения; нажать — анкета
          const changed = clinical && a.status !== 'CANCELLED' && anamnesis.data?.botAnswer === 'CHANGED'
          // «＋ Аллергия» прямо в приёме: пациент назвал аллергию у кресла — запись в ту же анкету, без ухода из карточки (ассистент анкету не правит)
          const quick = clinical && a.status !== 'CANCELLED' && !isAssistant(me) && a.patient.id != null && anamnesis.data
            ? <QuickAllergy patientId={a.patient.id} an={anamnesis.data} /> : null
          // Анкета не открылась — не «чистая карточка»: врач должен знать, что аллергии не видны
          const failed = clinical && a.status !== 'CANCELLED' && anamnesis.isError
          if (!pill && !quick && !failed && !changed && !showAlert && !showDebt && !a.patient.vip && !tags) return null
          return (
            <div className="appt-marks">
              {pill}
              {quick}
              {failed && <span className="chip s-bad appt-mark" role="alert"><span className="ico" aria-hidden="true">⚠</span>Анкета не загрузилась — аллергии не видны</span>}
              {changed && (onMedical
                ? <button type="button" className="med-pill" title="Пациент ответил в боте: в здоровье есть изменения — уточните перед лечением"
                  onClick={() => onMedical(a.patient, 'anamnesis')}><span aria-hidden="true">✏️</span><span className="med-pill-text">Здоровье изменилось</span></button>
                : <span className="med-pill" role="note" title="Пациент ответил в боте: в здоровье есть изменения — уточните перед лечением"><span aria-hidden="true">✏️</span><span className="med-pill-text">Здоровье изменилось</span></span>)}
              {showAlert && <span className="chip s-bad appt-mark" role="note" title={medAlert?.text ?? 'Есть отметки в анкете: аллергия, болезни — видит врач'}><span className="ico" aria-hidden="true">❗</span>Важно для врача</span>}
              {/* Долг пациента — на виду, пока он записан или пришёл; после «Приём состоялся» — подсказка у оплаты */}
              {showDebt && <span className="chip s-bad appt-debt" role="note"><span className="ico" aria-hidden="true">🧾</span>Долг {somText(patientDebt)}</span>}
              {a.unscheduled && <span className="chip appt-mark" role="note"><span className="ico" aria-hidden="true">🚶</span>Принят без записи</span>}
              {a.patient.vip && <span className="chip appt-mark" role="note" title="ВИП — особое внимание"><span className="ico" aria-hidden="true">⭐</span>ВИП</span>}
              <TagDots patient={a.patient} named />
            </div>
          )
        })()}
        {/* «Анкеты нет · Отправить анкету» (2026-12-12, владелец): тихая строка, пока приём не подтверждён; подтвердил —
            предложение под статусом. Заполнил — строка пропадает и на следующих приёмах не появляется */}
        {anamnesisAsk && <AnamnesisOffer appointment={a} place="line" confirmed={patientConfirmed} note={anamnesisNote} onNote={setAnamnesisNote} />}
        {/* Заполнил — видно и без важных ответов: «✓ Анкета заполнена 29 дек, пациентом · важного нет» (владелец, 2026-12-29) */}
        {a.patient.id != null && a.status === 'SCHEDULED' && (clinical || anamnesisAsk) && (
          <AnamnesisFilled patientId={a.patient.id} an={anamnesis.data} clinical={clinical} onOpen={onMedical ? () => onMedical(a.patient, 'anamnesis') : undefined} />
        )}
        {/* Метки после записи (2026-11-24): «⋯ → Метки пациента» раскрывает те же чипы-переключатели, что в «Новой
            записи» (руководитель и регистратура); поставленные — словом в строке выше */}
        {canTag(me) && a.status !== 'CANCELLED' && tagging && (
          <div className="appt-tagging">
            <BookingTags me={me} patientId={a.patient.id} tagIds={a.patient.tagIds} />
            <button type="button" className="link" onClick={() => setTagging(false)}>Готово</button>
          </div>
        )}
        {/* История одной строкой */}
        <div className="appt-history-row">
          <PatientHistory appointment={a} me={me} />
        </div>
        <KidInfo patient={a.patient} canEdit={canEdit} />
        <BirthLine key={a.patient.id} patient={a.patient} canEdit={canEdit} />
        {/* Врачу на приёме комментарий записи («Боится уколов») — здесь, у пациента, а не в свёрнутой «О записи» */}
        {doctorView && commentBlock}
      </section>

      {/* Статус пилюлей и рядом главное действие (компьютер; телефон — внизу) */}
      <div className="appt-status-row">
        <StatusPill appointment={a} options={statusMenu} disabled={action.isPending} />
        {statusMain && <button type="button" className={stepMode ? 'btn' : 'btn primary'} disabled={action.isPending || statusMain.disabled} onClick={statusMain.run}>{statusMain.label}</button>}
        {(statusMain || stepMode) && kind === 'step' && noShowLink && noShowButton}
        {/* «Перенести» — в строке статуса, коротко (2026-12-12, владелец: «длину поправь или в одну строку»): полное
            название (с «передать врачу») — в aria-label, видимый текст входит в него; врача меняют в той же форме */}
        {movable && editing !== 'move' && (
          <button type="button" className="btn appt-move-btn" aria-label={moveLabel} onClick={openMove}>
            {a.status === 'REQUESTED' ? 'Другое время' : 'Перенести'}
          </button>
        )}
      </div>
      {anamnesisAsk && editing !== 'move' && <AnamnesisOffer appointment={a} place="offer" confirmed={patientConfirmed} note={anamnesisNote} onNote={setAnamnesisNote} />}
      {lateRow && <LateRow minutes={a.lateMinutes ?? null} disabled={action.isPending} onLate={late} />}
      {declinable && editing !== 'move' && (
        <div className="appt-second" role="group" aria-label="Другие действия">
          <button type="button" className="btn" disabled={action.isPending} onClick={() => setReasonFor('CANCELLED')}>Отклонить</button>
        </div>
      )}
      {/* Форма переноса — здесь же, под статусом: открылась там, где нажали */}
      {editing === 'move' && <div ref={moveRef} className="appt-move"><Reschedule appointment={a} me={me} onDone={(text) => { close(); setMoved(text ?? '') }} /></div>}
      {reasonFor && (
        <ReasonSheet kind={reasonFor} question={reasonSheet.question} ok={reasonSheet.ok} onClose={() => setReasonFor(null)}
          notify={notifiesPatient(a, reasonFor)}
          onPick={(reason, note, next, notifyPatient) => {
            setReasonFor(null)
            void setStatus(reasonFor, { undo: withNextStep(reasonSheet.undo, next), reason, note, next, notifyPatient })
          }} />
      )}
      {contacts.inviteSheet}
      {contacts.error && <p className="error" role="alert">{Object.values(contacts.error.fieldErrors ?? {})[0] ?? contacts.error.message}</p>}
      {debtForm && a.patient.id && <DebtRemindForm patientId={a.patient.id} name={a.patient.fullName} onDone={() => setDebtForm(false)} />}
      {colleague && (
        <p className="appt-chair-mark" role="note"><span aria-hidden="true">🪑 </span>{colleagueMarkText(colleague)}</p>
      )}
      {/* Заказы в лабораторию; примерка на этот приём, а работа не пришла — предупреждение и «WhatsApp технику». До приёма — здесь,
          наверху (успеть позвонить технику); на приёме и после — в секции «Приём» */}
      {canEdit && !visitTools ? laboratory : null}
      {!doctorView && patientExtras}
      {/* Оценка и отзыв пациента — всем, и врачу на приёме */}
      {a.rating != null && (
        <p className="rating" aria-label={`Оценка пациента: ${a.rating} из 5`}><span className="rating-stars">{'★'.repeat(a.rating)}{'☆'.repeat(5 - a.rating)}</span> <span className="hint">оценка пациента{a.ratingVia === 'PAGE' ? ' · по ссылке' : ''}</span></p>
      )}
      {a.reviewComment && <blockquote className="review-comment"><span className="hint">Пациент написал:</span><br />{a.reviewComment}</blockquote>}

      {talkTop && altron}
      {!doctorView && whatSection}
      {doctorView && !payFirst && visitSection}
      {workBlock}
      {(!doctorView || payFirst) && visitSection}
      {/* «Отправить пациенту» — после работы врача (зубы, план, заметка), а не над ними (владелец, 2026-12-06): в сообщение
          уходит то, что отмечено на приёме. Квитанция, акт, памятка, сообщение врача и план — галочками и одной кнопкой */}
      {/* Свёрнуто строкой «📤 Отправить пациенту ›» (2026-12-11, владелец): нажали — квитанция, акт, памятка, сообщение */}
      {a.status === 'DONE' && canEdit && <SendBundle appointment={a} me={me} folded />}
      {/* «Смелый пациент» (V310 бэкенда): ребёнку младше 12 — печать и «Отправить родителю»; сервер решает, кому */}
      {a.status === 'DONE' && canEdit && <BraveDocs appointment={a} />}

      {/* Врачу на приёме — запись и связь ниже клинического, свёрнуто: услуга, промокод, откуда узнал */}
      {doctorView && (
        <Fold title="О записи" label="О записи" meta={serviceLabel(a)}>
          <div className="appt-about">
            {whatSection}
            {beforeArrival && contacts.nowhere && <p className="hint small" role="note">{NOWHERE_TEXT}</p>}
            {patientExtras}
          </div>
        </Fold>
      )}


      {/* Добавленное из «⋯» (2026-12-11): пустых «＋ …» на карточке нет — форма открывается здесь, внизу.
          Уже в листе ожидания — строка листа; попрошенная предоплата — блоком выше */}
      {canEdit && (newPromo || newSource || depositForm || waitlistRow || repeating) && (
        <div className="rare appt-adding">
          {newPromo && <PromoEdit appointment={a} onDone={close} />}
          {newSource && <SourceLine patient={a.patient} canEdit compact admin={Boolean(me.admin)} startOpen onClose={() => setSourceOpen(false)} />}
          {repeating && <RepeatSeries appointment={a} onClose={() => setRepeating(false)} />}
          {depositForm && <DepositBox key="none" appointment={a} asking onCancel={() => setExtra(null)} />}
          {waitlistRow && a.patient && (
            <div className="sub-form"><WaitlistBox patient={a.patient} me={me} defaultMinutes={length} onCancel={() => setExtra(null)} /></div>
          )}
        </div>
      )}
      {(action.error ?? (remove.error?.code === 'has-records' ? null : remove.error)) && <p className="error" role="alert">{(action.error ?? remove.error)!.message}</p>}
      {taskOpen && a.patient.id ? (
        <TaskDialog patient={{ id: a.patient.id, fullName: a.patient.fullName }} appointmentId={a.id} onClose={() => setTaskOpen(false)} />
      ) : null}
      {docsOpen && a.patient.id ? (
        <DocumentPack patientId={a.patient.id} appointmentId={a.status === 'DONE' ? a.id : undefined} phone={contactPhone(a.patient)}
          onClose={() => setDocsOpen(false)} />
      ) : null}
      {labOpen && a.patient.id ? (
        <AppointmentLabOrder me={me} appointment={a} onClose={() => setLabOpen(false)} />
      ) : null}
      {/* Телефон: следующий шаг и «⋯» — внизу карточки, всегда под пальцем (над безопасной зоной iPhone) */}
      {/* Главной кнопки нет — нижней панели тоже нет (2026-11-23, владелец: «снизу пустота» — одна «⋯» на всю ширину):
          «⋯» — в шапке карточки */}
      {phone && barMain && (
        <div className="appt-bar" role="toolbar" aria-label="Действия с приёмом">
          {barMain && <button type="button" className="btn primary appt-bar-main" disabled={action.isPending || barMain.disabled} onClick={barMain.run}>{barMain.label}</button>}
          {barMain && kind === 'step' && noShowLink && noShowButton}
          {cardMenu.length > 0 && (
            <ActionMenu label="Ещё действия" buttonLabel="Ещё действия" className="btn appt-bar-more" content="⋯" caret={false} align="right"
              title={`${timeOf(a.startAt)} · ${a.patient.fullName}`} disabled={remove.isPending} items={cardMenu} />
          )}
        </div>
      )}
    </aside>
    </>
  )
}

/** «Напоминание отправлено …» и «не ушло?» — снять отметку, если сообщение так и не отправили. */
function ReminderSent({ a, canEdit }: { a: Appointment; canEdit: boolean }) {
  // «не ушло?» заменено на «Отправить ещё» (2026-11-21, владелец): повтор тем же путём — бот, иначе WhatsApp, с вопросом
  const r = useRemind(a)
  const [sent, setSent] = useState('')
  const again = () => void confirmRemind(a).then((ok) => {
    if (!ok) return
    setSent('')
    if (r.viaBot) r.telegram(() => setSent('Напоминание отправлено в Telegram'))
    else if (r.whatsapp()) setSent(r.whatsappNotice)
  })
  const can = canEdit && (r.viaBot || Boolean(r.phone))
  return (
    <>
      <p className="hint">Напоминание отправлено {agoText(a.reminderOpenedAt!)}, в {timeOf(a.reminderOpenedAt!)}
        {can && <> · <button type="button" className="link" disabled={r.pending || (!r.viaBot && r.text == null)} onClick={again}>Отправить ещё</button></>}</p>
      {sent && <p className="hint small tone-ok" role="status">{sent}</p>}
      {r.action.error && <p className="error" role="alert">{r.action.error.message}</p>}
    </>
  )
}

/**
 * Отмена одной строкой (UX-аудит 2026-11-20): «Перенёс на другое время · отменил(а) пациент в боте, сегодня 09:20».
 * «Отменён» уже написан в пилюле статуса. Причины нет — «Отменил(а) …»; ни причины, ни «кто» (старые отмены) — null.
 */
function cancelText(a: Appointment): string | null {
  const reason = a.cancelReason ? `${REASON_TEXT[a.cancelReason]}${a.cancelNote ? ` — ${a.cancelNote}` : ''}` : null
  const who = a.cancelledBy || a.cancelledAt
    ? [a.cancelledBy ?? 'кто — не записано', a.cancelledAt ? cancelledWhen(a.cancelledAt, { sayToday: true }) : null].filter(Boolean).join(', ')
    : null
  if (reason && who) return `${reason} · отменил(а) ${who}`
  return reason ?? (who ? `Отменил(а) ${who}` : null)
}

const LATE_CHOICES = [5, 10, 15, 30]

/**
 * «Опаздывает» (V448, идея из разбора Dentas): пациент позвонил «опоздаю на 15 минут» — одно нажатие, в расписании видно
 * «⏰ +15 мин». Отметили — строка «⏰ Опаздывает на 15 мин» и «Снять»; «Пришёл» снимает отметку сам (сервер).
 */
function LateRow({ minutes, disabled, onLate }: { minutes: number | null; disabled: boolean; onLate: (m: number | null) => void }) {
  if (minutes != null) {
    return (
      <p className="appt-late" role="status">
        <span className="appt-late-mark">⏰ Опаздывает на {minutes} мин</span>
        <button type="button" className="link" disabled={disabled} onClick={() => onLate(null)}>Снять</button>
      </p>
    )
  }
  return (
    <div className="appt-late" role="group" aria-label="Пациент опаздывает">
      <span className="hint small">⏰ Опаздывает:</span>
      {LATE_CHOICES.map((m) => (
        <button key={m} type="button" className="chip" disabled={disabled} onClick={() => onLate(m)}>+{m} мин</button>
      ))}
    </div>
  )
}
