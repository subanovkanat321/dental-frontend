import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'

import type { ApiError } from '../api/client'
import { directoryImport, IMPORT_COLUMNS, KIND_LABEL, useDirectoryImport, type ImportReport } from '../citydir/api'
import { FilePicker } from '../layout/FilePicker'
import { Select } from '../layout/Select'
import { CITIES } from '../lib/clinicSearch'
import { plural } from '../lib/plural'

type Row = ImportReport['rows'][number]

/**
 * «Загрузить список» в «Платформа → Справочник»: вставить таблицу из 2ГИС (Excel, Google-таблица) или выбрать .csv/.xlsx →
 * «Проверить»: сколько новых, сколько уже есть (дополним точками или пропустим), ошибки с номерами строк → «Добавить N».
 * Строки с одним названием и городом — одна запись с точками. Разбор и проверки — на сервере (DirectoryImport).
 */
export function DirectoryImportForm({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [city, setCity] = useState('Бишкек')
  const form = () => {
    const body = new FormData()
    if (file) body.append('file', file)
    else body.append('text', text)
    body.append('city', city)
    return body
  }
  const preview = useMutation<ImportReport, ApiError>({ mutationFn: () => directoryImport(form(), false) })
  const apply = useDirectoryImport()
  const changed = () => {
    preview.reset()
    apply.reset()
  }
  const r = preview.data
  const done = apply.data
  const error = preview.error ?? apply.error
  const toAdd = r ? r.fresh + r.merged : 0
  return (
    <div className="sub-form form dir-import" role="group" aria-label="Загрузить список">
      <strong>Загрузить список</strong>
      <p className="hint">Первая строка — заголовки, порядок любой: <b>{IMPORT_COLUMNS}</b>. Строка — одна точка; точки с одним названием
        и городом станут одной записью с филиалами. Тип — «Лаборатория», «Материалы», «Инструменты» (можно через запятую), доставка и
        опт — да/нет. Кто уже есть в справочнике, не задвоится: новые адреса добавим точками.</p>
      <label className="field"><span>Список</span>
        <textarea value={text} rows={6} disabled={Boolean(file)} placeholder={'Название\tТип\tТелефон\tАдрес\tГород\n…'}
          onChange={(e) => { setText(e.target.value); changed() }} /></label>
      <FilePicker label="Или файл .xlsx / .csv" button="Выбрать файл (.xlsx, .csv)" accept=".xlsx,.csv,.txt" file={file}
        onChange={(f) => { setFile(f ?? null); changed() }} onClear={() => { setFile(null); changed() }} />
      <label className="field"><span>Город, если нет колонки «Город»</span>
        <Select value={city} onChange={(e) => { setCity(e.target.value); changed() }}>
          {CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </Select></label>
      {error && <p className="error" role="alert">{Object.values(error.fieldErrors)[0] ?? error.message}</p>}
      {done ? (
        <p className="tone-ok" role="status">Добавлено записей: {done.fresh}{done.merged ? `, дополнено точками: ${done.merged}` : ''}.
          {done.existing ? ` Уже были — пропустили: ${done.existing}.` : ''}{done.errors ? ` С ошибками — не добавили: ${done.errors}.` : ''}</p>
      ) : r ? <Preview report={r} /> : null}
      <div className="actions">
        {!done && (r && toAdd > 0
          ? <button type="button" className="btn primary" disabled={apply.isPending} onClick={() => apply.mutate(form())}>
              Добавить {r.fresh}{r.merged ? ` и дополнить ${r.merged}` : ''}</button>
          : <button type="button" className="btn primary" disabled={preview.isPending || (!file && !text.trim())} onClick={() => preview.mutate()}>Проверить</button>)}
        <button type="button" className="btn ghost" onClick={onClose}>{done ? 'Закрыть' : 'Отмена'}</button>
      </div>
    </div>
  )
}

function Preview({ report: r }: { report: ImportReport }) {
  // Ошибки — первыми: их поправить в таблице, остальное просто добавится
  const rows = [...r.rows].sort((a, b) => Number(b.status === 'ERROR') - Number(a.status === 'ERROR'))
  return (
    <>
      <p className="stats" aria-label="Итог проверки">
        <span className="chip small s-ok">Новых: <b className="num">{r.fresh}</b></span>
        {r.merged > 0 && <span className="chip small s-ok">дополним точками: <b className="num">{r.merged}</b></span>}
        {r.existing > 0 && <span className="chip small s-quiet">уже есть — пропустим: <b className="num">{r.existing}</b></span>}
        {r.errors > 0 && <span className="chip small s-bad">с ошибкой: <b className="num">{r.errors}</b></span>}
      </p>
      {r.errors > 0 && r.fresh + r.merged > 0 && <p className="hint">Строки с ошибкой загрузке не мешают: добавим остальные, а эти можно поправить и загрузить потом.</p>}
      {r.fresh + r.merged === 0 && <p className="hint">Нового нет — добавлять нечего.</p>}
      <table className="table" aria-label="Проверка списка">
        <thead><tr><th className="r">Строка</th><th>Запись</th><th>Итог</th></tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.lines.join(',')}>
              <td className="r num">{row.lines.join(', ')}</td>
              <td>{row.name || '—'}<span className="hint"> · {[row.city, row.kinds.map((k) => KIND_LABEL[k]).join(', ')].filter(Boolean).join(' · ')}</span></td>
              <td className={row.status === 'NEW' || row.status === 'MERGE' ? 'tone-ok' : row.status === 'ERROR' ? 'tone-bad' : 'hint'}>{outcome(row)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

function outcome(row: Row): string {
  switch (row.status) {
    case 'NEW': return row.branches > 1 ? `Добавим · ${row.branches} ${plural(row.branches, 'точка', 'точки', 'точек')}` : 'Добавим'
    case 'MERGE': return `Уже есть — добавим ${row.branches} ${plural(row.branches, 'точку', 'точки', 'точек')}`
    case 'EXISTS': return 'Уже есть — пропустим'
    default: return row.message ?? 'Ошибка'
  }
}
