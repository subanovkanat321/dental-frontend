import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { MonthPicker } from '../layout/MonthPicker'
import { sourceLabel } from '../lib/sources'
import { prevMonth, somText, todayIn } from '../lib/time'
import './adSpend.css'

type Report = Schemas['AdSpendReport']
type Row = Schemas['AdSpendRow']

/** «+200 %» / «−25 %»: окупилась реклама или нет. */
function roiText(roi: number): string {
  return roi > 0 ? `+${roi}%` : roi < 0 ? `−${Math.abs(roi)}%` : '0%'
}

/**
 * «Реклама: окупаемость» в «Аналитике» руководителя (разбор конкурентов, волна 2): затраты за месяц на каждый источник «Откуда
 * узнали о клинике» вносят прямо в таблице (Enter или уйти из поля — сохранено; пусто или 0 — убрать), рядом — новые
 * пациенты месяца из этого источника, всё, что они заплатили с первого визита, цена одного пациента и окупаемость. Считает
 * сервер; видит и вносит руководитель (иначе 403 — плитки нет). Свой месяц: затраты — помесячные.
 *
 * «Как в прошлом месяце» (аудит 2026-12-09): реклама обычно одна и та же каждый месяц — кнопка подставляет суммы прошлого
 * месяца в пустые строки этого. Само ничего не сохраняет: суммы видны в полях, «Сохранить» — записать, «Отменить» — убрать.
 */
