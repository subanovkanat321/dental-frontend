import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { Fold } from '../layout/Fold'
import { MultiToothPanel } from '../medical/MultiTeeth'
import { SurfacePicker } from '../medical/SurfaceDiagram'
import { ToothFormula } from '../medical/ToothFormula'
import { TeethViewSwitch, ToothArch, type ArchInfo } from '../medical/ToothArch'
import { useTeethView } from '../medical/teethView'
import { dentitionOf } from '../medical/dentition'
import { ToothFullscreen } from '../medical/ToothFullscreen'
import { ToothFigure, ToothPreview } from '../medical/ToothGlyph'
import { TOOTH_STATES, hasCanals, hasSurfaces, stateText, visitToothText, withCanals, type Surface, type ToothEndo, type ToothState } from '../medical/toothStates'
import { EndoPicker } from '../medical/EndoPicker'
import { CanalsEditor } from '../medical/CanalsEditor'
import { draftError, fromDrafts, sameCanals, toDrafts, type Canal } from '../medical/canals'
import { EditButton } from '../layout/EditButton'
import { revealOnMount } from '../lib/reveal'
import { contactPhone } from '../lib/guardian'
import { ToothHistoryButton } from '../medical/ToothHistory'
import { useLongPress } from '../medical/longPress'
import { TeethServiceAdd } from './TeethServiceAdd'

type Appointment = Schemas['AppointmentView']
type VisitTooth = Schemas['VisitToothView']
type Me = Schemas['BookingViewsMe']

/** Что делают на приёме — в порядке частоты; «Здоров» не нужен: здоровый зуб не отмечают. */
const STATES: ToothState[] = ['TREATING', 'FILLING', 'CROWN', 'MISSING', 'IMPLANT', 'CARIES']

/**
 * «Зубы» в карточке приёма — одна строка-раскрывашка «Зубы · 14, 36»: врач прямо в карточке отмечает, какие зубы лечил и что сделал. Сервер в одной
 * транзакции обновляет карту зубов пациента и запоминает отметку за приёмом — из этого «История по
 * визитам» в медкарте. Ассистент видит список, отмечает врач приёма или админ (проверяет сервер).
 *
 * Формула — та же, что карта зубов в медкарте (ToothFormula), но открывается по кнопке: в карточке
 * приёма много всего, а зубы отмечают раз-другой за визит. Здесь же — «Карта зубов и план лечения ›»
 * (вся медкарта): одна точка входа к зубам из приёма.
 */
