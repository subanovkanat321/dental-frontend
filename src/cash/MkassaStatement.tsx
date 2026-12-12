import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type ChangeEvent } from 'react'

import { api, ApiError, unwrap, upload, type Schemas } from '../api/client'
import { Spinner } from '../layout/Loading'
import { shortDate, somText } from '../lib/time'
import './mkassaStatement.css'

type Preview = Schemas['MkassaStatementPreview']
type Row = Schemas['MkassaStatementRow']
type Mapping = Schemas['StatementStoreMapping']
type Item = Schemas['MkassaStatementItem']
type Applied = Schemas['MkassaStatementApplied']
type Result = NonNullable<Row['result']>

/** Колонки выписки — имя поля формы на сервере (StatementController) и подпись */
const COLUMNS: [keyof Mapping, string, string][] = [
  ['date', 'dateColumn', 'Дата (или дата и время)'],
  ['time', 'timeColumn', 'Время (если отдельно)'],
  ['amount', 'amountColumn', 'Сумма'],
  ['status', 'statusColumn', 'Статус'],
  ['operation', 'operationColumn', 'Номер операции'],
  ['kind', 'kindColumn', 'Способ (QR / карта)'],
]

const GROUPS: [Result, string, string][] = [
  ['MATCH', 'Совпало', 'Сумма и время совпали с приёмом, который ждёт оплату'],
  ['QUESTION', 'Под вопросом', 'Выберите приём сами — или пропустите'],
  ['NOT_IN_TISH', 'Нет в Tish', 'Не нашли приём с такой суммой в этот день — проверьте вручную'],
  ['ALREADY_MARKED', 'Уже отмечено', 'Оплата у приёма уже есть'],
  ['IMPORTED_BEFORE', 'Уже было в выписке', 'Эту операцию уже отмечали прошлой выпиской'],
  ['SKIPPED', 'Пропущено', 'Отмена, возврат или не оплата'],
]

const METHOD_TEXT: Record<string, string> = { TRANSFER: 'QR', CARD: 'карта' }

/**
 * «Касса → Касса дня → Сверить с выпиской MKassa» (V443 бэкенда; видят руководитель и регистратура, если в «Интеграции → Банк»
 * включено «У нас MKassa»). Выписка MKassa или MBANK Бизнес (xlsx/csv) → сервер сверяет операции с приёмами, которые ждут
 * оплату (та же сумма, ±30 минут, тот же день) → сотрудник отмечает найденные одной кнопкой: обычная оплата «Перевод»/«Карта»
 * с пометкой MKassa. Файл не хранится — только номера операций (повторная выписка не отметит дважды).
 */
