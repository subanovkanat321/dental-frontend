import { useQuery } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { api, fetchBlob, unwrap, type Schemas } from '../api/client'
import { Capsule } from '../layout/Capsule'
import { useBack } from '../lib/back'
import { progressShare, progressText, usePlanStatus } from '../lib/planStatus'
import { addDays, dateOf, shortDate, somText, timeOf, todayIn } from '../lib/time'
import { isComposite } from '../medical/composite'
import { dentitionOf } from '../medical/dentition'
import { isPdfView } from '../medical/pdf'
import type { MedicalPlace } from '../medical/place'
import { PlanStatusChip } from '../medical/PlanProgress'
import { Thumb } from '../medical/Thumb'
import { ToothFormula } from '../medical/ToothFormula'
import { ToothFigure } from '../medical/ToothGlyph'
import { stateText, TOOTH_STATES, type ToothState } from '../medical/toothStates'
import { serviceLabel } from '../schedule/lineLabel'
import { statusOf } from '../schedule/status'
import { PhotoLightbox } from '../site/PhotoLightbox'
import './overview.css'

type Appointment = Schemas['AppointmentView']
type Patient = Schemas['PatientView']
type Tooth = Schemas['ToothView']
type FileView = Schemas['PatientFilesView']

/*
 * Обзор карточки пациента на компьютере (2026-12-28, владелец — по экрану Dentra: «структура, расположение»): главное видно
 * сразу, без вкладок. Слева — ближайшая запись, снимки и зубы, справа — план с суммой, под ним прежние вкладки.
 * Телефон этих блоков не показывает: там та же карточка одной колонкой. Ничего нового здесь не заводят — всё берётся
 * из медкарты, плана и расписания, нажатие ведёт туда же.
 */

/** Подпись и значение в шапке: «Лечащий врач — Терапевтова Айжан»; note — мелко под значением. */
export function Fact({ label, note, children }: { label: string; note?: ReactNode; children: ReactNode }) {
  return (
    <div className="pc-fact">
      <dt>{label}</dt>
      <dd>{children}{note ? <span className="pc-note">{note}</span> : null}</dd>
    </div>
  )
}

const MONTH = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', month: 'short' })
const WEEKDAY = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', weekday: 'long' })

/** «Сегодня», «Завтра», «Среда» — рядом с плиткой, где число и месяц. */
function dayName(date: string): string {
  const today = todayIn()
  if (date === today) return 'Сегодня'
  if (date === addDays(today, 1)) return 'Завтра'
  const name = WEEKDAY.format(new Date(`${date}T00:00:00Z`))
  return name.charAt(0).toUpperCase() + name.slice(1)
}

/**
 * Ближайшие записи: плитка с числом, что делаем, когда и к кому; нажать — карточка приёма.
 *
 * @param visits предстоящие, ближайшая первой
 * @param doctorName имя врача — когда врачей в клинике больше одного
 */
export function NextVisits({ visits, doctorName, onOpen }: {
  visits: readonly Appointment[]
  doctorName?: (id?: number) => string | undefined
  onOpen?: (appointmentId: number) => void
}) {
  return (
    <section className="pc-next" aria-label="Предстоящие записи">
      <h3>{visits.length > 1 ? <>Предстоящие <span className="hint">{visits.length}</span></> : 'Следующий визит'}</h3>
      {visits.length === 0 && <p className="hint">Не записан</p>}
      {visits.length > 0 && <ul>{visits.map((a) => <li key={a.id}><NextVisit a={a} doctor={doctorName?.(a.doctorId)} onOpen={onOpen} /></li>)}</ul>}
    </section>
  )
}

function NextVisit({ a, doctor, onOpen }: { a: Appointment; doctor?: string; onOpen?: (id: number) => void }) {
  const s = statusOf(a)
  const day = dateOf(a.startAt)
  const body = (
    <>
      <span className="pc-date" aria-hidden="true"><b className="num">{Number(day.slice(8))}</b>{MONTH.format(new Date(`${day}T00:00:00Z`)).replace('.', '')}</span>
      <span className="pc-visit">
        <span className="sr-only">{shortDate(a.startAt)}. </span>
        <strong>{serviceLabel(a) ?? 'Приём'}</strong>
        <span className="hint">{dayName(day)}, <span className="num nowrap">{timeOf(a.startAt)}{a.endAt ? `–${timeOf(a.endAt)}` : ''}</span>{doctor ? ` · ${doctor}` : ''}</span>
        <span className={`chip small s-${s.kind}`}><span className="ico" aria-hidden="true">{s.icon}</span>{s.label}</span>
      </span>
      {onOpen && <span className="pc-go" aria-hidden="true">›</span>}
    </>
  )
  return onOpen ? <button type="button" className="pc-visit-row" onClick={() => onOpen(a.id)}>{body}</button> : <div className="pc-visit-row">{body}</div>
}

