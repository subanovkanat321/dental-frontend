import { useQuery } from '@tanstack/react-query'
import { useRef, useState, type ReactNode } from 'react'

import { useAnamnesis } from '../api/anamnesis'
import { api, unwrap, type Schemas } from '../api/client'
import { visitToothText } from '../medical/toothStates'
import { dateOf, somText } from '../lib/time'
import { WorkSaveContext, type WorkRegistry } from '../lib/workSave'
import { hasText } from './noteSections'
import type { NotePart } from './VisitNote'

type Appointment = Schemas['AppointmentView']

export type StepKey = 'anamnesis' | 'exam' | 'teeth' | 'services' | 'summary'

const STEPS: readonly (readonly [StepKey, string])[] = [
  ['anamnesis', 'Анамнез'], ['exam', 'Осмотр'], ['teeth', 'Зубы'], ['services', 'Услуги'], ['summary', 'Итог'],
]

/** Шаги, где видна (своя часть) заметки о приёме */
const NOTE_PART: Partial<Record<StepKey, NotePart>> = { anamnesis: 'anamnesis', exam: 'exam', summary: 'summary' }

/** Что не сохранилось — словом для строки под кнопкой */
const WHAT: Record<string, string> = { note: 'заметка', prescriptions: 'назначения', anamnesis: 'анкета' }

/**
 * «Приём по шагам» (BACKLOG «Удобство как у DentApp», п. 1; решение владельца 2026-12-09) — карточка приёма полоской
 * «Анамнез → Осмотр → Зубы → Услуги → Итог». Не отдельная карточка: те же блоки (заметка, анкета, зубы, услуги, назначения,
 * чек-лист…), только по шагам. Все блоки остаются смонтированными, невыбранные шаги — `hidden`: черновик заметки не
 * теряется при переходе. Заметка — один экземпляр на все шаги (часть по шагу), иначе разделы перезаписали бы друг друга.
 * ✓ у шага — по данным: жалобы записаны, осмотр/диагноз есть, зубы отмечены, услуги добавлены, приём состоялся.
 * «Сохранить работу» внизу — обычные сохранения блоков с черновиком (тот же PUT заметки, назначений, анкеты); зубы и
 * услуги сохраняются сразу при отметке, как всегда. На «Итоге» у идущего приёма — ещё и «Приём состоялся».
 */
