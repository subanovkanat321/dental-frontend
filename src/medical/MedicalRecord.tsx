import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { useBack } from '../lib/back'
import { FitMore } from '../layout/FitMore'
import { useTabStrip } from '../layout/tabStrip'
import { contactPhone } from '../lib/guardian'
import { dateOf, shortDate } from '../lib/time'
import { AnamnesisBlock, MedAlerts } from './Anamnesis'
import { useAnamnesis } from '../api/anamnesis'
import { TreatmentPlan } from './TreatmentPlan'
import { TOOTH_STATES, endoText, hasCanals, hasSurfaces, stateText, surfacesText, visitToothText, withCanals, type Surface, type ToothEndo, type ToothState } from './toothStates'
import { PatientXrays } from '../xray/PatientXrays'
import { PatientImplants } from '../implants/PatientImplants'
import { ToothImplant } from '../implants/ToothImplant'
import { PatientFiles } from './PatientFiles'
import { ToothFormula } from './ToothFormula'
import { DentitionSwitch } from './DentitionSwitch'
import { dentitionByAge, type Dentition } from './dentition'
import { ToothCorners, ToothFigure, ToothKeyItem, ToothLegendItem } from './ToothGlyph'
import { TeethHistory } from './TeethHistory'
import { useTeethHistory } from './teethHistory'
import { BigToothPreview } from './BigTooth'
import { ToothLab } from '../lab/ToothLab'
import { ToothHistoryButton } from './ToothHistory'
import { ToothWatch, WatchLine } from './ToothWatch'
import { useToothWatches } from './toothWatchModel'
import { SurfacePicker } from './SurfaceDiagram'
import { MultiToothPanel } from './MultiTeeth'
import { useLongPress } from './longPress'
import { EndoPicker } from './EndoPicker'
import { CanalsEditor } from './CanalsEditor'
import { canalsDetail, doneByEndo, draftError, fromDrafts, sameCanals, toDrafts } from './canals'
import type { Step } from './planMarks'
import { toothWork, type PlanKind } from './planKinds'
import { ToothFullscreen } from './ToothFullscreen'
import { PatientJaw3d } from './PatientJaw3d'
import { ToothReport } from './ToothReport'
import { hasWebGL } from '../atlas/webgl'
import { TeethViewSwitch, ToothArch, type ArchInfo, type ArchTexts } from './ToothArch'
import { useTeethView } from './teethView'
import { ImplantFields, ProsthesesList, ProsthesisForm } from './FullArch'
import { OrthoBlock } from './Ortho'
import { orthoFromServices } from './ortho'
import type { MedTab } from './place'
import { hasImplantInfo, implantText, PRESETS, presetFromServices, PROSTHESIS_KINDS, prosthesisByTooth, type Implant, type ProsthesisKind } from './implants'
import './toothChart.css'
import { EmptyState } from '../layout/EmptyState'
import { Loading } from '../layout/Loading'
import { revealOnMount } from '../lib/reveal'
import { MedicalExtractButton } from '../print/MedicalExtract'
import { hasDiagnosis } from '../print/hasDiagnosis'
import { VisitToothEditor } from '../schedule/VisitTeeth'
import { useVisitMarks, visitWork, withVisitWork, VISIT_STATES } from '../schedule/visitMarks'
import { TeethServiceAdd } from '../schedule/TeethServiceAdd'
import { confirmLeave, guarded } from '../lib/unsaved'
import { PatientWarranties } from '../warranty/PatientWarranties'

type Patient = Schemas['PatientView']
type Tooth = Schemas['ToothView']
type State = ToothState
/** Медкарта открыта из карточки приёма (2026-12-12): зубы — в режиме этого приёма. */
type Visit = { appointment: Schemas['AppointmentView']; me: Schemas['BookingViewsMe'] }

/** Замок медкарты — тексты ChartService.requireAccess бэкенда (врачу и ассистенту). */
const CHART_LOCK = 'Карту зубов видят врачи, у которых был приём с этим пациентом, и руководитель'
const CHART_LOCK_ASSISTANT = 'Медкарту видят врачи пациента, их ассистенты и руководитель'

/** 403 — не «нет доступа к CRM», а «не ваш пациент»: медкарту видят врач его приёмов и админ. */
function denied(error: unknown): string | null {
  return error instanceof ApiError && error.status === 403 ? error.message : null
}

/**
 * Медкарта в CRM: анкета (аллергии, болезни), карта зубов, план лечения, заметки о визитах и снимки — то же, что в
 * приложении, но на большом экране. Права проверяет сервер.
 */
/** @param readOnly ассистент: смотрит анкету, зубы, план и заметки, загружает снимки; править — врач */
/** @param tab какую вкладку открыть сразу: «⚠ Аллергия…» в карточке приёма → «📋 Анкета» */
/**
 * @param visit открыта из карточки приёма строкой «Зубы и медкарта» (2026-12-12): на «Зубах» правки идут в этот приём — те же
 *   адреса, что у зубов в карточке приёма (сервер пишет и карту, и отметку приёма: «История по визитам», выписка), а у
 *   нескольких выбранных зубов — «＋ Услуга на выбранные» в счёт приёма. Без visit — обычная карта зубов
 */
/** Услуги прайса про протез на имплантах: All-on-4/6, скуловые, съёмный на имплантах, имплантация вообще. */
const ARCH_SERVICE = /имплант|all[\s-]*on|скулов/i

/** Услуги прайса про брекеты и ортодонтию. */
const ORTHO_SERVICE = /брекет|ортодонт|элайнер|трейнер|лигатур/i