/** Порядок в подписи под зубами: сначала то, что лечить. */
const MARKS: readonly ToothState[] = ['CARIES', 'TREATING', 'FILLING', 'CROWN', 'IMPLANT', 'MISSING']
/** Сколько номеров писать у одного состояния: у адентии их бывает двадцать. */
const MAX_NUMBERS = 8

/** «16, 26, 36», «18, 28, 38 и ещё 6». */
function numbersText(numbers: number[]): string {
  const more = numbers.length - MAX_NUMBERS
  return `${numbers.sort((x, y) => x - y).slice(0, MAX_NUMBERS).join(', ')}${more > 0 ? ` и ещё ${more}` : ''}`
}

/** «Кариес 16, 26, 36» — то же, что цветом на рисунке, но словами. */
function marksText(teeth: readonly Tooth[]): { state: ToothState; text: string }[] {
  return MARKS.flatMap((state) => {
    const numbers = teeth.filter((t) => t.state === state).map((t) => t.number)
    return numbers.length ? [{ state, text: numbersText(numbers) }] : []
  })
}

/**
 * Снимки и зубы: последние снимки (нажать — крупно) и вся челюсть в два ряда. Зуб — кнопка: медкарта откроется сразу на
 * нём. С клавиатуры обходятся только отмеченные зубы, остальные — «Открыть карту».
 */
export function TeethOverview({ patient, onOpen }: { patient: Patient; onOpen: (place?: MedicalPlace) => void }) {
  const id = patient.id
  const teeth = useQuery({
    queryKey: ['teeth', id],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/teeth', { params: { path: { patientId: id } } })),
    retry: false,
  })
  const plan = usePlanSteps(id)
  if (!teeth.data) return null
  const byNumber = new Map(teeth.data.map((t) => [t.number, t]))
  const planned = new Set((plan.data ?? []).filter((s) => !s.doneAt && s.tooth != null).map((s) => s.tooth!))
  const marks = marksText(teeth.data)
  return (
    <section className="pc-teeth" aria-label="Зубы и снимки">
      <Shots patientId={id} onAll={() => onOpen({ tab: 'files' })} />
      <div className="pc-title">
        <h3>Зубы</h3>
        <button type="button" className="link" onClick={() => onOpen()}>Открыть карту ›</button>
      </div>
      <ToothFormula className="pc-formula" dentition={dentitionOf(patient)} teeth={teeth.data} render={(n) => {
        const t = byNumber.get(n)
        const state = t?.state ?? 'HEALTHY'
        const inPlan = planned.has(n)
        const text = `Зуб ${n}: ${stateText(n, state, t?.surfaces, t?.endo)}${inPlan ? ', по плану' : ''}`
        return (
          <button key={n} type="button" className="pc-tooth" data-state={state} data-plan={inPlan || undefined} tabIndex={state === 'HEALTHY' && !inPlan ? -1 : undefined}
            aria-label={text} title={text} onClick={() => onOpen({ tab: 'teeth', tooth: n })}>
            <ToothFigure number={n} state={state} surfaces={t?.surfaces} endo={t?.endo} canals={t?.canals} />
          </button>
        )
      }} />
      {marks.length > 0 || planned.size > 0 ? (
        <p className="pc-marks">
          {marks.map((m) => <span key={m.state}><b>{TOOTH_STATES[m.state][0]}</b> <span className="num">{m.text}</span></span>)}
          {planned.size > 0 && <span className="pc-planned"><b>По плану</b> <span className="num">{numbersText([...planned])}</span></span>}
        </p>
      ) : <p className="hint small">На карте пока ничего не отмечено</p>}
    </section>
  )
}

/** Сколько снимков показать: остальные — «Все». */
const SHOTS = 3
const KIND: Record<NonNullable<FileView['kind']>, string> = { XRAY: 'Рентген', PHOTO: 'Фото', OTHER: 'Документ' }