export function VisitSteps({ appointment: a, before, note, after, prices, phone, canFinish, finishing, onFinish }: {
  appointment: Appointment
  /** Блоки шага над заметкой (на «Итоге» — «Что сделали» и «Продолжение лечения») */
  before: Partial<Record<StepKey, ReactNode>>
  /** Заметка о приёме: та же, что в обычной карточке, с частью шага */
  note: (part: NotePart) => ReactNode
  /** Блоки шага под заметкой */
  after: Partial<Record<StepKey, ReactNode>>
  prices: boolean
  phone: boolean
  /** Приём идёт: «Сохранить работу» на «Итоге» отметит «Приём состоялся» */
  canFinish: boolean
  finishing: boolean
  onFinish: () => void
}) {
  const [step, setStep] = useState<StepKey>('anamnesis')
  const [registry] = useState<WorkRegistry>(() => new Map())
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const barRef = useRef<HTMLElement>(null)
  const done = useStepsDone(a)

  const go = (next: StepKey) => {
    setStep(next)
    setMessage(null)
    // Новый шаг — с его начала: полоска шагов к верху карточки
    requestAnimationFrame(() => barRef.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' }))
  }
  const finish = step === 'summary' && canFinish
  const save = async () => {
    setSaving(true)
    setMessage(null)
    const entries = [...registry]
    const results = await Promise.allSettled(entries.map(([, flush]) => flush()))
    setSaving(false)
    const failed = entries.filter((_, i) => results[i]!.status === 'rejected').map(([k]) => WHAT[k] ?? k)
    if (failed.length) {
      setMessage({ ok: false, text: `Не сохранилось: ${failed.join(', ')} — причина в блоке` })
      return
    }
    if (finish) onFinish()
    setMessage({ ok: true, text: entries.length ? 'Сохранено' : 'Всё уже сохранено' })
  }
  const hint = finish ? 'Сохранит заметку, анкету и назначения и отметит «Приём состоялся»'
    : 'Заметка, анкета и назначения — одной кнопкой; зубы и услуги сохраняются сразу'
  const part = NOTE_PART[step]
  const index = STEPS.findIndex(([k]) => k === step)
  const next = STEPS[index + 1]

  return (
    <WorkSaveContext.Provider value={registry}>
      <nav ref={barRef} className="visit-steps" aria-label="Шаги приёма">
        <ol>
          {STEPS.map(([key, label], i) => {
            const current = key === step
            const ok = done[key] && !current
            return (
              <li key={key}>
                {i > 0 && <span className="visit-step-arrow" aria-hidden="true">→</span>}
                <button type="button" className={`visit-step${current ? ' current' : ''}${ok ? ' done' : ''}`}
                  aria-current={current ? 'step' : undefined} aria-label={`${i + 1}. ${label}${done[key] ? ' — готово' : ''}`}
                  onClick={() => go(key)}>
                  <span className="visit-step-num" aria-hidden="true">{ok ? '✓' : i + 1}</span>
                  <span className="visit-step-label" aria-hidden="true">{label}</span>
                </button>
              </li>
            )
          })}
        </ol>
      </nav>
      <section className="visit-step-body" aria-label={`Шаг ${index + 1}: ${STEPS[index]![1]}`}>
        {step === 'summary' && <StepsSummary appointment={a} prices={prices} />}
        {STEPS.map(([key]) => before[key] != null && <div key={key} className="visit-step-part" hidden={key !== step}>{before[key]}</div>)}
        <div className="visit-step-part" hidden={part == null}>{note(part ?? 'exam')}</div>
        {STEPS.map(([key]) => after[key] != null && <div key={key} className="visit-step-part" hidden={key !== step}>{after[key]}</div>)}
      </section>
      <div className={phone ? 'appt-bar visit-save' : 'visit-save'} role="group" aria-label="Сохранить работу">
        <div className="visit-save-row">
          <button type="button" className="btn primary visit-save-main" disabled={saving || finishing} onClick={() => void save()}>
            {saving ? 'Сохраняем…' : 'Сохранить работу'}</button>
          {/* Дальше — без прокрутки к полоске шагов наверху (на телефоне она уезжает за экран); черновики шагов не теряются */}
          {next && <button type="button" className="btn visit-save-next" onClick={() => go(next[0])}>{next[1]} ›</button>}
        </div>
        {message
          ? <p className={message.ok ? 'tone-ok small visit-save-hint' : 'error small visit-save-hint'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>
          : <p className="hint small visit-save-hint">{hint}</p>}
      </div>
    </WorkSaveContext.Provider>
  )
}

/** Заметка, зубы этого приёма и анкета — те же запросы и кэш, что у самих блоков (второго запроса не будет). */
function useStepsDone(a: Appointment): Record<StepKey, boolean> {
  const note = useNote(a)
  const teeth = useVisitTeeth(a)
  const anamnesis = useAnamnesis(a.patient.id, a.patient.id != null)
  const s = note.data?.sections
  const plain = !s && (note.data?.note ?? '').trim() !== ''
  const visitDay = a.startAt ? dateOf(a.startAt) : null
  return {
    anamnesis: (s?.complaints ?? '').trim() !== '' || Boolean(anamnesis.data?.updatedAt && visitDay && dateOf(anamnesis.data.updatedAt) === visitDay),
    exam: plain || Boolean(s && (hasText({ objective: s.objective, diagnosis: s.diagnosis, treatment: s.treatment, diagnosisCodes: s.diagnosisCodes }))),
    teeth: (teeth.data?.length ?? 0) > 0,
    services: (a.services?.length ?? 0) > 0,
    summary: a.status === 'DONE',
  }
}

function useNote(a: Appointment) {
  return useQuery({
    queryKey: ['note', a.id],
    queryFn: () => unwrap(api.GET('/api/appointments/{id}/note', { params: { path: { id: a.id } } })),
    retry: false,
  })
}

function useVisitTeeth(a: Appointment) {
  return useQuery({
    queryKey: ['visit-teeth', a.id],
    queryFn: () => unwrap(api.GET('/api/appointments/{id}/teeth', { params: { path: { id: a.id } } })),
    retry: false,
  })
}

/** «Что сделали» на «Итоге»: жалобы, зубы, услуги и сумма — коротко, по сохранённому. */
function StepsSummary({ appointment: a, prices }: { appointment: Appointment; prices: boolean }) {
  const note = useNote(a)
  const teeth = useVisitTeeth(a)
  const complaints = (note.data?.sections?.complaints ?? '').trim()
  const lines = a.services ?? []
  const total = a.servicesTotalSom ?? lines.reduce((sum, l) => sum + (l.netSom ?? l.amountSom ?? 0), 0)
  const rows: [string, ReactNode][] = []
  if (complaints) rows.push(['Жалобы', complaints])
  if (teeth.data?.length) rows.push(['Зубы', teeth.data.map((t) => visitToothText(t, false)).join('; ')])
  if (lines.length) rows.push(['Услуги', <b key="s">{lines.length}{prices && total > 0 ? ` · ${somText(total)}` : ''}</b>])
  return (
    <section className="visit-summary" aria-label="Что сделали">
      <h3>Что сделали</h3>
      {rows.length ? (
        <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      ) : <p className="hint small">Пока ничего не отмечено — шаги выше.</p>}
    </section>
  )
}
