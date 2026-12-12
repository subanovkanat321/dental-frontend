import { useQuery } from '@tanstack/react-query'
import { useRef, useState, type ReactNode } from 'react'

import { useAnamnesis } from '../api/anamnesis'
import { api, unwrap, type Schemas } from '../api/client'
import { visitToothText } from '../medical/toothStates'
import { dateOf, somText } from '../lib/time'
import { WorkSaveContext, type WorkRegistry } from '../lib/workSave'
import { hasText } from './noteSections'
import { lastStep, type StepKey } from './visitStepMemory'
import type { NotePart } from './VisitNote'

type Appointment = Schemas['AppointmentView']

export type { StepKey }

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
 *
 * Доработка 2026-12-12 (владелец: «чуть непонятно как работает по шагам, сделай удобнее»): у каждого шага подпись (и на
 * телефоне), текущий — залит, готовые — ✓; внизу ОДНА главная кнопка «Дальше: Осмотр ›» — она сама сохраняет черновики
 * (заметка, анкета, назначения — те же PUT) и ведёт к следующему шагу; переход по полоске тоже сначала сохраняет. Не
 * сохранилось — остаёмся на шаге и пишем, что именно. На «Итоге» у идущего приёма — «Приём состоялся» (сохранит и отметит),
 * после — «Сохранить». Длинной подсказки под кнопкой больше нет: подпись кнопки и есть подсказка.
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
  /** Приём идёт: кнопка «Итога» — «Приём состоялся» */
  canFinish: boolean
  finishing: boolean
  onFinish: () => void
}) {
  // Шаг помним на время работы вкладки: после «Приём состоялся» блок «Приём» уходит под оплату (монтируется заново) —
  // врач остаётся на «Итоге», а не попадает снова на «Анамнез». В памяти, не в localStorage: только номер записи и шаг
  const [step, setStepState] = useState<StepKey>(() => lastStep.get(a.id) ?? 'anamnesis')
  const setStep = (to: StepKey) => {
    lastStep.set(a.id, to)
    setStepState(to)
  }
  const [registry] = useState<WorkRegistry>(() => new Map())
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const barRef = useRef<HTMLElement>(null)
  const done = useStepsDone(a)

  /** Черновики шагов — тем же запросом, что их кнопки «Сохранить»; true — всё сохранилось (или нечего было) */
  const flush = async (): Promise<boolean> => {
    const entries = [...registry]
    if (!entries.length) return true
    setSaving(true)
    const results = await Promise.allSettled(entries.map(([, f]) => f()))
    setSaving(false)
    const failed = entries.filter((_, i) => results[i]!.status === 'rejected').map(([k]) => WHAT[k] ?? k)
    if (failed.length) setMessage({ ok: false, text: `Не сохранилось: ${failed.join(', ')} — причина в блоке` })
    return failed.length === 0
  }
  const go = async (to: StepKey) => {
    if (to === step || saving) return
    setMessage(null)
    // Не сохранилось — остаёмся: ошибка видна в блоке этого шага
    if (!(await flush())) return
    setStep(to)
    // Новый шаг — с его начала: полоска шагов к верху карточки
    requestAnimationFrame(() => barRef.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' }))
  }
  const finish = async () => {
    setMessage(null)
    const had = registry.size > 0
    if (!(await flush())) return
    if (canFinish) onFinish()
    else setMessage({ ok: true, text: had ? 'Сохранено' : 'Всё уже сохранено' })
  }
  const part = NOTE_PART[step]
  const index = STEPS.findIndex(([k]) => k === step)
  const next = STEPS[index + 1]
  const busy = saving || finishing

  return (
    <WorkSaveContext.Provider value={registry}>
      <nav ref={barRef} className="visit-steps" aria-label="Шаги приёма">
        <ol>
          {STEPS.map(([key, label], i) => {
            const current = key === step
            const ok = done[key] && !current
            return (
              <li key={key}>
                <button type="button" className={`visit-step${current ? ' current' : ''}${ok ? ' done' : ''}`}
                  aria-current={current ? 'step' : undefined} aria-label={`${i + 1}. ${label}${done[key] ? ' — готово' : ''}`}
                  onClick={() => void go(key)}>
                  <span className="visit-step-num" aria-hidden="true">{ok ? '✓' : i + 1}</span>
                  <span className="visit-step-label" aria-hidden="true">{label}</span>
                </button>
              </li>
            )
          })}
        </ol>
      </nav>
      <section className="visit-step-body" aria-label={`Шаг ${index + 1} из ${STEPS.length}: ${STEPS[index]![1]}`}>
        {step === 'summary' && <StepsSummary appointment={a} prices={prices} canFinish={canFinish} />}
        {STEPS.map(([key]) => before[key] != null && <div key={key} className="visit-step-part" hidden={key !== step}>{before[key]}</div>)}
        <div className="visit-step-part" hidden={part == null}>{note(part ?? 'exam')}</div>
        {STEPS.map(([key]) => after[key] != null && <div key={key} className="visit-step-part" hidden={key !== step}>{after[key]}</div>)}
      </section>
      <div className={phone ? 'appt-bar visit-save' : 'visit-save'} role="group" aria-label="Следующий шаг">
        <div className="visit-save-row">
          {/* Назад — без прокрутки к полоске шагов наверху (на телефоне она уезжает за экран) */}
          {index > 0 && (
            <button type="button" className="btn visit-save-back" aria-label={`Назад: ${STEPS[index - 1]![1]}`} disabled={busy}
              onClick={() => void go(STEPS[index - 1]![0])}>‹</button>
          )}
          {next ? (
            <button type="button" className="btn primary visit-save-main" disabled={busy} onClick={() => void go(next[0])}>
              {saving ? 'Сохраняем…' : `Дальше: ${next[1]} ›`}</button>
          ) : (
            <button type="button" className="btn primary visit-save-main" disabled={busy} onClick={() => void finish()}>
              {saving || finishing ? 'Сохраняем…' : canFinish ? 'Приём состоялся' : 'Сохранить'}</button>
          )}
        </div>
        {message && (
          <p className={message.ok ? 'tone-ok small visit-save-hint' : 'error small visit-save-hint'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>
        )}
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
function StepsSummary({ appointment: a, prices, canFinish }: { appointment: Appointment; prices: boolean; canFinish: boolean }) {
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
      {/* Итог ясно говорит, где приём: состоялся — зелёной строкой; идёт — подсказка к кнопке внизу */}
      {a.status === 'DONE' ? <p className="tone-ok visit-summary-status" role="status">✓ Приём состоялся</p>
        : canFinish ? <p className="hint small">Проверьте и нажмите внизу «Приём состоялся»</p> : null}
      {rows.length ? (
        <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      ) : <p className="hint small">Пока ничего не отмечено — шаги выше.</p>}
    </section>
  )
}