export function MkassaStatement() {
  const client = useQueryClient()
  const [open, setOpen] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [mapping, setMapping] = useState<Mapping>({})
  const [picked, setPicked] = useState<Record<number, number | null>>({})
  const preview = useMutation<Preview, ApiError, { f: File; m: Mapping }>({
    mutationFn: ({ f, m }) => {
      const form = new FormData()
      form.append('file', f)
      for (const [key, field] of COLUMNS.map(([k, f]) => [k, f] as const)) if (m[key]) form.append(field, m[key]!)
      return upload<Preview>('/api/cash/mkassa-statement/preview', form)
    },
    onSuccess: (p) => {
      setMapping(p.mapping ?? {})
      setPicked(Object.fromEntries((p.rows ?? []).filter((r) => r.result === 'MATCH' && r.appointmentId != null)
        .map((r) => [r.line, r.appointmentId!])))
    },
  })
  const apply = useMutation<Applied, ApiError, Item[]>({
    mutationFn: (items) => unwrap(api.POST('/api/cash/mkassa-statement/apply', { body: { items } })),
    onSuccess: () => {
      for (const key of ['payments', 'appointment', 'appointments', 'report', 'cash-day', 'debts', 'revenue']) {
        void client.invalidateQueries({ queryKey: [key] })
      }
      if (file) preview.mutate({ f: file, m: mapping })
    },
  })

  if (!open) {
    return (
      <section className="card-block mkassa-st" aria-label="Выписка MKassa">
        <button type="button" className="btn" onClick={() => setOpen(true)}>Сверить с выпиской MKassa</button>
        <p className="hint small">Загрузите выписку из MKassa или MBANK Бизнес — Tish найдёт приёмы, которые ждут оплату, и отметит их одной кнопкой.</p>
      </section>
    )
  }
  const choose = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    setFile(f)
    apply.reset()
    preview.mutate({ f, m: {} })
  }
  const p = preview.data
  const rows = p?.rows ?? []
  const byLine = new Map(rows.map((r) => [r.line, r]))
  const items: Item[] = Object.entries(picked).filter(([, id]) => id != null).map(([line, id]) => {
    const r = byLine.get(Number(line))!
    return { operationId: r.operationId, operationAt: r.at, amountSom: r.amountSom, appointmentId: id!, method: r.method }
  }).filter((x) => x.operationId)
  const pick = (line: number, id: number | null) => setPicked((m) => ({ ...m, [line]: id }))

  return (
    <section className="card-block mkassa-st" aria-label="Выписка MKassa">
      <h3>Сверка с выпиской MKassa</h3>
      <p className="hint small">MKassa или MBANK Бизнес → «Выписка» → скачать Excel или CSV за нужные дни. Файл Tish не хранит — запоминает только
        номера операций, чтобы не отметить их дважды.</p>
      <label className="btn mkassa-file">
        {preview.isPending ? <><Spinner />Читаем выписку…</> : file ? 'Другой файл' : 'Выбрать файл выписки'}
        <input type="file" accept=".xlsx,.xls,.csv" onChange={choose} hidden />
      </label>
      {preview.error && <p className="error" role="alert">{Object.values(preview.error.fieldErrors)[0] ?? preview.error.message}</p>}
      {p && !p.mappingComplete && file && (
        <div className="form mkassa-map" role="group" aria-label="Колонки выписки">
          <p className="tone-wait small">Не узнали колонки — выберите один раз, Tish запомнит для этой клиники.</p>
          {COLUMNS.map(([key, , label]) => (
            <label key={key}>{label}
              <select value={mapping[key] ?? ''} onChange={(e) => setMapping((m) => ({ ...m, [key]: e.target.value || undefined }))}>
                <option value="">—</option>
                {(p.columns ?? []).map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
          ))}
          <button type="button" className="btn" disabled={preview.isPending || !mapping.date || !mapping.amount}
            onClick={() => { apply.reset(); preview.mutate({ f: file, m: mapping }) }}>Прочитать снова</button>
        </div>
      )}
      {p?.mappingComplete && rows.length === 0 && <p className="hint">В выписке нет операций.</p>}
      {p?.mappingComplete && GROUPS.map(([result, title, hint]) => {
        const group = rows.filter((r) => r.result === result)
        if (!group.length) return null
        return (
          <div key={result} className={`mkassa-group mkassa-${result.toLowerCase()}`} role="group" aria-label={title}>
            <h4>{title} · {group.length}</h4>
            <p className="hint small">{hint}</p>
            <ul>
              {group.map((r) => <StatementRow key={r.line} r={r} picked={picked[r.line] ?? null} onPick={(id) => pick(r.line, id)} />)}
            </ul>
          </div>
        )
      })}
      {apply.data && (
        <p className="tone-ok" role="status">Отмечено оплат: {apply.data.booked}{apply.data.skipped?.length
          ? ` · не отмечено ${apply.data.skipped.length}: ${apply.data.skipped.map((s) => s.reason).join('; ')}` : ''}</p>
      )}
      {apply.error && <p className="error" role="alert">{apply.error.message}</p>}
      <div className="actions">
        {p?.mappingComplete && <button type="button" className="btn primary" disabled={!items.length || apply.isPending}
          onClick={() => apply.mutate(items)}>{apply.isPending ? <><Spinner />Отмечаем…</> : `Отметить оплат: ${items.length}`}</button>}
        <button type="button" className="btn ghost" onClick={() => { setOpen(false); setFile(null); preview.reset(); apply.reset() }}>Закрыть</button>
      </div>
    </section>
  )
}

function StatementRow({ r, picked, onPick }: { r: Row; picked: number | null; onPick: (id: number | null) => void }) {
  const head = <>
    <span className="num">{r.at ? shortDate(r.at, true) : `строка ${r.line}`}</span>
    <b className="num">{r.amountSom != null ? somText(r.amountSom) : '—'}</b>
    {r.method && <span className="hint">{METHOD_TEXT[r.method] ?? ''}</span>}
  </>
  const candidate = (c: NonNullable<Row['candidates']>[number]) =>
    `${c.startAt ? shortDate(c.startAt, true) : ''} · ${c.doctorName ?? ''} · к оплате ${somText(c.dueSom)}`
  if (r.result === 'MATCH') {
    const c = r.candidates?.find((x) => x.appointmentId === r.appointmentId)
    return (
      <li>
        <label className="check">
          <input type="checkbox" checked={picked != null} onChange={(e) => onPick(e.target.checked ? r.appointmentId! : null)} />
          <span className="mkassa-line">{head}<span className="hint">→ {c ? candidate(c) : 'приём'}</span></span>
        </label>
      </li>
    )
  }
  if (r.result === 'QUESTION') {
    return (
      <li>
        <span className="mkassa-line">{head}</span>
        <select aria-label={`Приём для оплаты ${r.amountSom ?? ''} сом`} value={picked ?? ''} onChange={(e) => onPick(e.target.value ? Number(e.target.value) : null)}>
          <option value="">Не отмечать</option>
          {(r.candidates ?? []).map((c) => <option key={c.appointmentId} value={c.appointmentId}>{candidate(c)}</option>)}
        </select>
      </li>
    )
  }
  return <li><span className="mkassa-line">{head}{r.reason && <span className="hint">{r.reason}</span>}</span></li>
}
