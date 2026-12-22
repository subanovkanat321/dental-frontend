import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { ask } from '../lib/confirm'
import { Fold } from '../layout/Fold'
import { MultiToothPanel } from '../medical/MultiTeeth'
import { SurfacePicker } from '../medical/SurfaceDiagram'
import { ToothFormula } from '../medical/ToothFormula'
import { TeethViewSwitch, ToothArch, type ArchInfo } from '../medical/ToothArch'
import { useTeethView } from '../medical/teethView'
import { dentitionByAge, type Dentition } from '../medical/dentition'
import { DentitionSwitch } from '../medical/DentitionSwitch'
import { ToothFullscreen } from '../medical/ToothFullscreen'
import { ToothFigure } from '../medical/ToothGlyph'
import { TOOTH_STATES, hasCanals, hasSurfaces, stateText, visitToothText, withCanals, type Surface, type ToothEndo, type ToothState } from '../medical/toothStates'
import { EndoPicker } from '../medical/EndoPicker'
import { CanalsEditor } from '../medical/CanalsEditor'
import { draftError, fromDrafts, sameCanals, toDrafts, type Canal } from '../medical/canals'
import { EditButton } from '../layout/EditButton'
import { revealOnMount } from '../lib/reveal'
import { contactPhone } from '../lib/guardian'
import { BigToothPreview } from '../medical/BigTooth'
import { suggestedState, type PlanKind } from '../medical/planKinds'
import { ToothHistoryButton } from '../medical/ToothHistory'
import { ToothWatch } from '../medical/ToothWatch'
import { useLongPress } from '../medical/longPress'
import { ProsthesesList } from '../medical/FullArch'
import { PROSTHESIS_KINDS, prosthesisByTooth } from '../medical/implants'
import { TeethServiceAdd } from './TeethServiceAdd'
import { useVisitMarks, visitWork, VISIT_STATES } from './visitMarks'

type Appointment = Schemas['AppointmentView']
type VisitTooth = Schemas['VisitToothView']
type Me = Schemas['BookingViewsMe']

/**
 * «Зубы» в карточке приёма — одна строка-раскрывашка «Зубы · 14, 36»: врач прямо в карточке отмечает, какие зубы лечил и что сделал. Сервер в одной
 * транзакции обновляет карту зубов пациента и запоминает отметку за приёмом — из этого «История по
 * визитам» в медкарте. Ассистент видит список, отмечает врач приёма или админ (проверяет сервер).
 *
 * Формула — та же, что карта зубов в медкарте (ToothFormula), но открывается по кнопке: в карточке
 * приёма много всего, а зубы отмечают раз-другой за визит. Карточка из расписания (есть onOpen) — формулы здесь нет:
 * строка ведёт сразу на «Зубы» медкарты этого приёма (MedicalRecord с visit), запись — те же {@link useVisitMarks}.
 */
/**
 * @param open раскрыть сразу — шаг «Зубы» карточки по шагам: на этом шаге зубы и есть главное
 * @param onOpen карточка открыта из расписания, медкарта рядом (2026-12-12, владелец: «а нельзя сразу перейти на зубы в
 *   медкарте?»): строка без формулы внутри — нажали, и сразу «Зубы» медкарты в режиме этого приёма (отметки, «＋ Услуга на
 *   выбранные» — те же). Справа — зубы этого приёма. Без onOpen (приём из карточки пациента, шаг «Зубы») — формула здесь
 */
