import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { DateInput } from '../layout/DateInput'
import { Sheet } from '../layout/Sheet'
import { ask } from '../lib/confirm'
import { todayIn } from '../lib/time'
import { dateText } from './ortho'
import './orthoModels.css'

type View = Schemas['OrthoRetentionView']
type Retention = Schemas['OrthoRetentionRetention']
type Retainer = NonNullable<Retention['upper']>

const RETAINERS: [Retainer, string][] = [['BONDED', 'Несъёмный'], ['PLATE', 'Пластинка'], ['ALIGNER', 'Капа']]
const nameOf = (r?: Retainer | null) => RETAINERS.find(([k]) => k === r)?.[1].toLowerCase() ?? 'нет'

/**
 * Ретенция после брекетов: когда сняли, какие ретейнеры стоят и четыре контроля. Подошёл срок, а визита не было — пациент сам
 * появляется в «Позвать снова».
 */
export function OrthoRetentionSection({ patientId, readOnly }: { patientId: number; readOnly: boolean }) {
  const client = useQueryClient()
  const path = { params: { path: { patientId } } }
  const key = ['ortho-retention', patientId]
  const q = useQuery<View>({
    queryKey: key,
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/ortho/retention', path)),
    retry: false,
  })
  const [open, setOpen] = useState(false)
  const saved = (v: View) => {
    client.setQueryData(key, v)
    void client.invalidateQueries({ queryKey: ['comebacks'] })
    setOpen(false)
  }
  const remove = useMutation<View, ApiError>({
    mutationFn: () => unwrap(api.DELETE('/api/patients/{patientId}/ortho/retention', path)),
    onSuccess: saved,
  })
  if (!q.data) return null
  const r = q.data.retention
  if (!r && readOnly) return null
  const today = todayIn()
  const next = r?.checks.find((c) => !c.done)
  return (
    <div className={r ? 'ortho-models has-expander' : 'ortho-models'}>
      {r ? (
        <>
          <h4>После брекетов</h4>
          <div className="expander-now">
            <p><b>Сняли {dateText(r.removedOn)}</b></p>
            <p className="hint">Ретейнер: верх — {nameOf(r.upper)}, низ — {nameOf(r.lower)}</p>
            <ul className="retention-checks" aria-label="Контроль">
              {r.checks.map((c) => (
                <li key={c.months} className={c.done ? 'is-done' : c === next && c.day <= today ? 'is-due' : undefined}>
                  <b>{c.months} мес.</b>
                  <span>{c.done ? '✓ был' : c.day <= today ? 'пора' : dateText(c.day)}</span>
                </li>
              ))}
            </ul>
            <p className="hint">{next ? 'Подойдёт срок, а записи нет — пациент появится в «Позвать снова».' : 'Все контроли пройдены.'}</p>
          </div>
          {!readOnly && (
            <div className="model-actions">
              <button type="button" className="btn" onClick={() => setOpen(true)}>Изменить</button>
              <button type="button" className="btn" disabled={remove.isPending}
                onClick={async () => { if (await ask('Убрать контроль после брекетов? Звать на него пациента больше не будем.', { ok: 'Убрать' })) remove.mutate() }}>
                Убрать
              </button>
            </div>
          )}
          {remove.error && <p className="error" role="alert">{remove.error.message}</p>}
        </>
      ) : (
        <button type="button" className="btn" title="Ретейнер и контроль через 1, 3, 6 и 12 месяцев" onClick={() => setOpen(true)}>Сняли брекеты</button>
      )}
      {open && <RetentionSheet patientId={patientId} retention={r ?? null} onSaved={saved} onClose={() => setOpen(false)} />}
    </div>
  )
}

function RetentionSheet({ patientId, retention, onSaved, onClose }: { patientId: number; retention: Retention | null; onSaved: (v: View) => void; onClose: () => void }) {
  const [removedOn, setRemovedOn] = useState(retention?.removedOn ?? todayIn())
  const [upper, setUpper] = useState<Retainer | null>(retention?.upper ?? null)
  const [lower, setLower] = useState<Retainer | null>(retention?.lower ?? null)
  const save = useMutation<View, ApiError>({
    mutationFn: () => unwrap(api.PUT('/api/patients/{patientId}/ortho/retention', {
      params: { path: { patientId } }, body: { removedOn, upper: upper ?? undefined, lower: lower ?? undefined },
    })),
    onSuccess: onSaved,
  })
  const jaw = (label: string, value: Retainer | null, set: (r: Retainer | null) => void) => (
    <div className="field">
      <span>{label}</span>
      <div className="expander-times" role="group" aria-label={label}>
        {RETAINERS.map(([k, name]) => <button key={k} type="button" className="chip" aria-pressed={value === k} onClick={() => set(value === k ? null : k)}>{name}</button>)}
      </div>
    </div>
  )
  return (
    <Sheet label="После брекетов" title="После брекетов" onClose={onClose}>
      <form className="model-form" onSubmit={(e) => { e.preventDefault(); if (removedOn) save.mutate() }}>
        <p className="hint">Контроль через 1, 3, 6 и 12 месяцев. Если пациент не записан, Tish напомнит его позвать.</p>
        <div className="field"><span>Когда сняли</span><DateInput value={removedOn} max={todayIn()} onChange={(e) => setRemovedOn(e.target.value)} aria-label="Когда сняли" /></div>
        {jaw('Ретейнер сверху', upper, setUpper)}
        {jaw('Ретейнер снизу', lower, setLower)}
        {save.error && <p className="error" role="alert">{save.error.message}</p>}
        <button type="submit" className="btn primary" disabled={!removedOn || save.isPending}>Сохранить</button>
      </form>
    </Sheet>
  )
}
