import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { useAnamnesis } from '../api/anamnesis'
import { MedAlertPill } from '../medical/Anamnesis'
import { QuickAllergy } from '../medical/QuickAllergy'
import { useClose } from '../lib/useClose'
import { canEditDoctor, isAssistant, seesAdvance, seesMoneyOf, seesAllMoney } from '../lib/roles'
import { debtLine, remindedText, seesDebts } from '../lib/debt'
import { DebtPromiseForm, DebtRemindForm } from '../cash/DebtRemind'
import { formatPhone, shortDate, somText } from '../lib/time'
import { PatientMetrics } from './PatientMetrics'
import { ContactMenu } from '../schedule/ContactMenu'
import { talkItems, type ContactItem } from '../schedule/contactItems'
import { invitedHint } from '../schedule/botInvite'
import { useBotInvite } from '../schedule/useBotInvite'
import { statusOf } from '../schedule/status'
import { PatientForm } from './PatientForm'
import { DocumentPack } from '../print/DocumentPack'
import { VisitDocs } from '../print/VisitDocs'
import { contactPhone } from '../lib/guardian'
import { WaitlistBox } from './WaitlistTab'
import { SourceLine } from './SourceLine'
import { FamilyBox } from './FamilyBox'
import { FamilyLine, FamilySheet } from './FamilyView'
import { initials, useFamilyOverview } from './family'
import { Fact, NextVisits, PlanOverview, TeethOverview } from './PatientOverview'
import { usePhoneHidden } from './usePhoneHidden'
import { useMedia } from '../lib/useMedia'
import type { BookPreset } from './ComebackTab'
import { ReferralBox } from '../refer/ReferralBox'
import { AdvanceBox } from './AdvanceBox'
import { advanceText, useAdvance } from './advance'
import { PatientTasks } from '../tasks/PatientTasks'
import { PatientLab } from '../lab/PatientLab'
import { GuardianBox } from './GuardianBox'
import { TelegramWaiting } from './TelegramWaiting'
import { BirthLine } from './BirthLine'
import { KidInfo } from './KidInfo'
import { PatientExpenses } from './PatientExpenses'
import { ContractBox } from '../contract/ContractBox'
import { LineIcon } from '../layout/LineIcon'
import { Loading } from '../layout/Loading'
import { OpeningDebtsBox } from '../cash/OpeningDebts'
import { EmptyState } from '../layout/EmptyState'
import { ActionMenu, type ActionItem } from '../layout/ActionMenu'
import { CloseButton } from '../layout/SheetHead'
import type { MedicalPlace } from '../medical/place'
import { PlanProgressLine } from '../medical/PlanProgress'
import { PatientTagsLine } from '../tags/TagDots'
import { NoBookingBox, NoBookingNote } from './NoBooking'
import { serviceLabel } from '../schedule/lineLabel'
import { PatientHistory } from './PatientHistory'
import { useTeethHistory } from '../medical/teethHistory'
import { visitToothText } from '../medical/toothStates'
import { DuplicatesLine, MergeWithOther } from './Duplicates'
import { EraseAsked, ErasePatient } from './ErasePatient'
import { MoneySummary } from './MoneySummary'
import { plural } from '../lib/plural'
import { useCashback } from '../schedule/cashback'
import { BonusBalance } from './BonusBalance'
import { PatientWarranties } from '../warranty/PatientWarranties'

type Me = Schemas['BookingViewsMe']
type Patient = Schemas['PatientView']
type Appointment = Schemas['AppointmentView']

/** Сколько прошлых визитов показать сразу: остальные — «Показать все». */
const PAST = 5

type Tab = 'visits' | 'medical' | 'money' | 'history' | 'more'

/** «1 неявка», «3 неявки» — в строке денег шапки. */
function noShowText(n: number | undefined): string {
  const k = n ?? 0
  const m10 = k % 10
  const m100 = k % 100
  const word = m10 === 1 && m100 !== 11 ? 'неявка' : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? 'неявки' : 'неявок'
  return `${k} ${word}`
}

/**
 * Карточка пациента справа — сверху вниз: шапка (имя, телефон, возраст, бот или WhatsApp; ⚠ аллергия пилюлей, как в
 * карточке приёма; метки; деньги и неявки строкой; лечащий врач; «Следующий визит ›») → «＋ Записать» и связаться →
 * прогресс плана → вкладки: «Визиты» (предстоящие, прошлые — первые 5 и «Показать все»), «Медкарта» (нажатие сразу
 * открывает её во всю ширину), «Деньги» (долги, расходы), «История» (живая лента, шаг 8А), «Прочее» (данные, откуда узнал, представитель, лист ожидания,
 * семья, договор). Ребёнок — бейдж «Ребёнок, 7 лет» и строка представителя в шапке. Редкое (задача, лаборатория,
 * договор) — в «⋯». Плиток «Визитов / Следующий» нет: они повторяли вкладку «Визиты» (UX-аудит 2026-11-20).
 */
