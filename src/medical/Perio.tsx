import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { PERIO_PROBLEM_MM } from '../jaw3d/model'
import { deepest, perioKey, perioWord, type PerioTooth } from './perioApi'
import { Sheet } from '../layout/Sheet'
import './perio.css'

/** Название точек зондирования: у зуба шесть значений — щёчная/губная сторона, затем язычная/нёбная; в каждой — дистально, центр, мезиально. */
const SITES = ['дистально', 'по центру', 'мезиально'] as const

/** Осмотр одного зуба — таблица значений для подсказки в 3D и карточки зуба. */
export function PerioSummary({ tooth }: { tooth: PerioTooth }) {
  const [b, l] = [tooth.depths.slice(0, 3), tooth.depths.slice(3)]
  const max = deepest(tooth)
  return (
    <div className="perio-summary" aria-label={`Пародонт, зуб ${tooth.number}`}>
      <p><b>Пародонт:</b> до {max} мм — {perioWord(max)}{tooth.bleeding ? ', кровоточит' : ''}{tooth.mobility ? `, подвижность ${tooth.mobility}` : ''}</p>
      <table className="perio-table">
        <thead><tr><th scope="col" />{SITES.map((s) => <th key={s} scope="col">{s}</th>)}</tr></thead>
        <tbody>
          <tr><th scope="row">щёчная</th>{b.map((d, i) => <td key={i} className={d >= PERIO_PROBLEM_MM ? 'deep' : ''}>{d}</td>)}</tr>
          <tr><th scope="row">язычная</th>{l.map((d, i) => <td key={i} className={d >= PERIO_PROBLEM_MM ? 'deep' : ''}>{d}</td>)}</tr>
        </tbody>
      </table>
    </div>
  )
}

/**
 * «Пародонт» зуба (2026-12-22, шаг «3D как у Diagnocat»): шесть значений глубины зондирования, мм, кровоточивость и
 * подвижность. Сохраняется последний осмотр; «Стереть осмотр» убирает запись. Данные — медицинские: только на экране,
 * не в адрес и не в localStorage. Вносит врач (ассистенту сервер откажет).
 */
export function PerioSheet({ patientId, number, current, onClose }: {
  patientId: number; number: number; current?: PerioTooth | null; onClose: () => void
}) {
  const qc = useQueryClient()
  const [depths, setDepths] = useState<string[]>(() => (current?.depths ?? [2, 2, 2, 2, 2, 2]).map(String))
  const [bleeding, setBleeding] = useState(current?.bleeding ?? false)
  const [mobility, setMobility] = useState(String(current?.mobility ?? 0))
  const save = useMutation<Schemas['PerioCard'], ApiError, { clear: boolean }>({
    mutationFn: ({ clear }) => unwrap(api.PUT('/api/patients/{patientId}/perio/{number}', {
      params: { path: { patientId, number } },
      body: { depths: clear ? [] : depths.map(Number), bleeding: clear ? false : bleeding, mobility: clear ? 0 : Number(mobility) },
    })),
    onSuccess: (card) => {
      qc.setQueryData(perioKey(patientId), card)
      onClose()
    },
  })
  const valid = depths.every((d) => d !== '' && Number.isInteger(Number(d)) && Number(d) >= 0 && Number(d) <= 15)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (valid) save.mutate({ clear: false })
  }
  const set = (i: number, v: string) => setDepths((d) => d.map((x, k) => (k === i ? v : x)))
  const row = (title: string, from: number) => (
    <fieldset className="perio-row">
      <legend>{title}</legend>
      {SITES.map((s, i) => (
        <label key={s} className="field"><span>{s}</span>
          <input type="number" inputMode="numeric" min={0} max={15} step={1} className="num" aria-label={`${title}, ${s}, мм`}
            value={depths[from + i]} onChange={(e) => set(from + i, e.target.value)} />
        </label>
      ))}
    </fieldset>
  )
  return (
    <Sheet label={`Пародонт, зуб ${number}`} title={`Пародонт · зуб ${number}`} onClose={onClose}>
      <form className="perio-form" onSubmit={submit}>
        <p className="hint small">Глубина зондирования, мм (норма — до 3). Шесть точек: щёчная сторона и язычная (нёбная).</p>
        {row('Щёчная сторона', 0)}
        {row('Язычная сторона', 3)}
        <label className="check"><input type="checkbox" checked={bleeding} onChange={(e) => setBleeding(e.target.checked)} /> Кровоточит при зондировании</label>
        <label className="field"><span>Подвижность</span>
          <select value={mobility} onChange={(e) => setMobility(e.target.value)} aria-label="Подвижность зуба">
            <option value="0">0 — нет</option><option value="1">1 — до 1 мм</option><option value="2">2 — больше 1 мм</option><option value="3">3 — и по высоте</option>
          </select>
        </label>
        {!valid && <p className="hint small" role="status">Каждое значение — целое число от 0 до 15.</p>}
        {save.error && <p className="error" role="alert">{save.error.message}</p>}
        <div className="form-actions">
          <button type="submit" className="btn primary" disabled={!valid || save.isPending}>Сохранить осмотр</button>
          {current && <button type="button" className="btn" disabled={save.isPending} onClick={() => save.mutate({ clear: true })}>Стереть осмотр</button>}
        </div>
      </form>
    </Sheet>
  )
}
