import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { crowdedTemplate } from '../atlas/geometry/orthoModel'
import { todayIn } from '../lib/time'

type Plan = Schemas['OrthoPlansPlan']
type Pose = Schemas['OrthoPlansPose']
type PlanView = Schemas['OrthoPlansView']

const ZERO: Pose = { dn: 0, dt: 0, dy: 0, rot: 0 }
const FDI = [17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37]
const AXES: { key: keyof Pose; label: string; max: number; step: number }[] = [
  { key: 'dn', label: 'Вперёд-назад', max: 0.6, step: 0.02 },
  { key: 'dt', label: 'Вбок', max: 0.6, step: 0.02 },
  { key: 'dy', label: 'Выше-ниже', max: 0.6, step: 0.02 },
  { key: 'rot', label: 'Поворот, °', max: 60, step: 1 },
]

/** Ход лечения брекетами: исходное положение зубов (как у пациента) и отметки осмотров — их видит пациент в 3D. */
export function OrthoPlanSection({ patientId, readOnly }: { patientId: number; readOnly: boolean }) {
  const client = useQueryClient()
  const key = ['ortho-plan', patientId]
  const q = useQuery<PlanView>({
    queryKey: key,
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/ortho/plan', { params: { path: { patientId } } })),
    retry: false,
  })
  const set = (v: PlanView) => client.setQueryData(key, v)
  const save = useMutation<PlanView, ApiError, Schemas['OrthoPlansPlanRequest']>({
    mutationFn: (body) => unwrap(api.PUT('/api/patients/{patientId}/ortho/plan', { params: { path: { patientId } }, body })),
    onSuccess: set,
  })
  const [today] = useState(() => todayIn())
  const [day, setDay] = useState(today)
  const [percent, setPercent] = useState(30)
  const [tooth, setTooth] = useState(FDI[0]!)
  const [tray, setTray] = useState(1)
  const mark = useMutation<PlanView, ApiError, number>({
    mutationFn: (pc: number) => unwrap(api.POST('/api/patients/{patientId}/ortho/stages', { params: { path: { patientId } }, body: { day, percent: pc } })),
    onSuccess: set,
  })
  const drop = useMutation<PlanView, ApiError, number>({
    mutationFn: (id) => unwrap(api.DELETE('/api/patients/{patientId}/ortho/stages/{id}', { params: { path: { patientId, id } } })),
    onSuccess: set,
  })
  if (!q.data) return null
  const plan: Plan | undefined = q.data.plan
  const error = save.error ?? mark.error ?? drop.error
  const patch = (p: Plan, poses: Record<string, Pose>, months = p.plannedMonths, template = p.alignerTrays ? 'ALIGNERS' : 'CUSTOM', trays = p.alignerTrays) =>
    save.mutate({ startedOn: p.startedOn, plannedMonths: months, template, poses, alignerTrays: template === 'ALIGNERS' ? trays : undefined })

  if (!plan) {
    if (readOnly) return null
    return (
      <div className="ortho-plan">
        <h4>Ход лечения</h4>
        <p className="hint">Задайте исходное положение зубов — пациент увидит в приложении, как они выравниваются.</p>
        <button type="button" className="btn" disabled={save.isPending}
          onClick={() => save.mutate({ startedOn: today, plannedMonths: 18, template: 'CROWDED',
            poses: Object.fromEntries(Object.entries(crowdedTemplate()).map(([k, v]) => [k, { ...v }])) })}>
          Задать исходное положение (брекеты)
        </button>{' '}
        <button type="button" className="btn" disabled={save.isPending}
          onClick={() => save.mutate({ startedOn: today, plannedMonths: 12, template: 'ALIGNERS', alignerTrays: 24,
            poses: Object.fromEntries(Object.entries(crowdedTemplate()).map(([k, v]) => [k, { ...v }])) })}>
          Лечение капами (элайнеры)
        </button>
        {error && <p className="error" role="alert">{error.message}</p>}
      </div>
    )
  }
  const pose = plan.poses[String(tooth)] ?? ZERO
  const trays = plan.alignerTrays ?? 0
  const trayOf = (pc: number) => Math.round((pc * trays) / 100)
  const latest = plan.stages.length ? plan.stages[plan.stages.length - 1]! : null
  return (
    <div className="ortho-plan">
      <h4>Ход лечения</h4>
      <p className="hint">
        Начало {plan.startedOn}, срок {plan.plannedMonths} мес.{trays > 0 ? ` Капы: ${trays}.` : ''}{latest ? (trays > 0 ? ` Последний осмотр: капа ${trayOf(latest.percent)} из ${trays}.` : ` Последний осмотр: выровнено ${latest.percent} %.`) : ''}
      </p>
      {!readOnly && (
        <>
          {trays > 0 && (
            <label className="ortho-field">Кап в плане
              <input type="number" min={1} max={120} value={trays}
                onChange={(e) => { const n = Number(e.target.value); if (n >= 1 && n <= 120) patch(plan, plan.poses, plan.plannedMonths, 'ALIGNERS', n) }} />
            </label>
          )}
          <label className="ortho-field">Срок, месяцев
            <input type="number" min={1} max={60} value={plan.plannedMonths}
              onChange={(e) => { const m = Number(e.target.value); if (m >= 1 && m <= 60) patch(plan, plan.poses, m, plan.template) }} />
          </label>
          <details className="ortho-poses">
            <summary>Точная правка зубов</summary>
            <label className="ortho-field">Зуб
              <select value={tooth} onChange={(e) => setTooth(Number(e.target.value))}>
                {FDI.map((f) => <option key={f} value={f}>{f}</option>)}
              </select>
            </label>
            {AXES.map((a) => (
              <label key={a.key} className="ortho-field">{a.label}
                <input type="range" min={-a.max} max={a.max} step={a.step} value={pose[a.key]}
                  aria-label={`${a.label}, зуб ${tooth}`}
                  onChange={(e) => patch(plan, { ...plan.poses, [String(tooth)]: { ...pose, [a.key]: Number(e.target.value) } })} />
              </label>
            ))}
          </details>
          <form className="ortho-stage-form" aria-label="Отметить осмотр"
            onSubmit={(e) => { e.preventDefault(); mark.mutate(trays ? Math.round((tray * 100) / trays) : percent) }}>
            <label className="ortho-field">Дата осмотра
              <input type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)} />
            </label>
            {trays > 0 ? (
              <label className="ortho-field">Сейчас капа {tray} из {trays}
                <input type="range" min={0} max={trays} step={1} value={tray} aria-label="Номер капы"
                  onChange={(e) => setTray(Number(e.target.value))} />
              </label>
            ) : (
              <label className="ortho-field">Выровнено: {percent} %
                <input type="range" min={0} max={100} step={5} value={percent} aria-label="Выровнено, %"
                  onChange={(e) => setPercent(Number(e.target.value))} />
              </label>
            )}
            <button type="submit" className="btn primary" disabled={mark.isPending}>Отметить осмотр</button>
          </form>
        </>
      )}
      {plan.stages.length > 0 && (
        <ul aria-label="Осмотры">
          {plan.stages.map((s) => (
            <li key={s.id}>
              {s.day}: {trays > 0 ? `капа ${trayOf(s.percent)} из ${trays}` : `выровнено ${s.percent} %`}
              {!readOnly && (
                <button type="button" className="btn small ghost" aria-label={`Удалить отметку ${s.day}`} disabled={drop.isPending}
                  onClick={() => drop.mutate(s.id)}>✕</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {error && <p className="error" role="alert">{error.message}</p>}
    </div>
  )
}