export function AdSpendTile({ initialMonth }: { initialMonth: string }) {
  const max = todayIn().slice(0, 7)
  const [month, setMonthRaw] = useState(initialMonth)
  /** Подставленные из прошлого месяца суммы (sourceId → сом) — ещё не сохранены; null — подстановки нет. */
  const [draft, setDraft] = useState<Record<number, string> | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const setMonth = (m: string) => {
    setMonthRaw(m)
    setDraft(null)
    setNote(null)
  }
  const client = useQueryClient()
  const key = ['ad-spend', month]
  const data = useQuery({
    queryKey: key,
    queryFn: () => unwrap(api.GET('/api/ad-spend', { params: { query: { month } } })),
    retry: false,
  })
  const save = useMutation<Report, ApiError, { sourceId: number; amountSom: number }>({
    mutationFn: (b) => unwrap(api.PUT('/api/ad-spend', { body: { month, ...b } })),
    onSuccess: (r) => client.setQueryData(key, r),
  })
  const fill = useMutation<Report, ApiError, void>({
    mutationFn: () => client.fetchQuery({
      queryKey: ['ad-spend', prevMonth(month)],
      queryFn: () => unwrap(api.GET('/api/ad-spend', { params: { query: { month: prevMonth(month) } } })),
    }),
    onSuccess: (prev) => {
      const empty = new Set((data.data?.sources ?? []).filter((s) => s.sourceId != null && !s.spendSom).map((s) => s.sourceId!))
      const filled = Object.fromEntries(prev.sources
        .filter((s) => s.sourceId != null && s.spendSom > 0 && empty.has(s.sourceId))
        .map((s) => [s.sourceId!, String(s.spendSom)]))
      if (Object.keys(filled).length) {
        setDraft(filled)
        setNote(null)
      } else setNote('В прошлом месяце затрат на эти источники не вносили — впишите суммы сами')
    },
  })
  // Подстановку сохраняем по одной строке (PUT /api/ad-spend — один источник): последний ответ — уже весь пересчёт
  const saveDraft = useMutation<Report | null, ApiError, Record<number, string>>({
    mutationFn: async (d) => {
      let last: Report | null = null
      for (const [sourceId, value] of Object.entries(d)) {
        const amountSom = Number(value.replace(/\s/g, '') || '0')
        if (!Number.isInteger(amountSom) || amountSom <= 0) continue
        last = await unwrap(api.PUT('/api/ad-spend', { body: { month, sourceId: Number(sourceId), amountSom } }))
      }
      return last
    },
    onSuccess: (last) => {
      if (last) client.setQueryData(key, last)
      setDraft(null)
    },
  })
  const r = data.data
  if (!r) return null
  const canFill = !draft && r.sources.some((s) => s.sourceId != null && !s.spendSom)
  const anySpend = r.total.spendSom > 0
  return (
    <section className="card-block ad-spend" aria-label="Реклама: окупаемость">
      <h2>Реклама: окупаемость</h2>
      <div className="ad-spend-tools">
        <MonthPicker label="Месяц затрат на рекламу" value={month} max={max} onChange={setMonth} />
        {anySpend && (
          <span className="head-note" aria-label="Итог рекламы">
            затраты <b className="num">{somText(r.total.spendSom)}</b> · новых {r.total.newPatients}
            {r.total.roiPercent != null && <> · окупаемость <b className={r.total.roiPercent >= 0 ? 'tone-ok' : 'tone-bad'}>{roiText(r.total.roiPercent)}</b></>}
          </span>
        )}
        {canFill && (
          <button type="button" className="btn small" disabled={fill.isPending} onClick={() => fill.mutate()}
            title="Подставить суммы прошлого месяца в пустые строки — сохраните, если всё верно">
            {fill.isPending ? 'Подставляем…' : '↺ Как в прошлом месяце'}
          </button>
        )}
      </div>
      {note && <p className="hint small" role="status">{note}</p>}
      {fill.error && <p className="error" role="alert">{fill.error.message}</p>}
      {draft && (
        <div className="ad-spend-draft" role="group" aria-label="Суммы из прошлого месяца">
          <span>Подставлено из прошлого месяца: {Object.keys(draft).length} — проверьте суммы и сохраните</span>
          <button type="button" className="btn small primary" disabled={saveDraft.isPending} onClick={() => saveDraft.mutate(draft)}>
            {saveDraft.isPending ? 'Сохраняем…' : 'Сохранить'}
          </button>
          <button type="button" className="btn small" disabled={saveDraft.isPending} onClick={() => setDraft(null)}>Отменить</button>
        </div>
      )}
      {saveDraft.error && <p className="error" role="alert">{saveDraft.error.message}</p>}
      <div className="table-scroll">
        <table className="table ad-spend-table" aria-label="Окупаемость по источникам">
          <thead>
            <tr><th>Источник</th><th className="num">Новых</th><th className="num">Дошли</th><th className="num">Вернулись</th><th className="num">Их оплаты</th><th className="num">Затраты</th>
              <th className="num">За пациента</th><th className="num">Окупаемость</th></tr>
          </thead>
          <tbody>
            {r.sources.map((s) => (
              <tr key={s.sourceId ?? 'none'}>
                <td>{sourceLabel(s)}{s.active === false && <span className="hint"> (скрыт)</span>}</td>
                <td className="num">{s.newPatients}</td>
                <td className="num">{s.came}</td>
                <td className="num">{s.returned}</td>
                <td className="num">{somText(s.revenueSom)}</td>
                <td className="num">
                  {s.sourceId == null ? <span className="hint">—</span>
                    : draft && draft[s.sourceId] != null
                      ? <input className="ad-spend-input num draft" inputMode="numeric" value={draft[s.sourceId]} disabled={saveDraft.isPending}
                        aria-label={`Затраты: ${sourceLabel(s)}, сом (из прошлого месяца, не сохранено)`}
                        onChange={(e) => setDraft({ ...draft, [s.sourceId!]: e.target.value.replace(/[^\d\s]/g, '') })} />
                      : <SpendInput key={`${month}-${s.sourceId}-${s.spendSom}`} row={s} busy={save.isPending && save.variables?.sourceId === s.sourceId}
                      onSave={(amountSom) => save.mutate({ sourceId: s.sourceId!, amountSom })} />}
                </td>
                <td className="num">{s.costPerPatientSom != null ? somText(s.costPerPatientSom) : '—'}</td>
                <td className="num">{s.roiPercent != null ? <span className={s.roiPercent >= 0 ? 'tone-ok' : 'tone-bad'}>{roiText(s.roiPercent)}</span> : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {save.error && <p className="error" role="alert">{save.error.message}</p>}
      {/* Поле сохраняется само, при уходе из него — без отметки руководитель не знает, записалось ли */}
      {(save.isSuccess || (saveDraft.isSuccess && !draft)) && <p className="tone-ok small" role="status">Затраты сохранены — окупаемость пересчитана</p>}
      <p className="hint small">Новые — первый приём в клинике в этом месяце, источник — «Откуда узнал о клинике» в карточке. «Их оплаты» — всё,
        что они заплатили с первого визита по сегодня (за вычетом возвратов). Окупаемость = (оплаты − затраты) / затраты.</p>
    </section>
  )
}

/** Затраты источника: число в сомах; сохраняется по Enter и при уходе из поля, если поменялось. */
function SpendInput({ row, busy, onSave }: { row: Row; busy: boolean; onSave: (amountSom: number) => void }) {
  const [value, setValue] = useState(row.spendSom ? String(row.spendSom) : '')
  const commit = () => {
    const n = Number(value.replace(/\s/g, '') || '0')
    if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n) || n === row.spendSom) return
    onSave(n)
  }
  return (
    <input className="ad-spend-input num" inputMode="numeric" placeholder="0" value={value} disabled={busy}
      aria-label={`Затраты: ${sourceLabel(row)}, сом`}
      onChange={(e) => setValue(e.target.value.replace(/[^\d\s]/g, ''))} onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit() } }} />
  )
}