/** @param open раскрыть сразу — шаг «Зубы» карточки по шагам: на этом шаге зубы и есть главное */
export function VisitTeeth({ appointment: a, me, readOnly, onMedical, open: openFold = false, title = 'Зубы' }: { appointment: Appointment; me?: Me; readOnly: boolean; onMedical?: () => void; open?: boolean; title?: string }) {
  const client = useQueryClient()
  const patientId = a.patient.id
  const teeth = useQuery({
    queryKey: ['visit-teeth', a.id],
    queryFn: () => unwrap(api.GET('/api/appointments/{id}/teeth', { params: { path: { id: a.id } } })),
    retry: false,
  })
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
  const many = useMutation<VisitTooth[], ApiError, { state: ToothState; surfaces: Surface[]; endo?: ToothEndo }>({
    mutationFn: ({ state, surfaces, endo }) => unwrap(api.POST('/api/appointments/{id}/teeth/batch', {
      params: { path: { id: a.id } }, body: { numbers: picked, state, surfaces, endo },
    })),
    onSuccess: (fresh) => saved(fresh),
  })
  // «убрать» прямо из списка — отметили не тот зуб
  const unmark = useMutation<VisitTooth[], ApiError, number>({
    mutationFn: (number) => unwrap(api.DELETE('/api/appointments/{id}/teeth/{number}', { params: { path: { id: a.id, number } } })),
    onSuccess: (fresh) => saved(fresh),
  })
  // Долгое нажатие (телефон) или правая кнопка (компьютер) на зубе — то же, что нажатие: добавить к выбору или снять
  const longPress = useLongPress()
  if (teeth.error || !teeth.data) return null
  const marked = teeth.data
  if (readOnly && marked.length === 0) return null
  const byNumber = new Map(marked.map((t) => [t.number, t]))
  const fullButton = (
    <button type="button" className="btn small chart-full" onClick={() => setFull(true)} aria-label="На весь экран" title="На весь экран — показать пациенту">⛶</button>
  )
  // Прикус — как на карте зубов в медкарте: выбранный у пациента или по возрасту (V163)
  const dentition = dentitionOf(a.patient)

  function saved(fresh: VisitTooth[]) {
    client.setQueryData(['visit-teeth', a.id], fresh)
    // Карта зубов и история пациента изменились на сервере — перечитать, где открыты
    void client.invalidateQueries({ queryKey: ['teeth', patientId] })
    void client.invalidateQueries({ queryKey: ['teeth-history', patientId] })
    // Сохранили — выбор с нуля: следующий зуб не добавится к прошлым
    setPicking(false)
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
  /** «＋ Ещё зуб» из карточки зуба: к формуле, выбор остаётся. */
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
    return { state: state ?? 'HEALTHY', surfaces: t?.surfaces, endo: t?.endo, label: `Зуб ${n}: ${own ? text : text ? `на карте: ${text}` : 'не отмечен'}` }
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
    const label = own ? text : text ? `на карте: ${text}` : 'не отмечен'
    const isPicked = picked.includes(n)
    return (
      <button key={n} type="button" className={`tooth${open === n ? ' active' : ''}${isPicked ? ' picked' : ''}`} data-state={state ?? 'HEALTHY'}
        aria-label={`Зуб ${n}: ${label}`} aria-pressed={isPicked}
        {...longPress(() => sweep([n], !isPicked))} onClick={() => tapTooth(n)}>
        {isPicked && <span aria-hidden="true" className="tooth-check">✓</span>}
        <ToothFigure number={n} state={state} surfaces={t?.surfaces} endo={t?.endo} canals={t?.canals} />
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
                  onClick={() => unmark.mutate(t.number)}>убрать</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {unmark.error && <p className="error" role="alert">{unmark.error.message}</p>}
      {/* Формула закрыта — «На весь экран» значком рядом с кнопкой; открыта — в её шапке */}
      {!readOnly && !picking && (
        <div className="chart-head">
          <button type="button" className="btn" onClick={() => setPicking(true)}>{marked.length ? '＋ Ещё зуб' : '＋ Отметить зуб'}</button>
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
          {view === 'arch' ? (
            // Проведение пальцем — когда выбор начат: с пустым выбором палец листает страницу
            <ToothArch dentition={dentition} teeth={chart.data} info={archInfo} picked={picked} active={open} multi={picked.length > 0} onTap={tapTooth}
              onSweep={sweep} />
          ) : (
            <ToothFormula className="visit-formula" render={tooth} dentition={dentition} teeth={chart.data} />
          )}
          {multi && (
            <MultiToothPanel numbers={picked} states={STATES} patientId={patientId}
              onApply={(state, surfaces, endo) => many.mutate({ state, surfaces, endo })} applying={many.isPending} error={many.error}
              onClear={() => { setPicked([]); many.reset() }}
              onToggle={(n) => setPicked(picked.filter((x) => x !== n))}
              // «＋ Услуга на выбранные» — строкой в «Услуги» приёма (права те же, что у «＋ Услуга»; проверяет сервер)
              addService={me && a.status !== 'CANCELLED' ? (done) => <TeethServiceAdd appointment={a} me={me} teeth={[...picked].sort((x, y) => x - y)} onDone={done} /> : undefined} />
          )}
          {open != null && (
            <VisitToothEditor key={open} appointmentId={a.id} number={open} marked={byNumber.get(open)}
              patientId={patientId} phone={contactPhone(a.patient)}
              onChart={chart.data?.find((t) => t.number === open)?.state}
              onChartEndo={chart.data?.find((t) => t.number === open)?.endo}
              onChartCanals={chart.data?.find((t) => t.number === open)?.canals}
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

/** @param onMore «＋ Ещё зуб»: к формуле, выбор остаётся — нажать ещё зубы и поставить всем одно состояние */
function VisitToothEditor({ appointmentId, number, marked, patientId, phone, onChart, onChartEndo, onChartCanals, onSaved, onCancel, onMore }: {
  appointmentId: number
  number: number
  marked?: VisitTooth
  patientId?: number | null
  phone?: string | null
  onChart?: ToothState
  /** Каналы на карте сейчас — с них начинаем: отметка приёма их не стирает */
  onChartEndo?: ToothEndo
  /** Каналы с РДЗ на карте (V332): записаны в этом приёме — с них, иначе с карты; не меняли — не отправляем */
  onChartCanals?: Canal[]
  onSaved: (teeth: VisitTooth[]) => void
  onCancel: () => void
  onMore: () => void
}) {
  const [state, setState] = useState<ToothState | null>(marked?.state ?? null)
  const [note, setNote] = useState(marked?.note ?? '')
  const [surfaces, setSurfaces] = useState<Surface[]>(marked?.surfaces ?? [])
  const [endo, setEndo] = useState<ToothEndo>(marked?.endo ?? onChartEndo ?? 'NONE')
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
        <ToothPreview number={number} state={state ?? undefined} surfaces={surfaces} endo={state ? sentEndo : undefined}
          canals={canalsError ? undefined : fromDrafts(canals)} />
        <div>
          <h3>Зуб {number}{onChart && onChart !== 'HEALTHY' && !marked ? <span className="hint"> · на карте: {TOOTH_STATES[onChart][0].toLowerCase()}</span> : null}</h3>
        </div>
        <button type="button" className="btn small more-teeth" onClick={onMore} title="Нажмите ещё зубы на формуле — поставите им одно состояние">＋ Ещё зуб</button>
      </div>
      <div className="segments wrap" role="group" aria-label="Что сделали">
        {STATES.map((k) => (
          <button key={k} type="button" aria-pressed={state === k} onClick={() => setState(k)}>{TOOTH_STATES[k][1]} {TOOTH_STATES[k][0]}</button>
        ))}
      </div>
      {hasSurfaces(state) && <SurfacePicker number={number} value={surfaces} onChange={setSurfaces} state={state} />}
      {state && hasCanals(state) && <EndoPicker value={endo} onChange={setEndo} />}
      {state && hasCanals(state) && <CanalsEditor number={number} value={canals} onChange={setCanals} expanded={sentEndo !== 'NONE'} />}
      <label className="field"><span>Заметка — необязательно</span>
        <input maxLength={500} value={note} placeholder="Материал" onChange={(e) => setNote(e.target.value)} />
      </label>
      {error && <p className="error" role="alert">{Object.values(error.fieldErrors)[0] ?? error.message}</p>}
      <div className="actions">
        <button type="submit" className="btn primary" disabled={busy || !state || Boolean(canalsError)}>Сохранить</button>
        {/* Отметили по ошибке: на карте вернётся, как было до приёма (если её с тех пор не меняли) */}
        {marked && <button type="button" className="btn" disabled={busy} onClick={() => remove.mutate()}>Убрать</button>}
        <button type="button" className="btn ghost" onClick={onCancel}>Отмена</button>
      </div>
      {patientId != null && <ToothHistoryButton patientId={patientId} number={number} phone={phone} />}
    </form>
  )
}