function Shots({ patientId, onAll }: { patientId: number; onAll: () => void }) {
  const files = useQuery({
    queryKey: ['files', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/files', { params: { path: { patientId } } })),
    retry: false,
  })
  const [open, setOpen] = useState<number | null>(null)
  const pictures = (files.data ?? []).filter((f) => !isComposite(f) && !isPdfView(f))
  if (!pictures.length) return null
  const title = (f: FileView) => f.caption ?? KIND[f.kind ?? 'OTHER']
  const day = (f: FileView) => (f.takenOn ? shortDate(`${f.takenOn}T12:00:00Z`) : null)
  const name = (f: FileView) => [title(f), day(f)].filter(Boolean).join(' · ')
  return (
    <>
      <div className="pc-title">
        <h3>Снимки <span className="hint">{pictures.length}</span></h3>
        <button type="button" className="link" onClick={onAll}>Все снимки ›</button>
      </div>
      <ul className="pc-shots" data-count={Math.min(pictures.length, SHOTS)}>
        {pictures.slice(0, SHOTS).map((f, i) => (
          <li key={f.id}>
            <button type="button" data-kind={f.kind} aria-label={`Крупно: ${name(f)}`} onClick={() => setOpen(i)}>
              <Thumb path={`/api/patients/${patientId}/files/${f.id}?thumb=true`} alt="" />
              <span className="pc-shot-name"><b>{title(f)}</b>{day(f)}</span>
            </button>
          </li>
        ))}
      </ul>
      {open != null && <ShotView patientId={patientId} shots={pictures} start={open} name={name} onClose={() => setOpen(null)} />}
    </>
  )
}

/** Пока снимок грузится: прозрачная точка вместо пустого src (пустой браузер запросил бы как адрес страницы). */
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='

/** Снимок на весь экран, с листанием. Поверх карточки: в body, потому что окно карточки сдвинуто transform и «держит» fixed у себя. */
function ShotView({ patientId, shots, start, name, onClose }: {
  patientId: number; shots: readonly FileView[]; start: number; name: (f: FileView) => string; onClose: () => void
}) {
  const [index, setIndex] = useState(start)
  const [picture, setPicture] = useState<{ id: number; url: string } | null>(null)
  const id = shots[index]!.id
  useBack(onClose)
  useEffect(() => {
    let url: string | undefined
    let alive = true
    void fetchBlob(`/api/patients/${patientId}/files/${id}`).then((blob) => {
      if (!alive) return
      url = URL.createObjectURL(blob)
      setPicture({ id, url })
    }).catch(() => {})
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [patientId, id])
  const photos = shots.map((f) => ({ id: f.id, url: picture?.id === f.id ? picture.url : BLANK, caption: name(f) }))
  return createPortal(
    // Esc закрывает только снимок: карточка пациента слушает Esc у window и закрылась бы вместе с ним
    <div className="pc-lightbox" onKeyDownCapture={(e) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      onClose()
    }}>
      <PhotoLightbox photos={photos} index={index} onIndex={setIndex} onClose={onClose} lang="ru" />
    </div>, document.body)
}

/** Этапы плана — тот же запрос и ключ, что у медкарты: сохранили там — обновилось и здесь. */
function usePlanSteps(patientId: number) {
  return useQuery({
    queryKey: ['plan', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/plan', { params: { path: { patientId } } })),
    retry: false,
  })
}

/** Сколько ближайших этапов назвать. */
const NEXT_STEPS = 3

/**
 * План лечения: сумма крупно, сколько сделано, и что дальше. Нет плана — нет и блока. Ассистенту сервер суммы не отдаёт —
 * тогда крупно число этапов.
 */
export function PlanOverview({ patientId, onOpen }: { patientId: number; onOpen: () => void }) {
  const progress = usePlanStatus(patientId).data
  const steps = usePlanSteps(patientId)
  if (!progress?.status) return null
  const left = (steps.data ?? []).filter((s) => !s.doneAt)
  const share = progressShare(progress)
  const money = (progress.totalSom ?? 0) > 0
  return (
    <section className="pc-plan" aria-label="План лечения">
      <button type="button" className="pc-plan-top" onClick={onOpen} aria-label={`План лечения: ${progressText(progress)} — открыть`}>
        <span className="pc-plan-title">План лечения <PlanStatusChip progress={progress} /></span>
        <strong className="pc-plan-sum num">{money ? somText(progress.totalSom!) : progressText(progress)}</strong>
        <span className="pc-go" aria-hidden="true">›</span>
        {money && (
          <Capsule percent={share * 100} tone={share >= 1 ? 'done' : 'accent'} label="План лечения выполнен">
            Выполнено {progress.done} из {progress.total}{progress.doneSom ? ` · на ${somText(progress.doneSom)}` : ''}
          </Capsule>
        )}
      </button>
      {left.length > 0 && progress.status !== 'REFUSED' && (
        <ul className="pc-steps" aria-label="Дальше по плану">
          {left.slice(0, NEXT_STEPS).map((s) => {
            const som = s.netSom ?? s.priceSom
            return (
              <li key={s.id}>
                <span className="pc-step-tooth num" data-none={s.tooth == null || undefined} aria-hidden={s.tooth == null || undefined}>{s.tooth ?? '•'}</span>
                <span>{s.title}{s.overdue && s.dueOn ? <span className="pc-late"> · срок был {shortDate(`${s.dueOn}T12:00:00Z`)}</span> : null}</span>
                {som != null && <span className="num hint">{somText(som)}</span>}
              </li>
            )
          })}
          {left.length > NEXT_STEPS && <li className="hint pc-steps-more">и ещё {left.length - NEXT_STEPS}</li>}
        </ul>
      )}
    </section>
  )
}
