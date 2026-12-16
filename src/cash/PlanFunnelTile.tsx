import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { Loading } from '../layout/Loading'
import { PLAN_STATUS, progressText, type PlanStatus } from '../lib/planStatus'
import { shortDate, somText } from '../lib/time'
import { ContactMenu } from '../schedule/ContactMenu'
import { TaskDialog } from '../tasks/TaskDialog'
import { CalmRow } from '../patients/CalmList'
import { patientsWord } from '../patients/dropped'
import { planContacts } from '../patients/droppedContacts'
import './planFunnel.css'

type Me = Schemas['BookingViewsMe']
type FunnelRow = Schemas['PlanStatesFunnelRow']
type Stage = Schemas['PlanStatesStage']
type Row = Schemas['PlanStatesDropped']

/** Этапы воронки: ключ в ответе, статус плана «сейчас на этапе» и подпись. Отказ — отдельно, не ступень. */
const STAGES: { key: 'proposed' | 'agreed' | 'inProgress' | 'completed' | 'refused'; status: PlanStatus; label: string; now: string }[] = [
  { key: 'proposed', status: 'PROPOSED', label: 'Предложено', now: 'думают' },
  { key: 'agreed', status: 'AGREED', label: 'Согласовано', now: 'не начали' },
  { key: 'inProgress', status: 'IN_PROGRESS', label: 'В работе', now: 'лечатся' },
  { key: 'completed', status: 'COMPLETED', label: 'Завершено', now: 'завершили' },
  { key: 'refused', status: 'REFUSED', label: 'Отказ', now: 'отказались' },
]

const plansWord = (n: number) => {
  const d = n % 10
  const dd = n % 100
  return d === 1 && dd !== 11 ? 'план' : d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? 'плана' : 'планов'
}

/** Доля от предложенных, %: «из предложенных согласились 40 %». */
const pct = (part: number, all: number) => (all ? Math.round((part / all) * 100) : 0)

/**
 * «Воронка планов лечения» в «Аналитике» (разбор конкурентов, волна 2) рядом с «Бросили лечение» и «Дорогими планами»:
 * планы, начатые в период (консультация с планом), — предложено → согласовано → в работе → завершено и отказ, числа и
 * суммы по клинике и по врачам. Этапы накопительные (согласованный, который уже лечится, — и в «Согласовано»); «сейчас»
 * — кто стоит на этапе: нажали — список на обзвон с «Связаться» и «＋ Задача», как в «Бросили лечение». Права — сервер
 * (врач — свои, руководитель и регистратура — все, ассистенту — нет). Планов в период нет или нет прав — плитки нет.
 */