export function VisitTeeth({ appointment: a, me, readOnly, onMedical, onOpen: onOpenChart, open: openFold = false, title = 'Зубы' }: {
  appointment: Appointment; me?: Me; readOnly: boolean; onMedical?: () => void; onOpen?: () => void; open?: boolean; title?: string
}) {
  const patientId = a.patient.id
  // Карточка из расписания: строка ведёт в медкарту, но зуб можно отметить и тут же, не теряя заметку (2026-12-22)
  const [inline, setInline] = useState(false)
  const onOpen = inline ? undefined : onOpenChart
  const { teeth, many, unmark, store } = useVisitMarks(a)
  // Шаг «Зубы» (по шагам) — формула сразу, без «＋ Отметить зуб»
  const [picking, setPicking] = useState(openFold && !readOnly)
  // Выбор — всегда «несколько», как в медкарте (2026-12-10): один зуб — его карточка, два и больше — общая панель
  const [picked, setPicked] = useState<number[]>([])
  const open = picked.length === 1 ? picked[0]! : null
  const multi = picked.length > 1
  const boxRef = useRef<HTMLDivElement>(null)
  const [full, setFull] = useState(false)
  const [view] = useTeethView()
  // Что сейчас на карте пациента — подсказка в редакторе («На карте: кариес») и «На весь экран»; тот же ключ, что у медкарты
  const chart = useQuery({
    queryKey: ['teeth', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/teeth', { params: { path: { patientId: patientId } } })),
    // Сменный прикус: какие зубы ещё молочные — по карте, поэтому и при выборе зуба
    enabled: patientId != null && (full || picking),
    retry: false,
  })
  // Протез на всю дугу (V442, All-on-4/6): полоса над зубами, понтики и строка под отметками — как в медкарте; тот же ключ
  const prostheses = useQuery({
    queryKey: ['prostheses', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/prostheses', { params: { path: { patientId } } })),
    enabled: patientId != null && !onOpen,
    retry: false,
  })
  const onProsthesis = prosthesisByTooth(prostheses.data)
  /** Зуб в протезе: полоса протеза, понтик и слово для диктора («опора · постоянный несъёмный…»). */
  const inProsthesis = (n: number) => {
    const p = onProsthesis.get(n)
    const pontic = Boolean(p?.pontics.includes(n))
    return { p, pontic, text: p ? `${pontic ? 'понтик' : 'опора'} · ${PROSTHESIS_KINDS[p.kind][1].toLowerCase()}` : '' }
  }
  // Долгое нажатие (телефон) или правая кнопка (компьютер) на зубе — то же, что нажатие: добавить к выбору или снять
  const longPress = useLongPress()
  // Прикус (V163) — тот же переключатель, что в медкарте: ребёнку со сменным прикусом не нужно уходить из приёма. Ассистент меняет только у себя на экране
  const client = useQueryClient()
  const [savedDentition, setSavedDentition] = useState<Dentition | null>(a.patient.dentition ?? null)
  const saveDentition = useMutation<Schemas['PatientView'], ApiError, Dentition | null>({
    mutationFn: (d) => unwrap(api.PUT('/api/patients/{patientId}/dentition', { params: { path: { patientId: patientId! } }, body: d ? { dentition: d } : {} })),
    onSuccess: (fresh) => {
      setSavedDentition(fresh.dentition ?? null)
      void client.invalidateQueries({ queryKey: ['patient-card', patientId] })
      void client.invalidateQueries({ queryKey: ['appointments'] })
    },
    onError: () => setSavedDentition(a.patient.dentition ?? null),
  })
  const changeDentition = (d: Dentition | null) => {
    setSavedDentition(d)
    setPicked([])
    if (!readOnly && patientId != null) saveDentition.mutate(d)
  }
  const meta = teeth.data ? (teeth.data.length ? teeth.data.map((t) => t.number).join(', ') : 'не отмечены') : ''
  if (onOpen) {
    return (
      <section className="fold visit-teeth-row" aria-label="Зубы этого приёма">
        <button type="button" className="fold-head" onClick={onOpen} aria-label={`${title}${meta ? ` · ${meta}` : ''} — открыть зубы в медкарте`}>
          <span className="fold-title">{title}</span>
          {meta && <span className="fold-meta">{meta}</span>}
          <span className="fold-chev" aria-hidden="true">›</span>
        </button>
        {!readOnly && (
          <button type="button" className="btn small visit-teeth-here" onClick={() => { setInline(true); setPicking(true) }}>🦷 Отметить зуб здесь</button>
        )}
      </section>
    )
  }
  // Зубы приёма не пришли — не «блока нет», а повтор: иначе врач решит, что отметить зубы здесь нельзя
  if (teeth.error) {
    return (
      <p className="hint small" role="alert">Не удалось загрузить зубы приёма. <button type="button" className="link" onClick={() => void teeth.refetch()}>Повторить</button></p>
    )
  }
  if (!teeth.data) return null
  const marked = teeth.data
  if (readOnly && marked.length === 0) return null
  const byNumber = new Map(marked.map((t) => [t.number, t]))
  const fullButton = (
    <button type="button" className="btn small chart-full" onClick={() => setFull(true)} aria-label="На весь экран" title="На весь экран — показать пациенту">⛶</button>
  )
  // Прикус — как на карте зубов в медкарте: выбранный у пациента или по возрасту (V163)
  const dentition = savedDentition ?? dentitionByAge(a.patient.birthDate)

  // Сохранили — выбор с нуля: следующий зуб не добавится к прошлым
  function reset() {
    setPicking(false)
    setPicked([])
  }
  function saved(fresh: VisitTooth[]) {
    store(fresh)
    // Формула остаётся открытой: врач отмечает зубы подряд, без лишнего нажатия
    setPicked([])
  }
  const cancelPicking = () => {
    setPicking(false)
    setPicked([])
    many.reset()
  }

  const tapTooth = (n: number) => {
    if (picked.length < 2) many.reset()
    setPicked(picked.includes(n) ? picked.filter((x) => x !== n) : [...picked, n])
  }
  /** «＋ Выбрать несколько зубов» из карточки зуба: к формуле, выбор остаётся. */
  const backToChart = () => {
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    boxRef.current?.scrollIntoView?.({ block: 'start', behavior: reduce ? 'auto' : 'smooth' })
  }
  // Как в «Рядах» (tooth ниже): отметка приёма главнее, иначе — карта пациента (пломбы, коронки прошлых визитов).
  // До 2026-12-10 дуга брала только отметки приёма — коронки с карты в «Дуге» не было видно (владелец: «в дуге не отмечается»)
  const archInfo = (n: number): ArchInfo => {
    const own = byNumber.get(n)
    const t = own ?? chart.data?.find((c) => c.number === n)
    const state = t?.state
    const text = state ? withCanals(stateText(n, state, t?.surfaces, t?.endo), state, t?.canals) : null
    const { p, pontic, text: arch } = inProsthesis(n)
    // Имплант подробно (наклон, мультиюнит) — с карты пациента: отметка приёма его не хранит
    const implant = state === 'IMPLANT' ? chart.data?.find((c) => c.number === n)?.implant : undefined
    return {
      state: state ?? 'HEALTHY', surfaces: t?.surfaces, endo: t?.endo, implant, prosthesis: p ? { id: p.id, kind: p.kind } : null, pontic,
      label: `Зуб ${n}: ${own ? text : text ? `на карте: ${text}` : 'не отмечен'}${arch ? ` · ${arch}` : ''}`,
    }
  }
  // Провели пальцем по зубам, подержали палец или «Быстро: …» — добавить к выбору (add false — снять)
  const sweep = (numbers: number[], add: boolean) => {
    if (picked.length < 2) many.reset()
    setPicked(add ? [...picked, ...numbers.filter((n) => !picked.includes(n))] : picked.filter((n) => !numbers.includes(n)))
  }

  const tooth = (n: number) => {
    // Отметка этого приёма главнее; не отмечен в приёме — как на карте пациента (пломбы, коронки прошлых визитов), как «На весь экран»
    const own = byNumber.get(n)
    const t = own ?? chart.data?.find((c) => c.number === n)
    const state = t?.state
    const text = state ? withCanals(stateText(n, state, t?.surfaces, t?.endo), state, t?.canals) : null
    const { p, pontic, text: arch } = inProsthesis(n)
    const label = `${own ? text : text ? `на карте: ${text}` : 'не отмечен'}${arch ? ` · ${arch}` : ''}`
    const isPicked = picked.includes(n)
    return (
      <button key={n} type="button" className={`tooth${open === n ? ' active' : ''}${isPicked ? ' picked' : ''}`} data-state={state ?? 'HEALTHY'}
        data-prosthesis={p?.kind} aria-label={`Зуб ${n}: ${label}`} aria-pressed={isPicked}
        {...longPress(() => sweep([n], !isPicked))} onClick={() => tapTooth(n)}>
        {isPicked && <span aria-hidden="true" className="tooth-check">✓</span>}
        <ToothFigure number={n} state={state} surfaces={t?.surfaces} endo={t?.endo} canals={t?.canals} />
        {pontic && <span aria-hidden="true" className="tooth-pontic-tag">П</span>}
      </button>
    )
  }

  return (
    // Зубов ещё нет — нажали «Зубы · не отмечены» затем, чтобы отметить: сразу формула (как «＋ Отметить зуб»), без второго нажатия
    <Fold title={title} label="Зубы этого приёма" meta={marked.length ? marked.map((t) => t.number).join(', ') : 'не отмечены'} defaultOpen={openFold}
      onToggle={(opened) => { if (opened && !readOnly && marked.length === 0 && open == null) setPicking(true) }}>
    <div className="visit-teeth" ref={boxRef}>
      {marked.length > 0 && (
        <ul className="marked-teeth" aria-label="Отмеченные зубы приёма">
          {marked.map((t) => (
            <li key={t.number} className="line-edit">
              <span>{visitToothText(t)}</span>
              {!readOnly && (
                <EditButton label={`Изменить зуб ${t.number}`} onClick={() => { many.reset(); setPicking(true); setPicked([t.number]) }} />
              )}
              {!readOnly && (
                <button type="button" className="link" aria-label={`Убрать зуб ${t.number} из приёма`} disabled={unmark.isPending}
                  onClick={() => void ask(`Убрать зуб ${t.number} из этого приёма?`, { ok: 'Убрать' }).then((ok) => ok && unmark.mutate(t.number, { onSuccess: reset }))}>убрать</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {unmark.error && <p className="error" role="alert">{unmark.error.message}</p>}
      {/* Протез на дугу пациента — только посмотреть; поставить, изменить, убрать — в медкарте («Зубы» → «🦷 Протез на имплантах») */}
      <ProsthesesList patientId={patientId} list={prostheses.data} readOnly />
      {/* Формула закрыта — «На весь экран» значком рядом с кнопкой; открыта — в её шапке */}
      {!readOnly && !picking && (
        <div className="chart-head">
          <button type="button" className="btn" onClick={() => setPicking(true)}>{marked.length ? '＋ Отметить ещё зуб' : '＋ Отметить зуб'}</button>
          {patientId != null && fullButton}
        </div>
      )}
      {readOnly && patientId != null && <div className="chart-head">{fullButton}</div>}
      {!readOnly && picking && (
        <>
          <div className="chart-head">
            <p className="hint small">{multi ? 'Отмечено ✓ — поставьте им одно состояние ниже.' : 'Нажмите зуб, который лечили, — или несколько зубов: им можно поставить одно состояние.'}</p>
            <TeethViewSwitch />
            {patientId != null && fullButton}
          </div>
          <DentitionSwitch value={dentition} saved={savedDentition} birthDate={a.patient.birthDate} onChange={changeDentition}
            disabled={saveDentition.isPending} />
          {saveDentition.error && <p className="error" role="alert">{saveDentition.error.message}</p>}
          {view === 'arch' ? (
            // Проведение пальцем — когда выбор начат: с пустым выбором палец листает страницу
            <ToothArch dentition={dentition} teeth={chart.data} info={archInfo} picked={picked} active={open} multi={picked.length > 0} onTap={tapTooth}
              onSweep={sweep} />
          ) : (
            <ToothFormula className="visit-formula" render={tooth} dentition={dentition} teeth={chart.data} />
          )}
          {multi && (
            <MultiToothPanel numbers={picked} states={VISIT_STATES} patientId={patientId}
              onApply={(state, surfaces, endo) => many.mutate({ numbers: picked, state, surfaces, endo }, { onSuccess: reset })} applying={many.isPending} error={many.error}
              onClear={() => { setPicked([]); many.reset() }}
              onToggle={(n) => setPicked(picked.filter((x) => x !== n))}
              // «＋ Услуга на выбранные» — строкой в «Услуги» приёма (права те же, что у «＋ Услуга»; проверяет сервер)
              addService={me && a.status !== 'CANCELLED' ? (done) => <TeethServiceAdd appointment={a} me={me} teeth={[...picked].sort((x, y) => x - y)} onDone={done} /> : undefined} />
          )}
          {open != null && (
            // Карта ещё не пришла (или не пришла вовсе) — редактор не начинает с пустых каналов, заметки и поверхностей: иначе «Сохранить» стёрло бы их на карте
            <VisitToothEditor key={chart.data || patientId == null ? open : `${open}-loading`} appointmentId={a.id} number={open} marked={byNumber.get(open)}
              patientId={patientId} phone={contactPhone(a.patient)}
              chartStatus={patientId == null ? 'ok' : chart.data ? 'ok' : chart.isError ? 'failed' : 'loading'}
              onChartNote={chart.data?.find((t) => t.number === open)?.note}
              onChartSurfaces={chart.data?.find((t) => t.number === open)?.surfaces}
              onChart={chart.data?.find((t) => t.number === open)?.state}
              onChartEndo={chart.data?.find((t) => t.number === open)?.endo}
              onChartCanals={chart.data?.find((t) => t.number === open)?.canals}
              // Услуга приёма на этот зуб («Удаление зуба · 18»), а зуб ещё не отмечен — в 3D «Как будем лечить»
              plan={byNumber.has(open) ? undefined : visitWork(a, open)}
              onSaved={saved} onCancel={cancelPicking} onMore={backToChart} />
          )}
          {/* У карточки одного зуба своя «Отмена» */}
          {open == null && <button type="button" className="btn ghost" onClick={cancelPicking}>Отмена</button>}
        </>
      )}
      {onMedical && <button type="button" className="link" onClick={onMedical}>Вся медкарта: план, снимки, история ›</button>}
      {full && (
        <ToothFullscreen teeth={chart.data ?? marked} dentition={dentition} highlight={marked.map((t) => t.number)} patientName={a.patient.fullName}
          onClose={() => setFull(false)} />
      )}
    </div>
    </Fold>
  )
}

/** @param onMore «＋ Выбрать несколько зубов»: к формуле, выбор остаётся — нажать ещё зубы и поставить всем одно состояние */
export function VisitToothEditor({ appointmentId, number, marked, patientId, phone, onChart, chartStatus, onChartNote, onChartSurfaces, onChartEndo, onChartCanals, plan, onSaved, onCancel, onMore }: {
  appointmentId: number
  number: number
  marked?: VisitTooth
  patientId?: number | null
  phone?: string | null
  onChart?: ToothState
  /** Карта зубов пациента: пришла, ещё грузится или не загрузилась (тогда не сохраняем — можно стереть каналы и заметку на карте) */
  chartStatus?: 'ok' | 'loading' | 'failed'
  /** Заметка зуба на карте — с неё начинаем: отметка приёма её не стирает */
  onChartNote?: string
  /** Поверхности зуба на карте — с них начинаем: врач правит, а не вводит заново */
  onChartSurfaces?: Surface[]
  /** Каналы на карте сейчас — с них начинаем: отметка приёма их не стирает */
  onChartEndo?: ToothEndo
  /** Каналы с РДЗ на карте (V332): записаны в этом приёме — с них, иначе с карты; не меняли — не отправляем */
  onChartCanals?: Canal[]
  /** Несделанные работы плана по зубу — «Как будем лечить» в «Зуб крупно» */
  plan?: readonly PlanKind[]
  onSaved: (teeth: VisitTooth[]) => void
  onCancel: () => void
  onMore: () => void
}) {
  const [state, setState] = useState<ToothState | null>(marked?.state ?? null)
  const [note, setNote] = useState(marked?.note ?? onChartNote ?? '')
  const [surfaces, setSurfaces] = useState<Surface[]>(marked?.surfaces ?? onChartSurfaces ?? [])
  const [endo, setEndo] = useState<ToothEndo>(marked?.endo ?? onChartEndo ?? 'NONE')
  const suggested = suggestedState(plan)
  const sentEndo: ToothEndo = hasCanals(state) ? endo : 'NONE'
  const [startCanals] = useState(() => toDrafts(marked?.canals?.length ? marked.canals : onChartCanals))
  const [canals, setCanals] = useState(startCanals)
  const canalsError = hasCanals(state) ? canals.map(draftError).find(Boolean) : undefined
  const sentCanals = hasCanals(state) && !sameCanals(canals, startCanals) ? fromDrafts(canals) : undefined
  const path = { params: { path: { id: appointmentId, number } } }
  const save = useMutation<VisitTooth[], ApiError>({
    mutationFn: () => unwrap(api.PUT('/api/appointments/{id}/teeth/{number}', {
      ...path, body: { state: state!, surfaces: hasSurfaces(state) ? surfaces : [], endo: sentEndo, canals: sentCanals, note: note.trim() || undefined },
    })),
    onSuccess: onSaved,
  })
  const remove = useMutation<VisitTooth[], ApiError>({
    mutationFn: () => unwrap(api.DELETE('/api/appointments/{id}/teeth/{number}', path)),
    onSuccess: onSaved,
  })
  const error = save.error ?? remove.error
  const busy = save.isPending || remove.isPending
  return (
    <form ref={revealOnMount} className="form tooth-editor" aria-label={`Зуб ${number}`} onSubmit={(e) => { e.preventDefault(); if (state && !canalsError) save.mutate() }}>
      <div className="tooth-editor-head">
        <BigToothPreview number={number} patientId={patientId} phone={phone} plan={plan} note={note.trim() || marked?.note}
          look={{ state: state ?? onChart, surfaces: state ? surfaces : undefined, endo: state ? sentEndo : onChartEndo, canals: canalsError ? onChartCanals : fromDrafts(canals) }} />
        <div>
          <h3>Зуб {number}{onChart && onChart !== 'HEALTHY' && !marked ? <span className="hint"> · на карте: {TOOTH_STATES[onChart][0].toLowerCase()}</span> : null}</h3>
        </div>
        <button type="button" className="btn small more-teeth" onClick={onMore} title="Вернуться к карте и нажать ещё зубы — поставите им всем одно состояние">＋ Выбрать несколько зубов</button>
      </div>
      <div className="segments wrap" role="group" aria-label="Что сделали">
        {VISIT_STATES.map((k) => (
          <button key={k} type="button" aria-pressed={state === k} onClick={() => setState(k)}>{TOOTH_STATES[k][1]} {TOOTH_STATES[k][0]}</button>
        ))}
      </div>
      {!state && suggested && suggested !== onChart && (
        <p className="hint tooth-suggest">
          По работе на этом зубе подойдёт:{' '}
          <button type="button" className="link" onClick={() => setState(suggested)}>{TOOTH_STATES[suggested][1]} {TOOTH_STATES[suggested][0]}</button>
        </p>
      )}
      {hasSurfaces(state) && <SurfacePicker number={number} value={surfaces} onChange={setSurfaces} state={state} />}
      {state && hasCanals(state) && <EndoPicker value={endo} onChange={setEndo} />}
      {state && hasCanals(state) && <CanalsEditor number={number} value={canals} onChange={setCanals} expanded={sentEndo !== 'NONE'} />}
      <label className="field"><span>Заметка (необязательно): например, материал пломбы</span>
        <input maxLength={500} value={note} placeholder="Материал" onChange={(e) => setNote(e.target.value)} />
      </label>
      {chartStatus === 'failed' && <p className="error" role="alert">Карта зубов не загрузилась — закройте карточку и откройте снова, иначе сохранение могло бы стереть каналы и заметку на карте.</p>}
      {error && <p className="error" role="alert">{Object.values(error.fieldErrors)[0] ?? error.message}</p>}
      <div className="actions">
        <button type="submit" className="btn primary" disabled={busy || !state || Boolean(canalsError) || chartStatus === 'loading' || chartStatus === 'failed'}>Сохранить</button>
        {/* Отметили по ошибке: на карте вернётся, как было до приёма (если её с тех пор не меняли) */}
        {marked && <button type="button" className="btn" disabled={busy} onClick={() => remove.mutate()}>Убрать</button>}
        <button type="button" className="btn ghost" onClick={onCancel}>Отмена</button>
      </div>
      {patientId != null && <ToothWatch patientId={patientId} number={number} />}
      {patientId != null && <ToothHistoryButton patientId={patientId} number={number} phone={phone} />}
    </form>
  )
}
