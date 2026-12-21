import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { lazy, Suspense, useEffect, useState } from 'react'
import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { crowdedTemplate } from '../atlas/geometry/orthoModel'
import { ask } from '../lib/confirm'
import { todayIn } from '../lib/time'
import { dateText } from './ortho'

const OrthoPose3d = lazy(() => import('./OrthoPose3d'))

type Plan = Schemas['OrthoPlansPlan']
type Pose = Schemas['OrthoPlansPose']
type PlanView = Schemas['OrthoPlansView']

/** Ключи положений из API — строки; движку нужны числа (номер зуба FDI) */
const numeric = (poses: Record<string, Pose>): Partial<Record<number, Pose>> => Object.fromEntries(Object.entries(poses).map(([k, v]) => [Number(k), v]))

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
  // Осмотр: сразу следующий шаг (капа +1, выровнено +10 %); врач двигает ползунок, только если шаг другой
  const [pctPick, setPctPick] = useState<number | null>(null)
  const [tooth, setTooth] = useState(FDI[0]!)
  const [trayPick, setTrayPick] = useState<number | null>(null)
  // Нет 3D (старый телефон, нет WebGL) — правка числами, как раньше
  const [no3d, setNo3d] = useState(false)
  const mark = useMutation<PlanView, ApiError, number>({
    mutationFn: (pc: number) => unwrap(api.POST('/api/patients/{patientId}/ortho/stages', { params: { path: { patientId } }, body: { day, percent: pc } })),
    onSuccess: set,
  })
  const drop = useMutation<PlanView, ApiError, number>({
    mutationFn: (id) => unwrap(api.DELETE('/api/patients/{patientId}/ortho/stages/{id}', { params: { path: { patientId, id } } })),
    onSuccess: set,
  })
  // Черновики: ползунки осей сохраняются одним запросом после паузы, числа — когда поле потеряло фокус
  // (иначе каждый тик/цифра — отдельный PUT, быстрые правки затирают друг друга)
  const [draftPoses, setDraftPoses] = useState<Record<string, Pose> | null>(null)
  const [monthsText, setMonthsText] = useState<string | null>(null)
  const [traysText, setTraysText] = useState<string | null>(null)
  const current = q.data?.plan
  useEffect(() => {
    if (!draftPoses || !current) return
    const id = window.setTimeout(() => {
      save.mutate({ startedOn: current.startedOn, plannedMonths: current.plannedMonths, template: current.alignerTrays ? 'ALIGNERS' : 'CUSTOM', poses: draftPoses, alignerTrays: current.alignerTrays ?? undefined },
        { onSettled: () => setDraftPoses(null) })
    }, 500)
    return () => window.clearTimeout(id)
    // save.mutate стабилен; current меняется только после ответа сервера
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftPoses])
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
  const poses = draftPoses ?? plan.poses
  const pose = poses[String(tooth)] ?? ZERO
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
          {no3d ? (
            <details className="ortho-poses" open>
              <summary>Точная правка зубов (числами)</summary>
              <label className="ortho-field">Зуб
                <select value={tooth} onChange={(e) => setTooth(Number(e.target.value))}>
                  {FDI.map((f) => <option key={f} value={f}>{f}</option>)}
                </select>
              </label>
              {AXES.map((a) => (
                <label key={a.key} className="ortho-field">{a.label}
                  <input type="range" min={-a.max} max={a.max} step={a.step} value={pose[a.key]}
                    aria-label={`${a.label}, зуб ${tooth}`}
                    onChange={(e) => setDraftPoses({ ...poses, [String(tooth)]: { ...pose, [a.key]: Number(e.target.value) } })} />
                </label>
              ))}
            </details>
          ) : (
            <Suspense fallback={<p className="hint small">Загружаю 3D…</p>}>
              <OrthoPose3d key={plan.startedOn} poses={numeric(plan.poses)} onFail={() => setNo3d(true)}
                onChange={(p) => setDraftPoses(Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v as Pose])))} />
            </Suspense>
          )}
          <form className="ortho-stage-form" aria-label="Отметить осмотр"
            onSubmit={(e) => { e.preventDefault(); mark.mutate(trays ? Math.round((tray * 100) / trays) : percent, { onSuccess: () => { setTrayPick(null); setPctPick(null) } }) }}>
            <label className="ortho-field">Дата осмотра
              <input type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)} />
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