export function PatientPanel({ patientId, me, onClose, onBook, onMedical, onOpenAppointment, onOpenPatient }: {
  patientId: number
  me: Me
  onClose: () => void
  /** preset — «Записать ещё одного члена семьи» из окна «Семья»: врач, день и время следом */
  onBook: (p: Patient, preset?: BookPreset) => void
  /** Медкарта во всю ширину; place — сразу на вкладке или на зубе (нажали в обзоре). */
  onMedical: (p: Patient, place?: MedicalPlace) => void
  /** Визит или долг → карточка приёма в «Расписании». */
  onOpenAppointment?: (appointmentId: number) => void
  /** Родственник из «Семьи» → его карточка. */
  onOpenPatient?: (patientId: number) => void
}) {
  useClose(onClose)
  // Компьютер — сразу большой, как карточка приёма (2026-11-23); свернули — запомнится на этом компьютере
  const [editing, setEditing] = useState(false)
  const [allPast, setAllPast] = useState(false)
  // Отмены и неявки в «Прошлых визитах» свёрнуты: видно, что лечили (владелец 2026-12-09, «история по визитам неудобна»)
  const [showMissed, setShowMissed] = useState(false)
  // Вкладка карточки: визиты, медкарта, деньги, прочее — одна за раз
  const [tab, setTab] = useState<Tab>('visits')
  // Визит, у которого открыты «Памятка и квитанция» — один за раз
  const [docsOf, setDocsOf] = useState<number | null>(null)
  // Договор открыли кнопкой «⋯ → Оформить договор» (счётчик — нажали ещё раз — снова раскрыть)
  const [contractAsked, setContractAsked] = useState<{ id: number; n: number } | null>(null)
  // «Деньги»: открытая форма — напомнить о долге или «обещал оплатить» (напомнить можно и из «Связаться»)
  const [debtForm, setDebtForm] = useState<'remind' | 'promise' | null>(null)
  // Окно «＋ Задача» или «＋ Заказ в лабораторию» из строки ссылок
  const [adding, setAdding] = useState<'task' | 'lab' | null>(null)
  // «⋯ → Документы пациенту»: договор, план, акт, квитанция, рекомендации — одним PDF (2026-12-17)
  const [docsOpen, setDocsOpen] = useState(false)
  // «⋯ → Ссылка «Приведи друга»» — открыть «Прочее» со ссылкой для друзей (2026-11-24)
  const [referralLink, setReferralLink] = useState(false)
  // «⋯ → Объединить с другой карточкой…» (руководитель)
  const [merging, setMerging] = useState(false)
  const [erasing, setErasing] = useState(false)
  // Окно «Семья» (чип под именем): состав, записи, деньги семьи
  const [familyOpen, setFamilyOpen] = useState(false)
  // Деньги и заметки — админу и врачу; регистратуре сервер их не отдаст
  const staff = Boolean(me.admin || me.doctorId != null)
  // Медкарту сервер (ChartService) открывает админу клиники, врачам и ассистентам; регистратуре — никогда
  const clinical = seesAllMoney(me) || me.doctorId != null || isAssistant(me)

  const card = useQuery({
    queryKey: ['patient-card', patientId],
    queryFn: () => unwrap(api.GET('/api/appointments/by-patient/{patientId}', { params: { path: { patientId } } })),
  })
  // Что ещё этому сотруднику можно открыть у пациента — говорит сервер в карточке (правила ChartService и денег клиники):
  // чужой пациент врача или «Врачи работают отдельно» — анкету, план, заметки и долги прежней программы не просим, а не ловим
  // 403 в консоли (QA 2026-11-25). Пока карточки нет — ждём её; старый ответ без access — как раньше
  const medicalOk = card.data != null && (card.data.access?.medical ?? true)
  const moneyOk = card.data?.access?.money ?? true
  // «📲 Пригласить в Telegram-бот» в «Связаться» — пациенту без бота (хук — до ранних return)
  const botInviteOf = useBotInvite(card.data?.patient)
  // Аванс (V243): остаток счёта пациента или его семьи — в строке денег шапки и во вкладке «Деньги»
  const advance = useAdvance(patientId, seesAdvance(me))
  const advanceSom = advance.data?.balanceSom ?? 0
  // Семья целиком (владелец 2026-12-02: «семейный бюджет … сейчас незаметно»): чип под именем и окно «Семья»
  const family = useFamilyOverview(patientId)
  // Телефон: рядом с именем — кнопки, левая колонка шапки узкая: семья — своей строкой во всю ширину под шапкой
  const phoneHidden = usePhoneHidden()
  const phone = useMedia('(max-width: 640px)')
  // Компьютер (и планшет лёжа) — обзор в две колонки: запись, снимки, зубы и план видны сразу (PatientOverview.tsx)
  const wide = useMedia('(min-width: 1000px)')
  const cashback = useCashback(patientId, wide && seesAdvance(me))
  const debts = useQuery({
    queryKey: ['debts', 'patient', patientId],
    queryFn: () => unwrap(api.GET('/api/appointments/debts', { params: { query: { patientId } } })),
    // Ассистент денег не видит — сервер ответит 403, не спрашиваем (QA 2026-11-25)
    enabled: !isAssistant(me),
  })
  // Заметки о приёмах — медданные: сервер отдаст тем, кто видит медкарту (заметки всех врачей пациента), иначе — без них
  const notes = useQuery({
    // Тот же ключ, что у медкарты: заметку сохранили на приёме (['notes']) — обновятся оба экрана
    queryKey: ['notes', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/notes', { params: { path: { patientId } } })),
    enabled: staff && medicalOk,
    retry: false,
  })
  const noteOf = new Map((notes.data ?? []).map((n) => [n.appointmentId, n.note]))
  // Что сделали по зубам на каждом приёме — та же «История по визитам», что в медкарте (медданные: тем, кто видит медкарту)
  const teethHistory = useTeethHistory(patientId, staff && medicalOk)
  const teethOf = new Map((teethHistory.data ?? []).map((v) => [v.appointmentId, (v.teeth ?? []).map((t) => visitToothText(t, false)).join('; ')]))

  // Плашка из анкеты — только тем, кто видит медкарту (врач и админ); регистратуре сервер не отдаст
  const anamnesis = useAnamnesis(patientId, Boolean(me.admin || me.doctorId != null) && medicalOk)
  const doctorName = (id?: number) => (me.doctors ?? []).find((d) => d.id === id)?.fullName
  const many = (me.doctors ?? []).length > 1
  const line = (a: Appointment) => {
    const s = statusOf(a)
    const note = noteOf.get(a.id)
    const body = (
      <>
        <span className="nowrap num">{shortDate(a.startAt, true)}</span>
        {' '}<span className={`chip small s-${s.kind}`}><span className="ico" aria-hidden="true">{s.icon}</span>{s.label}</span>
        {a.serviceName && <span className="hint"> · {serviceLabel(a)}</span>}
        {many && <span className="hint"> · {doctorName(a.doctorId)}</span>}
        {teethOf.get(a.id) && <span className="visit-teeth">🦷 {teethOf.get(a.id)}</span>}
        {a.status === 'DONE' && teethHistory.isSuccess && !teethOf.get(a.id) && <span className="visit-note">🦷 лечение не записано</span>}
        {note && <span className="visit-note">📝 {note}</span>}
      </>
    )
    // «Памятка и квитанция» — значком справа в строке визита, а не отдельной строкой под каждым (UX-аудит: шум)
    const docs = a.status === 'DONE' && canEditDoctor(me, a.doctorId)
    const docsLabel = seesMoneyOf(me, a.doctorId) && (a.paidSom != null || a.chargeSom != null) ? 'Памятка и квитанция' : 'Памятка'
    return (
      <li key={a.id} className={[a.status === 'NO_SHOW' || a.status === 'CANCELLED' ? 'struck' : '', docs ? 'with-docs' : ''].filter(Boolean).join(' ') || undefined}>
        {onOpenAppointment ? <button type="button" className="visit-link" onClick={() => onOpenAppointment(a.id)}>{body}</button> : <span className="visit-link">{body}</span>}
        {docs && (
          <button type="button" className="btn ghost small visit-docs-btn" aria-expanded={docsOf === a.id} aria-label={docsLabel} title={docsLabel}
            onClick={() => setDocsOf(docsOf === a.id ? null : a.id)}><span aria-hidden="true">📋</span></button>
        )}
        {docsOf === a.id && <VisitDocs appointment={a} me={me} />}
      </li>
    )
  }

  if (card.isPending) {
    return <aside className="panel panel-full patient-card" aria-label="Карточка пациента"><Loading /></aside>
  }
  if (card.error) {
    // Карточку объединили с другой (шаг 8А): старая ссылка ведёт на основную
    const merged = card.error instanceof ApiError && card.error.code === 'patient-merged' ? Number(card.error.problem.patientId) : null
    return (
      <aside className="panel panel-full patient-card" aria-label="Карточка пациента">
        <div className="panel-head-actions panel-x-only"><CloseButton onClick={onClose} /></div>
        {merged && onOpenPatient
          ? <EmptyState compact title="Эта карточка объединена с другой"
              action={<button type="button" className="btn primary" onClick={() => onOpenPatient(merged)}>Открыть основную карточку</button>} />
          : <p className="error">{card.error.message}</p>}
      </aside>
    )
  }
  const { patient, noShow, upcoming = [], past = [] } = card.data
  // Ассистент меняет пациента и лист ожидания только у пациентов своих врачей (или ещё ни разу не
  // записанных) — как сервер (PatientAccess); чужого он только смотрит
  const visits = [...upcoming, ...past]
  const mine = !isAssistant(me) || visits.length === 0 || visits.some((a) => a.doctorId != null && me.assistantOf!.includes(a.doctorId))
  const missed = (a: Appointment) => a.status === 'NO_SHOW' || a.status === 'CANCELLED'
  const missedCount = past.filter(missed).length
  // Прошлые без отмен и неявок, если остались состоявшиеся; одни отмены — показываем как есть
  const pastShown = showMissed || missedCount === past.length ? past : past.filter((a) => !missed(a))
  const shownPast = allPast ? pastShown : pastShown.slice(0, PAST)
  // Сводка: ближайшая запись и общий долг — с одного взгляда, подробности во вкладках
  const next = upcoming.filter((a) => a.status === 'SCHEDULED' || a.status === 'REQUESTED')
    .sort((x, y) => Date.parse(x.startAt) - Date.parse(y.startAt))[0]
  const debtRows = (debts.data ?? []).filter((d) => debtLine(d))
  const debtTotal = debtRows.reduce((sum, d) => sum + d.debtSom, 0)
  // Просрочен (обещал и не оплатил) — тот же красный, но с подсказкой
  const overdue = debtRows.some((d) => debtLine(d)?.tone === 'bad')
  // Деньги одной строкой в шапке: «Долг 4 000 · оплачено 52 000». Оплачено — за все приёмы с сервера (null — денег этого
  // пациента не видно: ассистент, коллега без прав); долг — тот же, что во вкладке «Деньги»
  const paidTotal = card.data.paidSom ?? null
  const moneyLine = debtTotal > 0 || (paidTotal ?? 0) > 0 || advanceSom > 0
  // Лечащий врач — врач последнего состоявшегося приёма (past — последний первым). Только когда врачей больше одного
  const treating = many ? past.find((a) => a.status === 'DONE' && a.doctorId != null) : undefined
  const treatingName = treating ? doctorName(treating.doctorId) : undefined
  // «📞 Связаться ▾» — как в карточке приёма: позвонить, WhatsApp; есть долг — «Напомнить о долге» (форма во вкладке «Деньги»)
  const remindsDebt = debtRows.length > 0 && patient?.id != null && seesDebts(me)
  const contacts: ContactItem[] = [
    ...talkItems(patient),
    ...(remindsDebt ? [{ label: 'Напомнить о долге', group: 'send' as const, icon: 'debt', hint: `долг ${somText(debtTotal)}`,
      onSelect: () => { setTab('money'); setDebtForm('remind') } }] : []),
    ...(botInviteOf.item ? [botInviteOf.item] : []),
  ]
  const tabs: [Tab, string][] = [
    ['visits', 'Визиты'],
    ...(clinical ? [['medical', 'Медкарта'] as [Tab, string]] : []),
    ...(staff || debtRows.length || seesAdvance(me) ? [['money', 'Деньги'] as [Tab, string]] : []),
    ['history', 'Журнал'],
    ['more', 'Прочее'],
  ]
  const shown = tabs.some(([key]) => key === tab) && tab !== 'medical' ? tab : 'visits'
  // «＋ Заказ в лабораторию» — тем, кто лечит (регистратуре не нужен)
  const labs = Boolean(me.admin || me.doctorId != null || isAssistant(me))
  const about = [
    patient?.workplace ? `💼 ${patient.workplace}` : null,
  ].filter(Boolean).join(' · ')

  const familyLine = patient && <FamilyLine patientId={patient.id} family={family.isSuccess ? family.data : undefined} canEdit={Boolean(mine)}
    onOpen={() => setFamilyOpen(true)} onOpenPatient={onOpenPatient} />
  // Номер — он же «Связаться ▾» (как в карточке приёма): позвонить, WhatsApp, напомнить о долге, пригласить в бот
  const phoneNode = patient?.phone ? (contacts.length
    ? <ContactMenu key="phone" items={contacts} className="link patient-phone" label={`Связаться: ${formatPhone(patient.phone)}`}
        content={<span className="num">{formatPhone(patient.phone)}</span>} />
    : <span key="phone" className="num">{formatPhone(patient.phone)}</span>)
    // Записали без номера, «как в тетради» (V274): добавить — та же форма, что ✏️
    // У ребёнка с номером представителя — пишем представителю, «добавить номер» не нужно
    : phoneHidden ? <span key="phone" className="hint">номер скрыт</span>
    : patient?.guardian?.phone ? null
    : patient && mine ? <button key="phone" type="button" className="link patient-add-phone" onClick={() => { setTab('more'); setEditing(true) }}>＋ Добавить номер</button>
    : patient ? <span key="phone">без номера</span> : null
  const botNode = patient?.telegram ? <span key="bot" className="tone-ok nowrap">в боте</span>
    : <span key="bot">{patient?.phone || patient?.guardian?.phone ? 'без бота — WhatsApp' : 'без бота'}{patient?.botInvitedAt ? ` · ${invitedHint(patient.botInvitedAt)}` : ''}</span>
  const debtNode = debtTotal > 0 && (
    <button type="button" className="link patient-debt" onClick={() => setTab('money')}
      title={overdue ? "Просрочен срок «обещал оплатить»" : undefined} aria-label={`Долг ${somText(debtTotal)} — открыть «Деньги»`}>Долг {somText(debtTotal)}</button>
  )
  const advanceNode = advanceSom > 0 && (
    <button type="button" className="link patient-advance" onClick={() => setTab('money')}
      aria-label={`${advanceText(advance.data!)} — открыть «Деньги»`}>{advanceText(advance.data!)}</button>
  )
  /** Важное из анкеты, ребёнок и представитель — первыми после имени; метки, «Не записывать» и дубли — следом. */
  const alerts = patient && (
    <>
      {/* Важное из анкеты — той же пилюлей, что в карточке приёма (один вид предупреждения во всём продукте) */}
      <MedAlertPill an={anamnesis.data} onOpen={() => onMedical(patient, { tab: 'anamnesis' })} />
      {/* «＋ Аллергия» одним нажатием или «Аллергий нет · проверено» — в ту же анкету (ассистент анкету не правит) */}
      {anamnesis.data && !isAssistant(me) && <QuickAllergy patientId={patient.id} an={anamnesis.data} />}
      <KidInfo patient={patient} canEdit={Boolean(mine)} />
    </>
  )
  const marks = patient && (
    <>
      {/* Свои метки клиники (V239): чипы; руководитель и регистратура нажимают — список с ✓ */}
      <PatientTagsLine patient={patient} me={me} />
      {/* «Не записывать» (V353): причина — только сотрудникам */}
      <NoBookingNote patient={patient} />
      <EraseAsked patient={patient} admin={Boolean(me.admin)} onErase={() => setErasing(true)} />
      {/* «Похожие карточки: 1» — возможный дубль (шаг 8А); руководитель объединяет из окна */}
      <DuplicatesLine patient={patient} me={me} onOpenPatient={onOpenPatient} />
    </>
  )
  const birth = patient && <BirthLine key={patient.id} patient={patient} canEdit={Boolean(mine)} />
  const metrics = card.data.metrics
  const bonus = cashback.data?.enabled && cashback.data.balanceSom > 0 ? cashback.data : null

  return (
    <>
    <aside className={`panel panel-full patient-card${wide ? ' is-overview' : ''}`} aria-label="Карточка пациента">
      {/* Шапка: имя и кнопки — строкой, которая на телефоне держится сверху; телефон, возраст и как ему пишем — под ней и
          прокручиваются с карточкой: закреплённые целиком, они занимали полэкрана (владелец, 2026-12-28) */}
      <header className="panel-head">
        <div className="patient-head-top">
          {wide && <span className="pc-avatar" aria-hidden="true">{initials(patient?.fullName)}</span>}
          <h2>{patient?.fullName}{patient?.vip && <span className="patient-vip" role="img" aria-label="ВИП — особое внимание" title="ВИП — особое внимание"> ⭐</span>}</h2>
          {wide && <button type="button" className="btn primary pc-book" onClick={() => patient && onBook(patient)}>＋ Записать</button>}
          <div className="panel-head-actions">
            {/* Карандаш — данные пациента на виду (2026-11-25, владелец: «добавь возможность редактировать данные пациента» — ссылка
                пряталась во вкладке «Прочее»): открывает ту же форму в «Прочем» */}
            {mine && patient && (
              <button type="button" className="btn ghost" aria-label="Изменить данные пациента" title="Изменить данные пациента"
                onClick={() => { setTab('more'); setEditing(true) }}><LineIcon name="edit" size={20} /></button>
            )}
            {/* Редкие действия — в «⋯»: договор с пациентом (по желанию клиники, V209) */}
            {patient && (
              <MoreActions title={patient.fullName ?? 'Пациент'} onTask={() => setAdding('task')} onLab={labs ? () => setAdding('lab') : undefined}
                onReferral={() => { setTab('more'); setReferralLink(true) }}
                onContract={mine && !isAssistant(me) ? () => {
                  setTab('more')
                  setContractAsked((a) => ({ id: patient.id, n: a?.id === patient.id ? a.n + 1 : 1 }))
                } : undefined}
                onDocs={() => setDocsOpen(true)}
                onMerge={me.admin && !patient.erased ? () => setMerging(true) : undefined}
                onErase={me.admin && !patient.erased ? () => setErasing(true) : undefined} />
            )}
            <button type="button" className="btn ghost" aria-label="Закрыть" onClick={onClose}>✕</button>
          </div>
        </div>
        {wide ? (
          <>
            <div className="patient-head-about">{familyLine}{alerts}{marks}</div>
            {/* Те же сведения, что строками на телефоне, — полосой «подпись — значение» */}
            <dl className="pc-facts">
              <Fact label="Телефон" note={botNode}>{phoneNode ?? (contacts.length
                ? <ContactMenu items={contacts} className="link patient-phone" label="Связаться с представителем" content="у представителя" /> : 'у представителя')}</Fact>
              {birth && (patient.birthDate || mine) && <Fact label="Дата рождения">{birth}</Fact>}
              {treatingName && <Fact label="Лечащий врач">{treatingName}</Fact>}
              {metrics && metrics.visits + metrics.counted > 0 && (
                <Fact label="Визиты" note={[metrics.lastVisitAt ? `последний ${shortDate(metrics.lastVisitAt)}` : null,
                  metrics.missedPercent ? `отмены и неявки ${metrics.missedPercent}%` : null].filter(Boolean).join(', ')}>
                  {metrics.visits} {plural(metrics.visits, 'визит', 'визита', 'визитов')}
                  {(noShow ?? 0) > 0 && <span className="summary-bad"> · {noShowText(noShow)}</span>}
                  {metrics.oftenCancels && <span className="patient-often-cancels" title="Отмены и неявки — 30% и больше (из 3 приёмов и больше)">часто отменяет</span>}
                </Fact>
              )}
              {moneyLine && (
                <Fact label="Деньги" note={debtNode || advanceNode ? <>{debtNode && advanceNode}{debtNode && advanceNode && (paidTotal ?? 0) > 0 ? ' · ' : ''}{(paidTotal ?? 0) > 0 && `оплачено ${somText(paidTotal!)}`}</> : null}>
                  {debtNode || advanceNode || <>Оплачено {somText(paidTotal!)}</>}
                </Fact>
              )}
              {/* «Бонусы» (V288) — включены в клинике и остаток больше нуля; ассистент денег не видит */}
              {bonus && <Fact label="Бонусы" note={`списать до ${bonus.spendPercent} % счёта`}>{somText(bonus.balanceSom)}</Fact>}
            </dl>
          </>
        ) : (
          <div className="patient-head-about">
            {/* «👨‍👩‍👧 Семья Маматовых · 4» и чипы родных — сразу под именем; не в семье — «＋ Семья» */}
            {!phone && familyLine}
            {/* «+996 … · 38 лет · в боте»; без телефона — без «·» в начале; у ребёнка возраст — в бейдже «Ребёнок, 7 лет» */}
            <span className="hint">
              {[phoneNode, botNode].filter(Boolean).flatMap((part, i) => (i
                // «·» — в начале следующей части, а не в конце строки: перенос не оставляет висящую точку
                ? [' ·\u00a0', part] : [part]))}
            </span>
            {alerts}
            {birth}
            {marks}
            {/* «🎁 Бонусы: X» (V288) — бонусы клиники включены и остаток больше нуля; ассистент денег не видит */}
            {patient?.id != null && seesAdvance(me) && <BonusBalance patientId={patient.id} />}
            {(moneyLine || treatingName || next || (noShow ?? 0) > 0 || (metrics?.visits ?? 0) + (metrics?.counted ?? 0) > 0) && (
              <div className="patient-facts">
                {/* Визиты, % отмен и неявок, последний визит, «часто отменяет» — одной строкой (считает сервер) */}
                <PatientMetrics metrics={metrics} />
                {moneyLine && (
                  <p className="patient-money-line num">
                    {debtNode}
                    {debtTotal > 0 && (paidTotal ?? 0) > 0 && <span className="hint"> · </span>}
                    {(paidTotal ?? 0) > 0 && <span className="hint">оплачено {somText(paidTotal!)}</span>}
                    {advanceSom > 0 && (debtTotal > 0 || (paidTotal ?? 0) > 0) && <span className="hint"> · </span>}
                    {advanceNode}
                    {(noShow ?? 0) > 0 && <><span className="hint"> · </span><span className="summary-bad">{noShowText(noShow)}</span></>}
                  </p>
                )}
                {!moneyLine && (noShow ?? 0) > 0 && <p className="patient-money-line"><span className="summary-bad">{noShowText(noShow)}</span></p>}
                {treatingName && <p className="hint patient-treating">Лечащий врач: {treatingName}</p>}
                {/* Ближайшая запись — строкой-ссылкой: нажать — карточка приёма */}
                {next && (onOpenAppointment
                  ? <button type="button" className="link patient-next" onClick={() => onOpenAppointment(next.id)}>Следующий визит: <span className="num">{shortDate(next.startAt, true)}</span> ›</button>
                  : <p className="hint patient-next">Следующий визит: <span className="num">{shortDate(next.startAt, true)}</span></p>)}
              </div>
            )}
          </div>
        )}
      </header>
      {phone && familyLine}
      {!wide && (
        <div className="patient-actions">
          <button type="button" className="btn primary" onClick={() => patient && onBook(patient)}>＋ Записать</button>
          {/* Есть представитель — звоним и пишем ему. Номер в шапке уже открывает «Связаться» — здесь значок, «＋ Записать» шире */}
          <ContactMenu items={contacts} className={patient?.phone ? 'btn contact-icon' : 'btn'} align="right"
            content={patient?.phone ? <span aria-hidden="true">📞</span> : undefined} />
        </div>
      )}
      {botInviteOf.sheet}

      {/* Прогресс плана лечения — тем, кто видит медкарту (сервер: ChartService); суммы — не ассистенту */}
      {!wide && patient && <PlanProgressLine patientId={patient.id} enabled={clinical && medicalOk} />}

      {/* Колонки обзора: на телефоне и узком окне обёртки «прозрачны» (display: contents) — порядок блоков прежний. Обёртки есть
          всегда: появлялись бы только на широком — при повороте планшета форма внутри вкладки теряла бы набранное */}
      <div className="pc-side">
        {wide && <NextVisits visits={[...upcoming].sort((x, y) => Date.parse(x.startAt) - Date.parse(y.startAt))} doctorName={many ? doctorName : undefined} onOpen={onOpenAppointment} />}
        {/* «＋ Задача» и «＋ Заказ в лабораторию» — в «⋯» шапки; здесь — открытые задачи и работы техника, если есть */}
        {patient && <TelegramWaiting patientId={patient.id} canLink={Boolean(mine)} />}
        {patient && <PatientTasks patient={{ id: patient.id, fullName: patient.fullName }} adding={adding === 'task'} onAdding={(on) => setAdding(on ? 'task' : null)} />}
        {patient && <PatientLab me={me} patient={{ id: patient.id, fullName: patient.fullName }} adding={adding === 'lab'} onAdding={(on) => setAdding(on ? 'lab' : null)}
          onBook={(_, doctorId) => onBook(patient, { doctorId })} />}
        {wide && patient && clinical && medicalOk && <TeethOverview patient={patient} onOpen={(place) => onMedical(patient, place)} />}
        {/* Гарантии на работы: действующие — на виду, обращения и талон; нет гарантий — блока нет */}
        {patient && <PatientWarranties patient={{ id: patient.id, fullName: patient.fullName }}
          visits={visits.map((a) => ({ id: a.id, startAt: a.startAt, label: serviceLabel(a) }))} />}
      </div>

      <div className="pc-main">
        {wide && patient && clinical && medicalOk && <PlanOverview patientId={patient.id} onOpen={() => onMedical(patient, { tab: 'plan' })} />}
        <div className="segments tabs" role="tablist" aria-label="Разделы карточки пациента">
          {/* «Медкарта» — сразу открывает медкарту во всю ширину: вкладка-заглушка с одной кнопкой была лишним нажатием */}
          {tabs.map(([key, title]) => (
            <button key={key} type="button" role="tab" aria-selected={shown === key} aria-pressed={shown === key}
              onClick={() => (key === 'medical' ? patient && onMedical(patient) : setTab(key))}>{title}</button>
          ))}
        </div>

        {/* Новый пациент — одно спокойное пустое состояние вместо трёх («0 / не записан», «Нет будущих», «Визитов не было») */}
        {shown === 'visits' && visits.length === 0 && (
          <EmptyState compact title="Приёмов в клинике ещё не было"
            action={botInviteOf.item ? <button type="button" className="link" onClick={botInviteOf.item.onSelect}>📲 Пригласить в бот</button> : undefined} />
        )}
        {shown === 'visits' && visits.length > 0 && (
          <>
            {/* На широком экране предстоящие — плиткой слева («Следующий визит»), здесь второй раз не пишем */}
            {!wide && (
              <section>
                <h3>Предстоящие</h3>
                {upcoming.length ? <ul className="visits">{upcoming.map(line)}</ul> : <p className="hint">Не записан</p>}
              </section>
            )}
            {wide && past.length === 0 && <EmptyState compact title="Прошлых визитов ещё нет" />}
            {past.length > 0 && (
              <section>
                <h3>Прошлые визиты</h3>
                <ul className="visits">{shownPast.map(line)}</ul>
                {pastShown.length > shownPast.length && <button type="button" className="link" onClick={() => setAllPast(true)}>Показать все ({pastShown.length})</button>}
                {missedCount > 0 && missedCount < past.length && (
                  <button type="button" className="link" aria-pressed={showMissed} onClick={() => setShowMissed(!showMissed)}>
                    {showMissed ? 'Скрыть отмены и неявки' : `Показать отмены и неявки (${missedCount})`}
                  </button>
                )}
              </section>
            )}
          </>
        )}

        {shown === 'money' && (
          <section className="patient-money">
            {/* «Начислено · Оплачено · Баланс» — считает сервер по правилам видимости денег; нет сводки (ассистент) — нет блока */}
            {card.data.money && <MoneySummary money={card.data.money} />}
            {patient?.id != null && seesAdvance(me) && <AdvanceBox patientId={patient.id} me={me} />}
            {debtRows.length === 0 && <EmptyState compact title="Долгов нет" />}
            {/* Напомнить о долге (бот или WhatsApp) и «Обещал оплатить до…» — те же формы, что в «Должниках» */}
            {debtRows.length > 0 && patient?.id != null && seesDebts(me) && <DebtTools patientId={patient.id} name={patient.fullName} debts={debtRows} form={debtForm} setForm={setDebtForm} />}
            {staff && patient?.id != null && <OpeningDebtsBox patientId={patient.id} allowed={moneyOk} />}
            {debtRows.map((d) => {
              const debt = debtLine(d)!
              const text = `🧾 ${debt.text} — приём ${d.startAt ? shortDate(d.startAt) : ''}`
              return onOpenAppointment
                ? <button key={d.appointmentId} type="button" className={`btn debt-line tone-${debt.tone}`} onClick={() => onOpenAppointment(d.appointmentId)}>{text}</button>
                : <p key={d.appointmentId} className={`tone-${debt.tone}`}>{text}</p>
            })}
            {staff && patient && <PatientExpenses patient={patient} me={me} />}
          </section>
        )}

        {/* «История» — живая лента пациента (шаг 8А): записи, приёмы, оплаты, напоминания, отзывы, план, бот, задачи */}
        {shown === 'history' && patient && <PatientHistory patientId={patient.id} onOpenAppointment={onOpenAppointment} />}

        {shown === 'more' && (
          <section className="patient-more">
            {editing && patient ? <PatientForm patient={patient} onSaved={() => setEditing(false)} onCancel={() => setEditing(false)} /> : (
              <>
                {about && <p>{about}</p>}
              </>
            )}
            {/* ⭐ ВИП — только меткой «ВИП» в шапке (одна дорога вместо двух, UX-аудит 2026-11-20); API /vip остаётся */}
            {/* «Откуда узнал» — всегда в «Прочем»: в шапке карточки занимал полэкрана */}
            {patient && <SourceLine patient={patient} canEdit={Boolean(mine)} admin={Boolean(mine && me.admin)} />}
            {/* «Приведи друга»: кто пригласил, кого привёл, ссылка для друзей (из «⋯») */}
            {patient && <ReferralBox key={`referral-${patient.id}`} patient={patient} canEdit={Boolean(mine)} link={referralLink}
              onCloseLink={() => setReferralLink(false)} onOpenPatient={onOpenPatient} />}
            {/* Лист ожидания — с подписью и пояснением: без заголовка «30 мин · к любому врачу» было непонятно, что это */}
            {patient && mine && (
              <section className="patient-waitlist" aria-label="Лист ожидания">
                <h3>Лист ожидания</h3>
                <p className="hint small">Хочет прийти раньше или ждёт места: освободится время — «Новая запись» предложит его.</p>
                <WaitlistBox patient={patient} me={me} />
              </section>
            )}
            {patient && <GuardianBox patient={patient} canEdit={Boolean(mine)} />}
            {patient && mine && <FamilyBox patient={patient} me={me} onOpenPatient={onOpenPatient} />}
            {patient && <NoBookingBox patient={patient} me={me} />}
            {/* Договор и согласие на лечение: печать, подпись на экране, отметка и скан */}
            {patient && mine && <ContractBox key={`contract-${patient.id}`} patient={patient} me={me} defaultDoctorId={(next ?? past[0])?.doctorId}
              offerAll={Boolean(me.clinic?.patientContracts)} opened={contractAsked?.id === patient.id ? contractAsked.n : 0} />}
          </section>
        )}
      </div>
    </aside>
    {familyOpen && patient && family.isSuccess && (
      <FamilySheet patient={patient} me={me} family={family.data} canEdit={Boolean(mine)} onClose={() => setFamilyOpen(false)}
        onOpenPatient={onOpenPatient} onBook={onBook} />
    )}
    {docsOpen && patient && <DocumentPack patientId={patient.id} phone={contactPhone(patient)} onClose={() => setDocsOpen(false)} />}
    {erasing && patient && <ErasePatient patient={patient} onClose={() => setErasing(false)} onErased={onClose} />}
    {merging && patient && (
      <MergeWithOther patient={patient} onClose={() => setMerging(false)}
        onMerged={(keep) => { setMerging(false); if (onOpenPatient) onOpenPatient(keep) }} />
    )}
    </>
  )
}

/**
 * «⋯» в шапке карточки, рядом с ✕: редкие действия с пациентом — «Новая задача», «Заказ в лабораторию» (не регистратуре)
 * «Оформить договор» (договор по желанию: строки договора у каждого пациента нет; не ассистенту) и «Документы пациенту» (одним PDF). Сверху — имя пациента.
 * Закрывается нажатием мимо, Esc и «назад» телефона — карточка пациента при этом остаётся.
 */
function MoreActions({ title, onTask, onLab, onReferral, onContract, onDocs, onMerge, onErase }: {
  title: string; onTask: () => void; onLab?: () => void; onReferral: () => void; onContract?: () => void; onDocs: () => void; onMerge?: () => void; onErase?: () => void
}) {
  // Общее меню действий (layout/ActionMenu): компьютер — карточка у кнопки, телефон — лист; Esc закрывает только меню
  const items: ActionItem[] = [
    { label: 'Новая задача', hint: 'позвонить, напомнить', icon: 'task', onSelect: onTask },
    ...(onLab ? [{ label: 'В лабораторию', hint: 'заказ-наряд технику', icon: 'lab' as const, onSelect: onLab }] : []),
    { label: 'Ссылка «Приведи друга»', hint: 'отправить пациенту в WhatsApp', icon: 'send' as const, onSelect: onReferral },
    ...(onContract ? [{ label: 'Оформить договор', hint: 'на подпись пациенту', icon: 'contract' as const, onSelect: onContract }] : []),
    { label: 'Документы пациенту', hint: 'договор, план, акт — одним PDF', icon: 'contract' as const, onSelect: onDocs },
    ...(onMerge ? [{ label: 'Объединить с другой карточкой…', hint: 'если пациента завели дважды', icon: 'task' as const, onSelect: onMerge }] : []),
    ...(onErase ? [{ label: 'Удалить насовсем…', hint: 'стереть все данные пациента', icon: 'trash' as const, danger: true, onSelect: onErase }] : []),
  ]
  return (
    <ActionMenu label="Ещё действия" buttonLabel="Ещё действия" className="btn ghost more-actions-btn" content="⋯" caret={false} align="right"
      title={title} items={items} />
  )
}

/** «Деньги» в карточке пациента: «Напомнить о долге», когда напоминали, и «Обещал оплатить до…». */
function DebtTools({ patientId, name, debts, form, setForm }: {
  patientId: number; name?: string; debts: Schemas['PaymentQueryDebt'][]
  form: 'remind' | 'promise' | null; setForm: (form: 'remind' | 'promise' | null) => void
}) {
  const reminded = debts.reduce<string | undefined>((max, d) => d.remindedAt && (!max || d.remindedAt > max) ? d.remindedAt : max, undefined)
  const due = debts.map((d) => d.dueOn).filter(Boolean).sort()[0]
  if (form === 'remind') return <DebtRemindForm patientId={patientId} name={name} onDone={() => setForm(null)} />
  if (form === 'promise') return <DebtPromiseForm patientId={patientId} dueOn={due} onDone={() => setForm(null)} />
  return (
    <div className="patient-debt-tools">
      <button type="button" className="btn" onClick={() => setForm('remind')}>Напомнить о долге</button>
      <button type="button" className="link" onClick={() => setForm('promise')}>{due ? 'Изменить «обещал оплатить»' : 'Обещал оплатить до…'}</button>
      {reminded && <span className="hint">{remindedText(reminded)}</span>}
    </div>
  )
}
