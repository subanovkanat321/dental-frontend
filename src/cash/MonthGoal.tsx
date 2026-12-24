import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { somText } from '../lib/time'
import './charts.css'
import { perDayNeeded, suggestedGoal } from './monthGoalMath'

type Forecast = Schemas['MonthForecastView']

const pct = (part: number, all: number) => (all > 0 ? Math.round((part / all) * 100) : 0)

/**
 * «Цель месяца» под плитками прогноза (идеи из исследования программ, V394 бэкенда): руководитель ставит цель по выручке
 * (и по новым пациентам — по желанию) прямо здесь, без «Настроек»; полоса — сколько уже получено, вывод — дотягивает ли
 * прогноз и сколько нужно в рабочий день, если нет. Цели нет — одна кнопка «Поставить цель» с подсказкой от прошлого
 * месяца. Права — сервер (руководитель, который видит всех врачей, — плитки видит только он).
 */
export function MonthGoal({ f }: { f: Forecast }) {
  const client = useQueryClient()
  const [editing, setEditing] = useState(false)
  const has = f.goalSom != null || f.newPatientsGoal != null
  if (!has && !editing) {
    return (
      <div className="month-goal empty">
        <button type="button" className="btn ghost small" onClick={() => setEditing(true)}>🎯 Поставить цель месяца</button>
        <span className="hint small">Будет видно, успевает ли клиника</span>
      </div>
    )
  }
  if (editing) {
    return <GoalForm f={f} onDone={(saved) => {
      setEditing(false)
      if (saved) void client.invalidateQueries({ queryKey: ['appointments', 'month-forecast'] })
    }} />
  }
  const goal = f.goalSom
  const reaches = goal != null && f.forecastSom >= goal
  const done = goal != null && f.soFarSom >= goal
  const need = perDayNeeded(f)
  return (
    <div className={`month-goal${goal == null ? '' : reaches ? ' ok' : ' behind'}`} aria-label="Цель месяца">
      {goal != null && (
        <>
          <p className="month-goal-line">
            <span>🎯 Цель <b className="num">{somText(goal)}</b></span>
            <button type="button" className="btn ghost small" onClick={() => setEditing(true)}>Изменить</button>
          </p>
          <div className="month-goal-body">
            <GoalGauge percent={pct(f.soFarSom, goal)} forecast={pct(f.forecastSom, goal)} />
            <p className={`month-goal-verdict ${reaches ? 'tone-ok' : 'tone-bad'}`} role="status">
              {done ? '✅ Цель выполнена'
                : reaches ? `✅ Идём к цели: прогноз ${somText(f.forecastSom)}`
                  : `Отстаём: прогноз ${somText(f.forecastSom)}, не хватает ${somText(goal - f.forecastSom)}`
                    + (need > 0 && f.workDaysLeft > 0 ? ` — нужно ~${somText(need)} в рабочий день` : '')}
            </p>
          </div>
        </>
      )}
      {f.newPatientsGoal != null && (
        <p className="month-goal-line">
          <span>Новых пациентов: <b className="num">{f.newPatientsSoFar} из {f.newPatientsGoal}</b>
            {f.newPatientsSoFar >= f.newPatientsGoal ? ' ✅' : ''}</span>
          {goal == null && <button type="button" className="btn ghost small" onClick={() => setEditing(true)}>Изменить</button>}
        </p>
      )}
    </div>
  )
}

/** Датчик-полукруг: залито — получено от цели, чёрточка — куда приведёт прогноз. Больше 100% — полный. */
function GoalGauge({ percent, forecast }: { percent: number; forecast: number }) {
  const full = Math.min(100, percent)
  const angle = Math.PI * (1 - Math.min(100, forecast) / 100)
  const at = (r: number) => ({ x: 74 + r * Math.cos(angle), y: 74 - r * Math.sin(angle) })
  const [a, b] = [at(54), at(74)]
  const arc = 'M10,74 A64,64 0 0 1 138,74'
  return (
    <div className="goal-gauge" role="progressbar" aria-label="Получено от цели" aria-valuemin={0} aria-valuemax={100} aria-valuenow={full}>
      <svg viewBox="0 0 148 80" aria-hidden="true">
        <path className="track" d={arc} />
        {full > 0 && <path className="fill" d={arc} pathLength={100} strokeDasharray={`${full} 100`} />}
        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y}><title>Прогноз: {forecast}% цели</title></line>
      </svg>
      <b className="num">{percent}%<span>получено</span></b>
    </div>
  )
}

function GoalForm({ f, onDone }: { f: Forecast; onDone: (saved: boolean) => void }) {
  const hint = suggestedGoal(f.lastMonthSom)
  const [revenue, setRevenue] = useState(f.goalSom != null ? String(f.goalSom) : hint != null ? String(hint) : '')
  const [fresh, setFresh] = useState(f.newPatientsGoal != null ? String(f.newPatientsGoal) : '')
  const save = useMutation<Schemas['MonthGoalsGoal'], ApiError, { revenueSom?: number; newPatients?: number }>({
    mutationFn: (body) => unwrap(api.PUT('/api/appointments/month-goal', { params: { query: { month: f.month } }, body })),
    onSuccess: () => onDone(true),
  })
  const num = (v: string) => {
    const n = Number(v.replace(/\s/g, ''))
    return v.trim() && Number.isFinite(n) && n > 0 ? Math.round(n) : undefined
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    save.mutate({ revenueSom: num(revenue), newPatients: num(fresh) })
  }
  const had = f.goalSom != null || f.newPatientsGoal != null
  return (
    <form className="month-goal form" onSubmit={submit} aria-label="Цель месяца">
      <label className="field">
        <span>Выручка за месяц, сом</span>
        <input inputMode="numeric" value={revenue} onChange={(e) => setRevenue(e.target.value)} aria-label="Цель по выручке, сом"
          aria-invalid={Boolean(save.error?.fieldErrors.revenueSom)} />
        {hint != null && f.goalSom == null && <span className="hint small">Подсказка: прошлый месяц + 10%</span>}
      </label>
      <label className="field">
        <span>Новых пациентов <span className="hint">(необязательно)</span></span>
        <input inputMode="numeric" value={fresh} onChange={(e) => setFresh(e.target.value)} aria-label="Цель по новым пациентам" />
      </label>
      <div className="month-goal-buttons">
        <button type="submit" className="btn primary" disabled={save.isPending}>{save.isPending ? 'Сохраняем…' : 'Сохранить'}</button>
        <button type="button" className="btn ghost" onClick={() => onDone(false)}>Отмена</button>
        {had && <button type="button" className="btn ghost" disabled={save.isPending} onClick={() => save.mutate({})}>Убрать цель</button>}
      </div>
      {save.error && <p className="error" role="alert">{save.error.fieldErrors.revenueSom ?? save.error.fieldErrors.newPatients ?? save.error.message}</p>}
    </form>
  )
}
