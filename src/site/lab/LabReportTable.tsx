import { Fragment, useEffect, useState, type ReactNode } from 'react'

import { Select } from '../../layout/Select'
import { getJson } from '../web'
import { useLab } from './labContext'
import { change, reportText } from './labReportTexts'
import { LabCard } from './LabUi'

const ROWS = 10

/** text — слева и без сортировки по величине; bar — полоска доли под числом и разница с прошлым периодом. */
export type ReportColumn<R> = { head: string; value: (row: R) => number | string | null; show?: (row: R) => ReactNode; bar?: (row: R) => { now: number; before: number } }

/**
 * Таблица отчёта: нажали на заголовок — отсортировалась, на строку — раскрылась (подробности грузятся тогда же). Сортировка живёт
 * только на экране: в Excel свой порядок. На телефоне строка — блок: имя с суммой и под ними остальные числа с подписями,
 * заголовков нет, поэтому сортировка — списком.
 */
export function ReportTable<R, D>({ title, name, columns, rows, rowKey, detail }: {
  title: string
  /** Первый столбец: он же кнопка раскрытия */
  name: { head: string; text: (row: R) => string; badge?: (row: R) => ReactNode }
  columns: ReportColumn<R>[]
  rows: R[]
  rowKey: (row: R) => string
  detail?: { path: (row: R) => string; render: (data: D, row: R) => ReactNode }
}) {
  const { lang } = useLab()
  const t = reportText(lang)
  const [all, setAll] = useState(false)
  const [sort, setSort] = useState<{ column: number; up: boolean } | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  if (rows.length === 0) return null
  const max = Math.max(1, ...columns.flatMap((c) => c.bar ? rows.map((r) => c.bar!(r).now) : []))
  // −1 — имя. Пустое («—») — всегда в конце, в какую сторону ни сортируй
  const of = (r: R, column: number) => column < 0 ? name.text(r) : columns[column]!.value(r)
  const sorted = !sort ? rows : [...rows].sort((x, y) => {
    const a = of(x, sort.column), b = of(y, sort.column)
    if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1
    return (typeof a === 'string' || typeof b === 'string' ? String(a).localeCompare(String(b), 'ru') : a - b) * (sort.up ? 1 : -1)
  })
  const press = (column: number) => setSort((s) => s?.column === column ? { column, up: !s.up } : { column, up: column < 0 })
  const heads = [name.head, ...columns.map((c) => c.head)]
  const wide = columns.length > 2
  return (
    <LabCard title={title} count={rows.length}>
      {wide && rows.length > 1 && <div className="field lab-sortby"><span>{t('sortBy')}</span>
        <Select aria-label={`${title}: ${t('sortBy')}`} locale={lang} value={sort?.column ?? 0} onChange={(e) => setSort({ column: Number(e.target.value), up: Number(e.target.value) < 0 })}>
          {heads.map((h, i) => <option key={h} value={i - 1}>{h}</option>)}
        </Select></div>}
      <div className="lab-tablewrap" tabIndex={0} role="region" aria-label={`${title}: ${heads.join(', ')}`}>
        <table className={`lab-table is-report${wide ? ' is-stack' : ''}`}>
          <thead><tr>{heads.map((h, i) => {
            const on = sort?.column === i - 1
            return <th key={h} scope="col" aria-sort={on ? sort!.up ? 'ascending' : 'descending' : undefined}>
              <button type="button" className="lab-sort" onClick={() => press(i - 1)}>{h}<i aria-hidden="true">{on ? sort!.up ? '↑' : '↓' : '↕'}</i></button>
            </th>
          })}</tr></thead>
          <tbody>{(all ? sorted : sorted.slice(0, ROWS)).map((r) => {
            const key = rowKey(r), shown = open === key
            return <Fragment key={key}>
              <tr>
                <th scope="row">{detail
                  ? <button type="button" className="lab-row-open" aria-expanded={shown} onClick={() => setOpen(shown ? null : key)}><i aria-hidden="true">›</i><span>{name.text(r)}{name.badge?.(r)}</span></button>
                  : <>{name.text(r)}{name.badge?.(r)}</>}</th>
                {columns.map((c, i) => {
                  const value = c.show ? c.show(r) : c.value(r)
                  const bar = c.bar?.(r)
                  return <td key={i} data-label={c.head.replace(/, сом$/, '')} className={bar ? 'is-main' : value === '—' || value == null ? 'is-none' : undefined}>{bar ? <><span className="lab-report-sum">{value ?? '—'}<Change now={bar.now} before={bar.before} /></span><span className="lab-report-bar" aria-hidden="true"><i style={{ width: `${Math.round(bar.now / max * 100)}%` }} /></span></> : value ?? '—'}</td>
                })}
              </tr>
              {shown && detail && <tr className="lab-report-detail"><td colSpan={heads.length}><Detail<D> path={detail.path(r)}>{(d) => detail.render(d, r)}</Detail></td></tr>}
            </Fragment>
          })}</tbody>
        </table>
      </div>
      {!all && rows.length > ROWS && <button type="button" className="lab-more" onClick={() => setAll(true)}>{t('more', { n: rows.length })}</button>}
    </LabCard>
  )
}

/** «+20 %» к прошлому периоду; раньше не было — «новое». Знак — словами и стрелкой, не только цветом. */
export function Change({ now, before }: { now: number; before: number }) {
  const { lang } = useLab()
  const t = reportText(lang)
  const c = change(now, before)
  if (c === null) return null
  return <small className={`lab-change ${c === 'new' ? 'is-new' : c > 0 ? 'is-up' : 'is-down'}`}>{c === 'new' ? t('fresh') : `${c > 0 ? '↑' : '↓'} ${Math.abs(c)} %`}</small>
}

function Detail<D>({ path, children }: { path: string; children: (data: D) => ReactNode }) {
  const { tr } = useLab()
  const [answer, setAnswer] = useState<{ path: string; data: D | null } | null>(null)
  useEffect(() => {
    let live = true
    void getJson<D>(path).then((r) => { if (live) setAnswer({ path, data: r.data }) })
    return () => { live = false }
  }, [path])
  if (answer?.path !== path) return <p className="hint small" role="status">{tr('loading')}</p>
  return answer.data ? <>{children(answer.data)}</> : <p className="error small" role="alert">{tr('noData')}</p>
}
