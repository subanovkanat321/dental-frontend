import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { crowdedTemplate } from '../atlas/geometry/orthoModel'
import { DateInput } from '../layout/DateInput'
import { ask } from '../lib/confirm'
import { todayIn } from '../lib/time'
import { dateText } from './ortho'

type Plan = Schemas['OrthoPlansPlan']
type Pose = Schemas['OrthoPlansPose']
type PlanView = Schemas['OrthoPlansView']

/** Ход лечения брекетами: срок, капы и отметки осмотров — пациент видит их в 3D (зубы выравниваются по проценту). Исходное положение зубов врач не задаёт: берётся готовый шаблон. */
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
  // Осмотр: сразу следующий шаг (капа +1, выровнено +10 %); врач двигает ползунок, только если шаг другой
  const [pctPick, setPctPick] = useState<number | null>(null)
  const [trayPick, setTrayPick] = useState<number | null>(null)
  const mark = useMutation<PlanView, ApiError, number>({
    mutationFn: (pc: number) => unwrap(api.POST('/api/patients/{patientId}/ortho/stages', { params: { path: { patientId } }, body: { day, percent: pc } })),
    onSuccess: set,
  })
  const drop = useMutation<PlanView, ApiError, number>({
    mutationFn: (id) => unwrap(api.DELETE('/api/patients/{patientId}/ortho/stages/{id}', { params: { path: { patientId, id } } })),
    onSuccess: set,
  })
  const [monthsText, setMonthsText] = useState<string | null>(null)
  const [traysText, setTraysText] = useState<string | null>(null)
  if (q.isError && !readOnly) return <p className="hint small" role="alert">Не получилось загрузить «Ход лечения». Закройте карточку и откройте снова.</p>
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
        <p className="hint">Начните ведение лечения — пациент увидит в приложении, как зубы выравниваются. Зубы расставлять не нужно: достаточно отмечать осмотры.</p>
        <div className="ortho-chips">
          <button type="button" className="btn" disabled={save.isPending}
            onClick={() => save.mutate({ startedOn: today, plannedMonths: 18, template: 'CROWDED',
              poses: Object.fromEntries(Object.entries(crowdedTemplate()).map(([k, v]) => [k, { ...v }])) })}>
            Начать лечение брекетами
          </button>
          <button type="button" className="btn" disabled={save.isPending}
            onClick={() => save.mutate({ startedOn: today, plannedMonths: 12, template: 'ALIGNERS', alignerTrays: 24,
              poses: Object.fromEntries(Object.entries(crowdedTemplate()).map(([k, v]) => [k, { ...v }])) })}>
            Лечение капами (элайнеры)
          </button>
        </div>
        {error && <p className="error" role="alert">{error.message}</p>}
      </div>
    )
  }
  const trays = plan.alignerTrays ?? 0
  const trayOf = (pc: number) => Math.round((pc * trays) / 100)
  const latest = plan.stages.length ? plan.stages[plan.stages.length - 1]! : null
  const nextTray = Math.min(Math.max(trays, 1), latest ? trayOf(latest.percent) + 1 : 1)
  const nextPct = Math.min(100, latest ? latest.percent + 10 : 10)
  const tray = trayPick ?? nextTray
  const percent = pctPick ?? nextPct
  // По времени ли идём: доля прошедшего срока против доли сделанного (отставание больше 15 пунктов — предупреждаем)
  const elapsed = Math.max(0, (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${plan.startedOn}T00:00:00Z`)) / 86_400_000 / 30.4)
  const dueNow = Math.min(100, Math.round((elapsed / Math.max(plan.plannedMonths, 1)) * 100))
  const done = latest?.percent ?? 0
  const pace = !latest || elapsed < 1 ? null : done + 15 < dueNow ? 'late' : 'ok'
  return (
    <div className="ortho-plan">
      <h4>Ход лечения</h4>
      <p className="hint">
        Начало {dateText(plan.startedOn)}, срок {plan.plannedMonths} мес.{trays > 0 ? ` Капы: ${trays}.` : ''}{latest ? (trays > 0 ? ` Последний осмотр: капа ${trayOf(latest.percent)} из ${trays}.` : ` Последний осмотр: выровнено ${latest.percent} %.`) : ''}
      </p>
      {plan.trayNow != null && plan.trayChangedOn && (
        <p className="hint" role="status">Пациент отметил: надел капу {plan.trayNow}{trays > 0 ? ` из ${trays}` : ''} — {dateText(plan.trayChangedOn)}.</p>
      )}
      {pace && (
        <p className={pace === 'late' ? 'hint ortho-pace late' : 'hint ortho-pace'} role="status">
          {pace === 'late'
            ? `Отстаём от срока: прошло ${dueNow} % срока, выровнено ${done} %. Стоит обсудить с пациентом.`
            : `Идём по плану: прошло ${dueNow} % срока, выровнено ${done} %.`}
        </p>
      )}
      {!readOnly && (
        <>
          {trays > 0 && (
            <label className="ortho-field">Кап в плане
              <input type="number" min={1} max={120} value={traysText ?? trays} disabled={save.isPending || plan.stages.length > 0}
                title={plan.stages.length > 0 ? 'После первой отметки осмотра число кап не меняют: отметки хранятся в процентах' : undefined}
                onChange={(e) => setTraysText(e.target.value)}
                onBlur={() => { const n = Number(traysText); if (traysText !== null && Number.isInteger(n) && n >= 1 && n <= 120 && n !== trays) patch(plan, plan.poses, plan.plannedMonths, 'ALIGNERS', n); setTraysText(null) }} />
            </label>
          )}
          <label className="ortho-field">Срок, месяцев
            <input type="number" min={1} max={60} value={monthsText ?? plan.plannedMonths} disabled={save.isPending}
              onChange={(e) => setMonthsText(e.target.value)}
              onBlur={() => { const m = Number(monthsText); if (monthsText !== null && Number.isInteger(m) && m >= 1 && m <= 60 && m !== plan.plannedMonths) patch(plan, plan.poses, m, plan.template); setMonthsText(null) }} />
          </label>
          <form className="ortho-stage-form" aria-label="Отметить осмотр"
            onSubmit={(e) => { e.preventDefault(); mark.mutate(trays ? Math.round((tray * 100) / trays) : percent, { onSuccess: () => { setTrayPick(null); setPctPick(null) } }) }}>
            <label className="ortho-field">Дата осмотра
              <DateInput value={day} max={today} onChange={(e) => setDay(e.target.value)} />
            </label>
            {trays > 0 ? (
              <label className="ortho-field">Сейчас капа {tray} из {trays}
                <input type="range" min={0} max={trays} step={1} value={tray} aria-label="Номер капы"
                  onChange={(e) => setTrayPick(Number(e.target.value))} />
              </label>
            ) : (
              <label className="ortho-field">Выровнено: {percent} %
                <input type="range" min={0} max={100} step={5} value={percent} aria-label="Выровнено, %"
                  onChange={(e) => setPctPick(Number(e.target.value))} />
              </label>
            )}
            <button type="submit" className="btn primary" disabled={mark.isPending}>
              {trays > 0 ? `Отметить осмотр: капа ${tray}` : `Отметить осмотр: ${percent} %`}</button>
          </form>
        </>
      )}
      {plan.stages.length > 0 && (
        <ul aria-label="Осмотры">
          {plan.stages.map((s) => (
            <li key={s.id}>
              {dateText(s.day)}: {trays > 0 ? `капа ${trayOf(s.percent)} из ${trays}` : `выровнено ${s.percent} %`}
              {!readOnly && (
                <button type="button" className="btn small ghost" aria-label={`Удалить отметку ${s.day}`} disabled={drop.isPending}
                  onClick={async () => { if (await ask(`Удалить отметку осмотра за ${s.day}? Пациент перестанет видеть её в 3D.`, { ok: 'Удалить' })) drop.mutate(s.id) }}>✕</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {error && <p className="error" role="alert">{error.message}</p>}
    </div>
  )
}