export function PlanFunnelTile({ me, from, to, label, doctorId, onOpenPatient }: {
  me: Me
  from: string
  to: string
  label: string
  doctorId: number | null
  onOpenPatient?: (patientId: number) => void
}) {
  // Врач в таблице «по врачам» — смотрим его воронку и его список; null — вся клиника (или выбранный сверху врач)
  const [picked, setPicked] = useState<number | null>(null)
  const [stage, setStage] = useState<PlanStatus | null>(null)
  const scope = doctorId ?? undefined
  const data = useQuery({
    queryKey: ['plans', 'funnel', from, to, doctorId],
    queryFn: () => unwrap(api.GET('/api/plans/funnel', { params: { query: { from, to, doctorId: scope } } })),
    retry: false,
  })
  const r = data.data
  if (!r || r.clinic.proposed.count === 0) return null
  const doctors = r.doctors ?? []
  const row: FunnelRow = (picked != null && doctors.find((d) => d.doctorId === picked)) || r.clinic
  const listDoctor = picked ?? doctorId
  const pickedName = picked != null ? row.doctor : null
  return (
    <section className="card-block chart plan-funnel" aria-label="Воронка планов лечения">
      <h2>Воронка планов лечения {label}</h2>
      <p className="chart-headline"><b className="num">{row.proposed.count}</b> {plansWord(row.proposed.count)} на <span className="num">{somText(row.proposed.som)}</span>
        {pickedName && <span className="hint"> · {pickedName}</span>}
        {row.proposed.count > 0 && <span className="hint"> · согласились {pct(row.agreed.count, row.proposed.count)}%, завершили {pct(row.completed.count, row.proposed.count)}%</span>}</p>
      <ul className="pf-stages" aria-label="Этапы воронки">
        {STAGES.map((s) => {
          const st: Stage = row[s.key]
          const width = Math.max(st.count ? 4 : 0, pct(st.count, row.proposed.count))
          return (
            <li key={s.key}>
              <button type="button" className={`pf-stage${s.key === 'refused' ? ' pf-refused' : ''}`} aria-pressed={stage === s.status}
                disabled={st.now === 0} onClick={() => setStage(stage === s.status ? null : s.status)}
                aria-label={`${s.label}: ${st.count}, ${somText(st.som)}; сейчас ${s.now} — ${st.now}`}>
                <span className="pf-name">{s.label}</span>
                <span className="pf-track" aria-hidden="true"><span className="pf-fill" style={{ width: `${width}%` }} /></span>
                <span className="pf-value"><b className="num">{st.count}</b> · <span className="num">{somText(st.som)}</span></span>
                <span className="pf-now">{st.now > 0 ? `${s.now}: ${st.now} ›` : `${s.now}: 0`}</span>
              </button>
            </li>
          )
        })}
      </ul>
      {doctors.length > 1 && (
        <div className="table-scroll">
          <table className="table pf-doctors" aria-label="Воронка по врачам">
            <thead><tr><th>Врач</th><th className="num">Предложено</th><th className="num">Согласовано</th><th className="num">Завершено</th><th className="num">Отказ</th></tr></thead>
            <tbody>
              {doctors.map((d) => {
                const on = picked != null && d.doctorId === picked
                return (
                  <tr key={d.doctorId ?? 0} className={on ? 'picked' : undefined}>
                    <td><button type="button" className="row-link" aria-pressed={on}
                      onClick={() => { setPicked(on ? null : (d.doctorId ?? null)); setStage(null) }}>{d.doctor ?? 'Врач не указан'}</button></td>
                    <td className="num">{d.proposed.count} · {somText(d.proposed.som)}</td>
                    <td className="num">{d.agreed.count} <span className="hint">({pct(d.agreed.count, d.proposed.count)}%)</span></td>
                    <td className="num">{d.completed.count} <span className="hint">({pct(d.completed.count, d.proposed.count)}%)</span></td>
                    <td className="num">{d.refused.count}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {stage && <StagePatients me={me} from={from} to={to} stage={stage} doctorId={d(listDoctor)} onOpenPatient={onOpenPatient} />}
      <p className="hint small">Планы, первый этап которых записан в эти дни. «Согласовано» — и те, кто уже лечится или закончил.
        Нажмите этап — кто сейчас на нём: позвонить, написать в WhatsApp, поставить задачу.</p>
    </section>
  )
}

const d = (id: number | null | undefined) => (id == null ? undefined : id)

/** Кто сейчас на этапе: строки как в «Бросили лечение» — «Связаться» и «＋ Задача». */
function StagePatients({ me, from, to, stage, doctorId, onOpenPatient }: {
  me: Me
  from: string
  to: string
  stage: PlanStatus
  doctorId?: number
  onOpenPatient?: (patientId: number) => void
}) {
  const [task, setTask] = useState<Row | null>(null)
  const list = useQuery({
    queryKey: ['plans', 'funnel', 'patients', from, to, stage, doctorId ?? null],
    queryFn: () => unwrap(api.GET('/api/plans/funnel/patients', { params: { query: { from, to, stage, doctorId } } })),
  })
  const clinic = me.clinic?.brandName || me.clinic?.name
  const many = (me.doctors ?? []).filter((x) => x.active !== false).length > 1
  if (list.isPending) return <Loading />
  if (list.error) return <p className="error">{list.error.message}</p>
  const rows = list.data
  const status = PLAN_STATUS[stage]
  return (
    <>
      <p className="pf-list-head">{status.label}: {rows.length} {patientsWord(rows.length)}</p>
      <ul className="calm-list pf-list" aria-label={`Пациенты: ${status.label.toLowerCase()}`}>
        {rows.map((r) => (
          <CalmRow key={r.patientId} open={onOpenPatient ? () => onOpenPatient(r.patientId) : null} name={r.fullName}
            flags={<span className={`chip calm-flag s-${status.tone}`}>{status.label}</span>}
            sub={[progressText({ done: r.done, total: r.total }), ...(r.left ?? []).slice(0, 2), many ? r.doctor : null].filter(Boolean).join(' · ')}
            meta={(
              <>
                {r.leftSom > 0 && <span className="num calm-meta-strong">{somText(r.leftSom)}</span>}
                <span>{r.lastVisit ? `визит ${shortDate(r.lastVisit)}` : 'визитов не было'}</span>
              </>
            )}
            action={(
              <span className="pf-actions">
                <ContactMenu items={planContacts(r, clinic)} />
                <button type="button" className="btn ghost small" onClick={() => setTask(r)}>＋ Задача</button>
              </span>
            )} />
        ))}
      </ul>
      {task && (
        <TaskDialog patient={{ id: task.patientId, fullName: task.fullName ?? 'Пациент' }}
          draft={{ kind: 'TASK', title: stage === 'PROPOSED' ? 'Позвонить: обсудить план лечения' : 'Позвонить: продолжить лечение по плану' }}
          onClose={() => setTask(null)} />
      )}
    </>
  )
}