export function MedicalRecord({ patient, onBack, backLabel = '← К карточке', readOnly = false, tab: initialTab = 'teeth', tooth, visit }: {
  patient: Patient; onBack: () => void; backLabel?: string; readOnly?: boolean; tab?: MedTab; visit?: Visit
  /** Сразу открыть этот зуб — нажали его в обзоре карточки пациента */
  tooth?: number
}) {
  const id = patient.id
  // Стрелка Telegram — туда же, откуда пришли (к приёму или к списку пациентов)
  const leave = guarded(onBack)
  useBack(leave)
  // Карточка пациента уже сказала «медкарты нет» (access.medical, те же правила, что у сервера) — не просим ничего и не ловим
  // 403: сразу тот же замок, что ответил бы сервер (QA 2026-11-25)
  const known = useQueryClient().getQueryData<Schemas['PatientCard']>(['patient-card', id])?.access?.medical
  const teeth = useQuery({
    queryKey: ['teeth', id],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/teeth', { params: { path: { patientId: id } } })),
    enabled: known !== false,
  })
  const forbidden = known === false ? (readOnly ? CHART_LOCK_ASSISTANT : CHART_LOCK) : denied(teeth.error)
  // «В план лечения» из зуба: номер подставится в новый этап; счётчик — чтобы тот же зуб можно было ещё раз
  const [planTooth, setPlanTooth] = useState<{ tooth: number; n: number } | null>(null)
  // Медкарта — вкладками, а не простынёй: зубы (что есть) отдельно от плана (что сделать)
  const [tab, setTabNow] = useState<MedTab>(initialTab)
  // Зуб из обзора открываем один раз: ушли на другую вкладку и вернулись — карта без выбранного зуба
  const [startTooth, setStartTooth] = useState(tooth)
  // Вкладка снимается с экрана вместе с введённым — несохранённую анкету или заметку сначала спросим
  const setTab = (next: MedTab) => {
    if (next === tab || !confirmLeave()) return false
    setTabNow(next)
    setStartTooth(undefined)
    return true
  }
  const plan = useQuery({
    queryKey: ['plan', id],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/plan', { params: { path: { patientId: id } } })),
    enabled: !forbidden,
    retry: false,
  })
  const anamnesis = useAnamnesis(id, !forbidden)
  // «🖨 Выписка» — только когда у пациента есть диагноз (решение владельца 2026-12-10); тот же запрос, что «📝 Заметки»
  const notes = useQuery({
    queryKey: ['notes', id],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/notes', { params: { path: { patientId: id } } })),
    enabled: !forbidden,
    retry: false,
  })
  const extractable = hasDiagnosis(notes.data)
  const visits = useTeethHistory(id, !forbidden).data?.length ?? 0
  const marked = (teeth.data ?? []).filter((t) => t.state && t.state !== 'HEALTHY').length
  const left = (plan.data ?? []).filter((s) => !s.doneAt).length
  // Короткая подпись — на телефоне вкладки идут одной прокручиваемой строкой («План», «Снимки»); полная — на компьютере
  // и в имени для экранного диктора. Счётчик — значком, а не « · 7» текстом: строка не переносится (2026-12-10)
  const tabs: { key: MedTab; icon: string; full: string; short: string; count?: number }[] = [
    { key: 'teeth', icon: '🦷', full: 'Зубы', short: 'Зубы', count: marked },
    { key: 'plan', icon: '🗂', full: 'План лечения', short: 'План', count: left },
    { key: 'history', icon: '🕘', full: 'Лечение зубов', short: 'Лечение', count: visits },
    { key: 'anamnesis', icon: '📋', full: 'Анкета', short: 'Анкета' },
    { key: 'files', icon: '📷', full: 'Снимки и фото', short: 'Снимки' },
    { key: 'notes', icon: '📝', full: 'Заметки', short: 'Заметки' },
  ]
  const { ref: stripRef, more, measure, open: tabsOpen, toggle: toggleTabs, close: closeTabs, overflow: tabsOverflow } = useTabStrip(tab)

  return (
    <section className="schedule-main medical">
      {/* Телефон: одна строка «← · имя · Выписка» вместо трёх во всю ширину — до содержимого ~60px, а не ~300px */}
      <header className="toolbar med-head">
        <button type="button" className="btn med-back" onClick={leave} title={backLabel.replace(/^←\s*/, '')}>
          <span aria-hidden="true">←</span><span className="med-back-text">{backLabel.replace(/^←/, '')}</span>
        </button>
        <h1 title={patient.fullName} aria-label={`Медкарта · ${patient.fullName}`}><span className="med-kicker">Медкарта</span><span className="med-sep"> · </span><span className="med-name">{patient.fullName}</span></h1>
        {/* Выписка листом за период — права и журнал на сервере (MedicalExtracts) */}
        {!forbidden && extractable && <MedicalExtractButton patientId={id} />}
      </header>
      {forbidden ? (
        <p className="empty">{forbidden}</p>
      ) : (
        <>
          {readOnly && <p className="hint">Вы ассистент: медкарту смотрите и загружаете снимки, записи о лечении ведёт врач.</p>}
          {/* Аллергии и важное из анкеты — на виду на любой вкладке */}
          <MedAlerts an={anamnesis.data} compact />
          <div className="med-tabs-wrap tab-strip" data-more-start={(!tabsOpen && more.start) || undefined} data-more-end={(!tabsOpen && more.end) || undefined} data-open={tabsOpen || undefined}>
            <div ref={stripRef} onScroll={measure} id="med-tabs" className="segments tabs med-tabs" role="tablist" aria-label="Разделы медкарты">
              {tabs.map(({ key, icon, full, short, count }) => (
                <button key={key} type="button" role="tab" aria-selected={tab === key} aria-pressed={tab === key} onClick={() => { closeTabs(); setTab(key) }}
                  aria-label={count ? `${full} · ${count}` : full} title={full}>
                  <span className="med-tab-icon" aria-hidden="true">{icon}</span>
                  <span className="med-tab-full">{full}</span><span className="med-tab-short" aria-hidden="true">{short}</span>
                  {count ? <span className="med-tab-count" aria-hidden="true">{count}</span> : null}
                </button>
              ))}
            </div>
            {tabsOverflow && <FitMore open={tabsOpen} onToggle={toggleTabs} controls="med-tabs" />}
          </div>
          {tab === 'teeth' && (
            <>
              <ToothChart patient={patient} teeth={teeth.data} plan={plan.data} error={teeth.error?.message} readOnly={readOnly} start={startTooth}
                visit={readOnly ? undefined : visit}
                onPlan={(tooth) => { if (setTab('plan')) setPlanTooth({ tooth, n: (planTooth?.n ?? 0) + 1 }) }} onShowPlan={() => setTab('plan')} />
              {/* Импланты (V572): система, размер, партия и этапы — под картой; блока нет, пока на карте нет импланта и записей нет */}
              {teeth.data && (
                <PatientImplants patient={{ id, fullName: patient.fullName, birthDate: patient.birthDate, phone: contactPhone(patient) }}
                  marked={teeth.data.filter((t) => t.state === 'IMPLANT').map((t) => t.number)}
                  start={visit && { appointmentId: visit.appointment.id, placedOn: dateOf(visit.appointment.startAt), doctorId: visit.appointment.doctorId }} />
              )}
              {/* Гарантии на работы — здесь, а не в карточке приёма (владелец 2026-12-30); гарантий нет — блока нет */}
              <PatientWarranties patient={{ id, fullName: patient.fullName }} />
              {/* История — своей вкладкой; под картой — короткий переход, чтобы не листать до низа */}
              {visits > 0 && (
                <button type="button" className="btn ghost visit-history-link" onClick={() => setTab('history')}>
                  🕘 Лечение зубов по визитам · {visits} →
                </button>
              )}
            </>
          )}
          {tab === 'history' && <TeethHistory patientId={id} phone={contactPhone(patient)} />}
          {tab === 'plan' && <TreatmentPlan patient={patient} prefill={planTooth} readOnly={readOnly} />}
          {tab === 'anamnesis' && <AnamnesisBlock patientId={id} readOnly={readOnly} />}
          {tab === 'files' && (
            <>
              <PatientFiles patientId={id} readOnly={readOnly} phone={contactPhone(patient)} />
              <PatientXrays patientId={id} />
            </>
          )}
          {tab === 'notes' && <Notes patientId={id} />}
        </>
      )}
    </section>
  )
}

/** Короткая метка импланта в клетке «Рядов»: Z скуловой, P птеригоидный, Б базальный, м мини; ∠ наклонный; МЮ мультиюнит. */
function implantTag(i?: Implant | null): string {
  if (!hasImplantInfo(i)) return ''
  const kind = i.kind === 'ZYGOMATIC' ? 'Z' : i.kind === 'PTERYGOID' ? 'P' : i.kind === 'BASAL' ? 'Б' : i.kind === 'MINI' ? 'м' : ''
  return `${kind}${i.axis === 'TILTED' ? '∠' : ''}${i.top === 'MULTI_UNIT' ? 'МЮ' : ''}`
}

/** Все состояния для общей панели нескольких зубов — как в редакторе одного зуба. */
const ALL_STATES = Object.keys(TOOTH_STATES) as State[]

function ToothChart({ patient, teeth, plan, error, onPlan, onShowPlan, readOnly, start, visit }: {
  patient: Patient; teeth?: Tooth[]; plan?: Step[]; error?: string; onPlan: (tooth: number) => void; onShowPlan: () => void; readOnly: boolean
  start?: number; visit?: Visit
}) {
  const patientId = patient.id
  const patientName = patient.fullName
  const client = useQueryClient()
  // Прикус (V163): выбранный у пациента, иначе по возрасту. Ассистент переключает только у себя на экране
  const [saved, setSaved] = useState<Dentition | null>(patient.dentition ?? null)
  const dentition = saved ?? dentitionByAge(patient.birthDate)
  const saveDentition = useMutation<Patient, ApiError, Dentition | null>({
    mutationFn: (d) => unwrap(api.PUT('/api/patients/{patientId}/dentition', { params: { path: { patientId } }, body: d ? { dentition: d } : {} })),
    onSuccess: (fresh) => {
      setSaved(fresh.dentition ?? null)
      // Карточки пациента и приёмов держат PatientView — там тоже новый прикус
      void client.invalidateQueries({ queryKey: ['patient-card', patientId] })
      void client.invalidateQueries({ queryKey: ['appointments'] })
    },
    onError: () => setSaved(patient.dentition ?? null),
  })
  const changeDentition = (d: Dentition | null) => {
    setSaved(d)
    // Другой прикус — другие зубы на экране: выбранные раньше исчезли бы, а «Поставить всем» записало бы им состояние
    setPicked([])
    if (!readOnly) saveDentition.mutate(d)
  }
  // Выбор зубов — всегда «несколько» (владелец 2026-12-10: без кнопки «Несколько зубов»): нажали зуб — выбран, ещё раз — снят.
  // Один выбран — карточка этого зуба (состояние, поверхности, каналы, история); два и больше — общая панель «поставить всем»
  const [picked, setPicked] = useState<number[]>(start != null ? [start] : [])
  const open = picked.length === 1 ? picked[0]! : null
  const multi = picked.length > 1 && !readOnly
  // Протез на имплантах кнопкой под картой; схема — по услугам приёма («All-on-4 под ключ» → All-on-4)
  const [archForm, setArchForm] = useState(false)
  const archHint = presetFromServices([...(visit?.appointment.services ?? []).map((l) => l.name), visit?.appointment.serviceName ?? ''])
  const cardRef = useRef<HTMLElement>(null)
  const [full, setFull] = useState(false)
  // «Зубы в 3D» (2026-12-17): вся челюсть цветом по карте — кнопка «3D» в шапке карты, только при WebGL
  const [jaw3d, setJaw3d] = useState(false)
  // «📄 Отчёт о зубах» (2026-12-17): PDF пациенту — формула цветом, зубы, снимки, план
  const [report, setReport] = useState(false)
  const [view] = useTeethView()
  const byNumber = new Map((teeth ?? []).map((t) => [t.number, t]))
  // Протезы на дугу (V442): полоса над зубами, понтики и список под картой
  const prostheses = useQuery({
    queryKey: ['prostheses', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/prostheses', { params: { path: { patientId } } })),
    enabled: teeth != null,
    retry: false,
  })
  const onProsthesis = prosthesisByTooth(prostheses.data)
  // Уголки клетки: план (из вкладки «План лечения») и «есть записи» — та же история, что под картой (один запрос на оба)
  const history = useTeethHistory(patientId)
  const withRecords = new Set((history.data ?? []).flatMap((v) => (v.teeth ?? []).map((t) => t.number)))
  // Зубы «под наблюдением» — открытые задачи «пересмотреть зуб» (ToothWatch.tsx)
  const watches = useToothWatches(patientId)
  // Зубы в плане нарисованы по лечению (planKinds): пломба, каналы, коронка, имплант, удаление — красным, сделанное с ✓.
  // Услуга из прайса уточняет вид работы (за канал, работа с каналами); ассистенту прайс не нужен — хватает названия этапа
  const services = useQuery({ queryKey: ['service-types'], queryFn: () => unwrap(api.GET('/api/service-types')), enabled: !readOnly, staleTime: 5 * 60_000 })
  const work = toothWork(plan, (id) => (id == null ? undefined : services.data?.find((x) => x.id === id)))
  // Протез на имплантах и брекеты — кнопками, только если клиника это делает (владелец 2026-12-14: «All-on-4 стоит
  // показывать, если в клинике нет таких услуг?»): такая услуга в прайсе, услуга приёма или уже есть записи у пациента.
  // Прайс пустой (новая клиника) — показываем: не знаем, что она делает
  const offers = (group: Schemas['ServiceTypeView']['group'], re: RegExp) => services.data != null
    && (services.data.length === 0 || services.data.some((x) => x.active && (x.group === group || re.test(x.name))))
  // В приёме — только по делу (владелец 2026-12-17: «услуга удаление зуба, а показывает импланты и брекеты — зачем?»):
  // услуга приёма про протез/брекеты или у пациента уже есть записи; «клиника это делает» — довод только в медкарте
  const showArch = archHint != null || Boolean(prostheses.data?.length) || (!visit && offers('IMPLANTS', ARCH_SERVICE))
  const offersOrtho = !visit && offers('ORTHODONTICS', ORTHO_SERVICE)
  // Отмеченные зубы списком — заметки видно сразу, без нажатия на каждый (на телефоне подсказки нет)
  const marked = (teeth ?? []).filter((t) => t.state !== 'HEALTHY' || t.note || (t.endo && t.endo !== 'NONE') || t.canals?.length).sort((x, y) => x.number - y.number)
  const counts = (teeth ?? []).reduce<Record<string, number>>((acc, t) => ({ ...acc, [t.state!]: (acc[t.state!] ?? 0) + 1 }), {})
  const canalTeeth = (teeth ?? []).filter((t) => t.canals?.length && hasCanals(t.state)).length
  const endoCounts = (teeth ?? []).reduce<Record<string, number>>((acc, t) => (t.endo && t.endo !== 'NONE' ? { ...acc, [t.endo]: (acc[t.endo] ?? 0) + 1 } : acc), {})
  const many = useMutation<Tooth[], ApiError, { state: State; surfaces: Surface[]; endo?: ToothEndo }>({
    mutationFn: ({ state, surfaces, endo }) => unwrap(api.POST('/api/patients/{patientId}/teeth/batch', {
      params: { path: { patientId } }, body: { numbers: picked, state, surfaces, endo },
    })),
    onSuccess: (fresh) => {
      client.setQueryData(['teeth', patientId], fresh)
      // Сохранили — выбор с нуля: следующий зуб не добавится к прошлым (врач отмечает карту зуб за зубом)
      setPicked([])
    },
  })
  // Из приёма — зубы этого приёма и их запись (те же адреса, что в карточке приёма)
  const marks = useVisitMarks(visit?.appointment)
  const own = new Map((visit ? marks.teeth.data ?? [] : []).map((t) => [t.number, t]))
  const batch = visit ? marks.many : many
  const clear = () => {
    setPicked([])
    many.reset()
    marks.many.reset()
  }
  /** Только этот зуб — из списка «Отмеченные зубы». */
  const only = (n: number) => {
    batch.reset()
    setPicked([n])
  }
  // Esc — снять выбор (если Esc не забрал слой сверху: «На весь экран», выпадающий список)
  const anyPicked = picked.length > 0
  useEffect(() => {
    if (!anyPicked || full) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      setPicked([])
      many.reset()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- many.reset стабилен по смыслу; слушаем, пока есть выбор
  }, [anyPicked, full])

  /** Что знает карта о зубе: состояние, подпись для диктора, уголки — общее для «Рядов» и «Дуги». */
  const describe = (n: number) => {
    const t = byNumber.get(n)
    const state = t?.state ?? 'HEALTHY'
    const p = onProsthesis.get(n)
    const pontic = Boolean(p?.pontics.includes(n))
    const implant = state === 'IMPLANT' ? implantText(n, t?.implant) : ''
    const label = [withCanals(stateText(n, state, t?.surfaces, t?.endo), state, t?.canals), implant,
      p ? `${pontic ? 'понтик · ' : 'опора · '}${PROSTHESIS_KINDS[p.kind][1].toLowerCase()}` : ''].filter(Boolean).join(' · ')
    const w = work.get(n)
    const records = withRecords.has(n)
    const extra = [own.has(n) ? 'в этом приёме' : '', w?.plan.length ? 'по плану' : w?.done.length ? 'этап плана сделан' : '', records ? 'есть записи' : '',
      t?.note ? 'есть заметка' : '', watches.has(n) ? 'под наблюдением' : ''].filter(Boolean).join(', ')
    return { t, state, label, w, records, extra, p, pontic }
  }
  const archInfo = (n: number): ArchInfo => {
    const { t, state, label, w, records, extra, p, pontic } = describe(n)
    return {
      state, surfaces: t?.surfaces, endo: t?.endo, label: `Зуб ${n}: ${label}${extra ? `, ${extra}` : ''}`,
      implant: t?.implant, prosthesis: p ? { id: p.id, kind: p.kind } : null, pontic,
      // Во вкладке «Зубы» — зуб как есть сейчас; план — только пометкой (номер цветом плана). «Каким станет» — во вкладке
      // «План» (владелец 2026-12-10: «в зубах показывать здоровым, пока не вылечили, в плане — что нужно сделать»)
      title: t?.note ? `${label}: ${t.note}` : label, highlight: Boolean(w?.plan.length), records, note: Boolean(t?.note),
    }
  }
  // Ассистент смотрит один зуб (карточка с историей): нажатие заменяет выбор. Врач — добавляет к выбору или снимает
  const tapTooth = (n: number) => {
    if (picked.length < 2) batch.reset()
    if (readOnly) setPicked(open === n ? [] : [n])
    else setPicked(picked.includes(n) ? picked.filter((x) => x !== n) : [...picked, n])
  }
  /** Провели пальцем по зубам, подержали палец или «Быстро: …» — добавить к выбору (add false — снять). */
  const sweep = (numbers: number[], add: boolean) => {
    if (picked.length < 2) batch.reset()
    setPicked(add ? [...picked, ...numbers.filter((n) => !picked.includes(n))] : picked.filter((n) => !numbers.includes(n)))
  }
  /** «＋ Выбрать несколько зубов» из карточки зуба: вернуться к карте, выбор остаётся. */
  const backToChart = () => {
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    cardRef.current?.scrollIntoView?.({ block: 'start', behavior: reduce ? 'auto' : 'smooth' })
  }

  // Долгое нажатие (телефон) или правая кнопка (компьютер) — то же, что нажатие: добавить к выбору или снять (привычка с 2026-12-09)
  const longPress = useLongPress()
  const tooth = (n: number) => {
    const { t, state, label, w, records, extra, p, pontic } = describe(n)
    const isPicked = picked.includes(n)
    const tag = state === 'IMPLANT' ? implantTag(t?.implant) : ''
    return (
      <button key={n} type="button" className={`tooth${open === n ? ' active' : ''}${isPicked ? ' picked' : ''}`} data-state={state}
        data-prosthesis={p?.kind}
        aria-label={`Зуб ${n}: ${label}${extra ? `, ${extra}` : ''}`} title={t?.note ? `${label}: ${t.note}` : label}
        aria-pressed={isPicked}
        {...(readOnly ? {} : longPress(() => sweep([n], !isPicked)))} onClick={() => tapTooth(n)}>
        {isPicked ? <span aria-hidden="true" className="tooth-check">✓</span> : <ToothCorners plan={w?.plan.length ? 'planned' : null} records={records} />}
        <ToothFigure number={n} state={state} surfaces={t?.surfaces} endo={t?.endo} canals={t?.canals} ring />
        {t?.note && <span aria-hidden="true" className="tooth-dot">•</span>}
        {tag && <span aria-hidden="true" className="tooth-implant-tag">{tag}</span>}
        {pontic && <span aria-hidden="true" className="tooth-pontic-tag">П</span>}
        {watches.has(n) && <span aria-hidden="true" className="tooth-watch-tag">🔍</span>}
      </button>
    )
  }

  return (
    // wide — на всю ширину страницы (владелец 2026-12-02: «зубы в полную страницу»), а не колонкой рядом с историей
    <section ref={cardRef} className="card-block wide tooth-chart-card" aria-label="Карта зубов">
      {/* Одна строка и на телефоне: заголовок, Ряды/Дуга и значок «На весь экран» */}
      <div className="chart-head">
        <h2>Карта зубов</h2>
        <TeethViewSwitch />
        {hasWebGL() && (
          <button type="button" className="btn chart-3d" onClick={() => setJaw3d(true)} disabled={!teeth}
            aria-label="Зубы в 3D" title="Зубы в 3D — вся челюсть цветом по карте, показать пациенту">3D</button>
        )}
        <button type="button" className="btn chart-full" onClick={() => setFull(true)} disabled={!teeth}
          aria-label="На весь экран" title="На весь экран — показать пациенту">⛶</button>
      </div>
      {visit && <VisitLine appointment={visit.appointment} marks={marks.teeth.data} onTooth={only} />}
      <WatchLine watches={watches} onTooth={only} />
      <DentitionSwitch value={dentition} saved={saved} birthDate={patient.birthDate} onChange={changeDentition}
        disabled={saveDentition.isPending} />
      {saveDentition.error && <p className="error" role="alert">{saveDentition.error.message}</p>}
      {error && <p className="error">{error}</p>}
      <details className="hint small tooth-help">
        <summary>Как читать номера зубов?</summary>
        Международная нумерация (FDI). Первая цифра — где: 1 верх справа, 2 верх слева, 3 низ слева, 4 низ справа (у пациента).
        Вторая — какой по счёту от центра: 1 — передний, 8 — зуб мудрости. Карта — как смотрит врач: правая сторона пациента слева.
        Молочные зубы — четверти 5–8 (5 верх справа, 6 верх слева, 7 низ слева, 8 низ справа), зубы 1–5: 51 — на месте 11,
        85 — на месте 45; нарисованы мельче. «Сменный» — молочные на местах 1–5, пока молочный не отмечен «удалён» и постоянный
        на его месте не отмечен, и постоянные моляры 6–8.
        Кружок под зубом — поверхности: центр — жевательная (у передних — режущий край), по краям — мезиальная, дистальная,
        вестибулярная и язычная/нёбная.
      </details>
      {view === 'arch' ? (
        // Проведение пальцем — когда выбор уже начат (multi у дуги): с пустым выбором палец листает страницу
        <ToothArch dentition={dentition} teeth={teeth} info={archInfo} picked={picked} active={open} multi={anyPicked && !readOnly} onTap={tapTooth}
          onSweep={readOnly ? undefined : sweep} texts={readOnly ? undefined : CHART_ARCH_TEXTS} />
      ) : (
        <ToothFormula render={tooth} dentition={dentition} teeth={teeth} />
      )}
      {!readOnly && !anyPicked && (
        <p className="hint small tooth-pick-hint">Нажмите зуб — откроется его карточка; нажмите несколько — поставите им одно состояние.</p>
      )}
      {/* Протез на имплантах (All-on-4/6, скуловые, съёмный) — кнопкой сразу под картой, а не только после выбора
          нескольких зубов (2026-12-13, владелец не нашёл). В приёме с услугой «All-on-4…» — подсвечена и открывает эту схему */}
      {!readOnly && !anyPicked && !archForm && showArch && (
        <button type="button" className={archHint ? 'btn primary arch-prosthesis-open' : 'btn arch-prosthesis-open'} onClick={() => setArchForm(true)}>
          🦷 {archHint ? `Отметить ${PRESETS.find((p) => p.key === archHint.preset)?.title ?? 'протез'}: импланты и протез` : 'Протез на имплантах: All-on-4, All-on-6…'}
        </button>
      )}
      {/* «📄 Отчёт о зубах» — под картой, а не в шапке: в шапке на телефоне не помещается рядом с «3D» и ⛶ */}
      {!anyPicked && !archForm && (
        <button type="button" className="btn tooth-report-open" onClick={() => setReport(true)} disabled={!teeth}
          title="PDF пациенту: формула зубов цветом, что с каждым зубом, снимки, план лечения">📄 Отчёт о зубах пациенту</button>
      )}
      {!readOnly && !anyPicked && archForm && (
        <ProsthesisForm patientId={patientId} picked={[]} teeth={teeth} initialPreset={archHint?.preset} initialJaw={archHint?.jaw}
          onCancel={() => setArchForm(false)} onDone={() => setArchForm(false)} />
      )}
      {/* Сразу под картой (не после легенды): на телефоне выбранный зуб и его карточка ближе друг к другу */}
      {multi && (
        <MultiToothPanel numbers={picked} states={visit ? VISIT_STATES : ALL_STATES} patientId={patientId}
          onApply={(state, surfaces, endo) => (visit
            ? marks.many.mutate({ numbers: picked, state, surfaces, endo }, { onSuccess: () => setPicked([]) })
            : many.mutate({ state, surfaces, endo }))}
          applying={batch.isPending} error={batch.error}
          onClear={clear} onToggle={(n) => setPicked(picked.filter((x) => x !== n))}
          // Из приёма — «＋ Услуга на выбранные»: строкой в «Услуги» этого приёма (права — как у «＋ Услуга»; проверяет сервер)
          addService={visit ? (done) => (
            <TeethServiceAdd appointment={visit.appointment} me={visit.me} teeth={[...picked].sort((x, y) => x - y)} onDone={done} />
          ) : undefined}
          // Протез на дугу — правка карты (журнал карты), не отметка приёма: из приёма тоже доступен
          prosthesis={showArch ? (done) => (
            <ProsthesisForm patientId={patientId} picked={picked} teeth={teeth} onCancel={done} onDone={() => { done(); setPicked([]) }} />
          ) : undefined} />
      )}
      {/* Ассистент правку не открывает, но историю зуба видит — как медкарту */}
      {open != null && readOnly && (
        <div className="tooth-editor" role="group" aria-label={`Зуб ${open}`}>
          <div className="tooth-editor-head">
            <BigToothPreview number={open} patientId={patientId} phone={contactPhone(patient)} plan={work.get(open)?.plan} note={byNumber.get(open)?.note}
              look={{ state: byNumber.get(open)?.state, surfaces: byNumber.get(open)?.surfaces, endo: byNumber.get(open)?.endo, canals: byNumber.get(open)?.canals }} />
            <h3>Зуб {open}</h3>
          </div>
          <ToothWatch patientId={patientId} number={open} />
          <ToothHistoryButton patientId={patientId} number={open} phone={contactPhone(patient)} />
        </div>
      )}
      {open != null && visit && (
        // Из приёма — карточка зуба приёма (как в карточке приёма): «Убрать» вернёт на карте то, что было до приёма
        <VisitToothEditor key={teeth ? open : `${open}-loading`} appointmentId={visit.appointment.id} number={open} marked={own.get(open)}
          patientId={patientId} phone={contactPhone(patient)} onChart={byNumber.get(open)?.state} onChartEndo={byNumber.get(open)?.endo}
          onChartCanals={byNumber.get(open)?.canals}
          // План по зубу и услуги приёма на него («Удаление зуба · 18»), пока зуб в приёме не отмечен
          plan={own.has(open) ? work.get(open)?.plan : withVisitWork(work.get(open)?.plan, visitWork(visit.appointment, open))} onSaved={(fresh) => { marks.store(fresh); setPicked([]) }} onCancel={clear} onMore={backToChart} />
      )}
      {open != null && !readOnly && !visit && (
        // Нажали зуб, пока карта ещё грузится, — карточка начнётся заново с пришедшими данными, а не «Здоров»
        <ToothEditor key={teeth ? open : `${open}-loading`} patientId={patientId} number={open} tooth={byNumber.get(open)} phone={contactPhone(patient)}
          planned={(plan ?? []).filter((st) => st.tooth === open && !st.doneAt).map((st) => st.title).filter((x): x is string => Boolean(x))} onShowPlan={onShowPlan}
          planWork={work.get(open)?.plan}
          onSaved={(fresh) => { client.setQueryData(['teeth', patientId], fresh); setPicked([]) }} onCancel={clear}
          onPlan={() => { onPlan(open); setPicked([]) }} onMore={backToChart} />
      )}
      {/* Какой имплант на этом месте (V572): система, размер и партия — не искать под картой */}
      {open != null && byNumber.get(open)?.state === 'IMPLANT' && <ToothImplant patientId={patientId} number={open} />}
      {/* Работа технику по этому зубу — тот же заказ-наряд, что в «Лаборатории» (2026-12-17) */}
      {open != null && !readOnly && (
        <p className="row tooth-lab-row">
          <ToothLab patient={{ id: patientId, fullName: patientName }} number={open} plan={plan} appointment={visit?.appointment} />
        </p>
      )}
      <p className="hint legend tooth-legend">
        {(Object.keys(TOOTH_STATES) as State[]).filter((k) => k !== 'HEALTHY').map((k) => (
          <ToothLegendItem key={k} state={k} label={`${TOOTH_STATES[k][0]}${counts[k] ? ` · ${counts[k]}` : ''}`} />
        ))}
      </p>
      {/* Значки, как на референсе: уголки клетки, пломба и каналы */}
      <p className="hint legend tooth-legend tooth-keys">
        <ToothKeyItem kind="records" label="Есть записи" />
        <ToothKeyItem kind="filling" label="Пломба" />
        <ToothKeyItem kind="pulp" label={`Пульпа удалена${endoCounts.PULP_REMOVED ? ` · ${endoCounts.PULP_REMOVED}` : ''}`} />
        <ToothKeyItem kind="canals" label={`Каналы запломбированы${endoCounts.CANALS_FILLED ? ` · ${endoCounts.CANALS_FILLED}` : ''}`} />
        <ToothKeyItem kind="rdz" label={`Каналы по РДЗ${canalTeeth ? ` · ${canalTeeth}` : ''}`}
          title="Каналы с рабочей длиной: линия в своём корне, длина — по РДЗ; пунктир — РДЗ не измерена" />
      </p>
      {(prostheses.data?.length || (teeth ?? []).some((t) => t.state === 'IMPLANT')) ? (
        <p className="hint legend tooth-legend tooth-keys">
          <span className="tooth-legend-item tooth-key">∠ наклонный имплант</span>
          <span className="tooth-legend-item tooth-key">МЮ мультиюнит</span>
          <span className="tooth-legend-item tooth-key">Z скуловой · P птеригоидный</span>
          {[...new Set((prostheses.data ?? []).map((p) => p.kind))].map((k: ProsthesisKind) => (
            <span key={k} className="tooth-legend-item tooth-key" data-prosthesis={k}><span className="prosthesis-swatch" aria-hidden="true" /> {PROSTHESIS_KINDS[k][0]}</span>
          ))}
          {prostheses.data?.some((p) => p.pontics.length) && <span className="tooth-legend-item tooth-key">П понтик</span>}
        </p>
      ) : null}
      {/* План — пометкой в уголке; что именно сделать и «каким станет» — во вкладке «План» */}
      {[...work.values()].some((w) => w.plan.length > 0) && (
        <p className="hint legend tooth-legend">
          <ToothKeyItem kind="planned" label="Есть в плане лечения" />{' '}
          <button type="button" className="link" onClick={onShowPlan}>Что сделать — в «Плане» ›</button>
        </p>
      )}
      {marked.length > 0 && (
        // Зубы с одним состоянием — одной группой: «Пломба · 7: 17 МО, 21 ДН…», а не тринадцать строк подряд
        <ul className="marked-teeth marked-groups" aria-label="Отмеченные зубы">
          {groupByState(marked).map(([state, list]) => (
            <li key={state} className="marked-group" data-state={state}>
              <span className="marked-group-head">
                <span aria-hidden="true">{TOOTH_STATES[state][1]}</span> <b>{TOOTH_STATES[state][0]}</b> <span className="hint num">· {list.length}</span>
              </span>
              <span className="marked-group-teeth">
                {list.map((t) => {
                  const surf = hasSurfaces(state) ? surfacesText(t.number, t.surfaces) : ''
                  const chip = <><b className="num">{t.number}</b>{surf && <span className="marked-surf"> {surf}</span>}</>
                  return readOnly
                    ? <span key={t.number} className="marked-chip">{chip}</span>
                    : <button key={t.number} type="button" className="marked-chip" onClick={() => only(t.number)}>{chip}</button>
                })}
              </span>
              {list.map((t) => {
                const detail = markedDetail(t, state)
                return detail ? <span key={t.number} className="hint marked-detail"><b className="num">{t.number}</b> — {detail}</span> : null
              })}
            </li>
          ))}
        </ul>
      )}
      <ProsthesesList patientId={patientId} list={prostheses.data} readOnly={readOnly} />
      {/* Брекеты (V446): что стоит сейчас — дуга, лигатуры, пружины, резинки; в приёме с услугой «Брекеты…» — сразу открыт */}
      {teeth != null && (
        <OrthoBlock patientId={patientId} readOnly={readOnly} appointmentId={visit?.appointment.id} offered={offersOrtho}
          hint={orthoFromServices([...(visit?.appointment.services ?? []).map((l) => l.name), visit?.appointment.serviceName ?? ''])} />
      )}
      {report && <ToothReport patientId={patientId} phone={contactPhone(patient)} onClose={() => setReport(false)} />}
      {jaw3d && teeth && (
        <PatientJaw3d patientId={patientId} readOnly={readOnly} teeth={teeth} dentition={dentition} watches={watches} plan={plan} onClose={() => setJaw3d(false)}
          onTooth={(n) => { setJaw3d(false); batch.reset(); setPicked([n]) }} />
      )}
      {full && teeth && <ToothFullscreen teeth={teeth} dentition={dentition} patientName={patientName} onClose={() => setFull(false)} />}
    </section>
  )
}

/** Зубы по состояниям — в порядке TOOTH_STATES (кариес и «лечится» раньше сделанного); внутри — по номеру. */
function groupByState(list: Schemas['ToothView'][]): [ToothState, Schemas['ToothView'][]][] {
  return (Object.keys(TOOTH_STATES) as ToothState[])
    .map((state): [ToothState, Schemas['ToothView'][]] => [state, list.filter((t) => (t.state ?? 'HEALTHY') === state)])
    .filter(([, group]) => group.length > 0)
}

/** Что у зуба кроме состояния и поверхностей: каналы, имплант, заметка — одной строкой под группой; нет — ''. */
function markedDetail(t: Schemas['ToothView'], state: ToothState): string {
  const parts = [
    hasCanals(state) ? endoText(t.endo) : '',
    t.canals?.length ? canalsDetail(t.canals) : '',
    state === 'IMPLANT' && hasImplantInfo(t.implant) ? implantText(t.number, t.implant) : '',
    t.note ?? '',
  ].filter(Boolean)
  return parts.join(' · ')
}

/**
 * «Приём 12 дек: зубы этого приёма — 16, 26» — над картой, когда медкарта открыта из приёма: врач видит, что правки идут в
 * этот приём. Номер — кнопка: открыть карточку зуба (поправить, «Убрать» из приёма).
 */
function VisitLine({ appointment: a, marks, onTooth }: { appointment: Schemas['AppointmentView']; marks?: Schemas['VisitToothView'][]; onTooth: (n: number) => void }) {
  const day = a.startAt ? shortDate(a.startAt).replace(/ \d{4}$/, '') : ''
  return (
    <div className="visit-line" role="group" aria-label="Зубы этого приёма">
      <span>Приём {day}: зубы этого приёма — </span>
      {marks == null ? '…' : marks.length === 0 ? <span className="hint">не отмечены, нажмите зуб ниже</span> : marks.map((t, i) => (
        <span key={t.number} className="visit-line-tooth">
          {i > 0 && ', '}
          <button type="button" className="link num" onClick={() => onTooth(t.number)} aria-label={`Зуб ${t.number} этого приёма: ${visitToothText(t).replace(/^\d+ · /, '')}`}>{t.number}</button>
        </span>
      ))}
    </div>
  )
}

/** Подсказка внутри «Дуги» врачу: зубы выбирают по одному или несколько. */
const CHART_ARCH_TEXTS: ArchTexts = {
  jaw: 'Челюсть', upper: 'Верхняя', lower: 'Нижняя', both: 'Обе', hint: 'Нажмите зуб — или несколько зубов', right: 'ПРАВАЯ', left: 'ЛЕВАЯ',
}

/** @param onMore «＋ Выбрать несколько зубов»: к карте, выбор остаётся — нажать ещё зубы и поставить всем одно состояние */
function ToothEditor({ patientId, number, tooth, phone, planned = [], planWork, onShowPlan, onSaved, onCancel, onPlan, onMore }: {
  patientId: number
  number: number
  tooth?: Tooth
  phone?: string | null
  /** Невыполненные этапы плана по этому зубу: на схеме они красным — без этой строки казалось, что «Здоров» не сохранился (2026-12-10) */
  planned?: string[]
  /** Виды работ тех же этапов — «Как будем лечить» в «Зуб крупно» */
  planWork?: readonly PlanKind[]
  onShowPlan?: () => void
  onSaved: (teeth: Tooth[]) => void
  onCancel: () => void
  onPlan: () => void
  onMore: () => void
}) {
  const [state, setState] = useState<State>(tooth?.state ?? 'HEALTHY')
  const [note, setNote] = useState(tooth?.note ?? '')
  const [surfaces, setSurfaces] = useState<Surface[]>(tooth?.surfaces ?? [])
  const [endo, setEndo] = useState<ToothEndo>(tooth?.endo ?? 'NONE')
  // Имплант подробно (V442): не меняли — не отправляем, сервер оставит как был
  const [implant, setImplant] = useState<Implant>(tooth?.implant ?? {})
  const implantChanged = state === 'IMPLANT' && JSON.stringify(implant) !== JSON.stringify(tooth?.implant ?? {})
  // Поверхности — только у кариеса, лечения и пломбы; у коронки и прочих сервер их всё равно очистит
  const sent = hasSurfaces(state) ? surfaces : []
  // Каналы — у всех, кроме удалённого и импланта (сервер их там очистит)
  const sentEndo: ToothEndo = hasCanals(state) ? endo : 'NONE'
  // Каналы с РДЗ (V332): не меняли — не отправляем, сервер оставит как были
  const [startCanals] = useState(() => toDrafts(tooth?.canals))
  const [canals, setCanals] = useState(startCanals)
  const canalsError = hasCanals(state) ? canals.map(draftError).find(Boolean) : undefined
  const sentCanals = hasCanals(state) && !sameCanals(canals, startCanals) ? fromDrafts(canals) : undefined
  const changed = state !== (tooth?.state ?? 'HEALTHY') || note.trim() !== (tooth?.note ?? '')
    || sent.join('') !== (hasSurfaces(tooth?.state) ? (tooth?.surfaces ?? []).join('') : '')
    || sentEndo !== (tooth?.endo ?? 'NONE') || sentCanals != null || implantChanged
  const save = useMutation<Tooth[], ApiError>({
    mutationFn: () => unwrap(api.PUT('/api/patients/{patientId}/teeth/{number}', {
      params: { path: { patientId, number } }, body: {
        state, surfaces: sent, endo: sentEndo, canals: sentCanals, note: note.trim() || undefined,
        implant: implantChanged ? { kind: implant.kind, site: implant.site, axis: implant.axis, top: implant.top } : undefined,
      },
    })),
    onSuccess: onSaved,
  })
  return (
    <form ref={revealOnMount} className="form tooth-editor" aria-label={`Зуб ${number}`} onSubmit={(e) => { e.preventDefault(); if (!canalsError) save.mutate() }}>
      <div className="tooth-editor-head">
        <BigToothPreview number={number} patientId={patientId} phone={phone} plan={planWork} note={note.trim() || tooth?.note}
          look={{ state, surfaces, endo: sentEndo, canals: canalsError ? tooth?.canals : fromDrafts(canals) }} />
        <div>
          <h3>Зуб {number}{tooth?.updatedAt ? <span className="hint"> · {tooth.doctorName ? `${tooth.doctorName}, ` : ''}{shortDate(tooth.updatedAt)}</span> : null}</h3>
        </div>
        <button type="button" className="btn small more-teeth" onClick={onMore} title="Вернуться к карте и нажать ещё зубы — поставите им всем одно состояние">＋ Выбрать несколько зубов</button>
      </div>
      {planned.length > 0 && (
        <p className="hint tooth-plan-note">
          В плане лечения: <b>{[...new Set(planned)].join(', ')}</b> — на схеме красным. Состояние зуба на карте — ниже.
          {onShowPlan && <> <button type="button" className="link" onClick={onShowPlan}>Открыть план ›</button></>}
        </p>
      )}
      <div className="segments wrap" role="group" aria-label="Состояние">
        {Object.entries(TOOTH_STATES).map(([k, [label, icon]]) => (
          <button key={k} type="button" aria-pressed={state === k} onClick={() => setState(k as State)}>{icon} {label}</button>
        ))}
      </div>
      {hasSurfaces(state) && <SurfacePicker number={number} value={surfaces} onChange={setSurfaces} state={state} />}
      {state === 'IMPLANT' && <ImplantFields number={number} value={implant} onChange={setImplant} />}
      {hasCanals(state) && <EndoPicker value={endo} onChange={(e) => { setEndo(e); setCanals(doneByEndo(canals, e)) }} />}
      {hasCanals(state) && <CanalsEditor number={number} value={canals} onChange={setCanals} endo={endo} onEndo={setEndo} expanded={sentEndo !== 'NONE'} />}
      <label className="field"><span>Заметка</span>
        <textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {save.error && <p className="error" role="alert">{Object.values(save.error.fieldErrors)[0] ?? save.error.message}</p>}
      <div className="actions">
        <button type="submit" className="btn primary" disabled={save.isPending || Boolean(canalsError)}>Сохранить</button>
        {/* Изменили зуб — сначала сохраняем, потом в план: правка не теряется */}
        <button type="button" className="btn" disabled={save.isPending}
          onClick={() => (changed ? save.mutate(undefined, { onSuccess: (fresh) => { onSaved(fresh); onPlan() } }) : onPlan())}>В план лечения</button>
        <button type="button" className="btn" onClick={onCancel}>Отмена</button>
      </div>
      <ToothWatch patientId={patientId} number={number} />
      <ToothHistoryButton patientId={patientId} number={number} phone={phone} />
    </form>
  )
}

function Notes({ patientId }: { patientId: number }) {
  const notes = useQuery({
    queryKey: ['notes', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/notes', { params: { path: { patientId } } })),
  })
  // Пусто, загрузка или ошибка — не белый экран вкладки (QA 2026-11-25: было `return null`)
  if (notes.isPending) return <Loading />
  if (notes.error) return <p className="error" role="alert">{notes.error.message}</p>
  if (!notes.data?.length) {
    return (
      <EmptyState compact title="Заметок о визитах пока нет">
        Врач пишет заметку в карточке приёма, в блоке «Приём», — она появится здесь.
      </EmptyState>
    )
  }
  return (
    <section className="card-block">
      <h2>Заметки о визитах</h2>
      <ul className="notes">
        {notes.data.map((n) => (
          <li key={n.appointmentId}>
            {/* Заметки всех врачей пациента: чужая — только для чтения, с «Врач: …» (кто вёл приём) */}
            <span className="hint">{n.startAt ? shortDate(n.startAt) : ''}{n.editable === false
              ? (n.visitDoctorName ? ` · Врач: ${n.visitDoctorName}` : '')
              : (n.doctorName ? ` · ${n.doctorName}` : '')}</span>
            <p>{n.note}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
