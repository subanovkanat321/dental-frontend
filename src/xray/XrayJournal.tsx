import { useState } from 'react'

import { EmptyState } from '../layout/EmptyState'
import { Loading } from '../layout/Loading'
import { MonthPicker } from '../layout/MonthPicker'
import { plural } from '../lib/plural'
import { rowOpen } from '../lib/rowClick'
import { monthRange, todayIn } from '../lib/time'
import { canPrint } from '../print/paper'
import { PrintSheet } from '../print/PrintSheet'
import { dayText } from '../warranty/text'
import { useXrayJournal, type JournalRow } from './api'
import { doseText, kindText } from './text'
import './xray.css'

/**
 * «Пациенты → Рентген»: то же, что бумажная тетрадь, — по порядку дней, за месяц или с начала года, с печатью для
 * проверки. Записывают снимки в медкарте пациента, здесь только смотрят.
 */
export function XrayJournal({ onOpen }: { onOpen: (patientId: number) => void }) {
  const today = todayIn()
  const [kind, setKind] = useState<'month' | 'year'>('month')
  const [month, setMonth] = useState(today.slice(0, 7))
  const [print, setPrint] = useState(false)
  const { from, to } = kind === 'month' ? monthRange(month) : { from: `${today.slice(0, 4)}-01-01`, to: today }
  const journal = useXrayJournal(from, to)
  const rows = journal.data ?? []
  const shots = rows.reduce((sum, r) => sum + r.exam.shots, 0)
  const patients = new Set(rows.map((r) => r.patientId)).size
  return (
    <section className="card-block xray-journal" aria-label="Журнал рентгена">
      <div className="xray-journal-tools">
        <div className="segments" role="group" aria-label="Период">
          <button type="button" aria-pressed={kind === 'month'} onClick={() => setKind('month')}>Месяц</button>
          <button type="button" aria-pressed={kind === 'year'} onClick={() => setKind('year')}>С начала года</button>
        </div>
        {kind === 'month' && <MonthPicker label="Месяц журнала" value={month} max={today.slice(0, 7)} onChange={setMonth} />}
        {rows.length > 0 && canPrint() && <button type="button" className="btn" onClick={() => setPrint(true)}>🖨 Печать</button>}
      </div>
      {journal.isPending ? <Loading />
        : journal.error ? <p className="error" role="alert">{journal.error.message}</p>
          : rows.length === 0 ? (
            <EmptyState title="За этот период снимков в журнале нет">Загрузите рентген в медкарту или отметьте снимок в услугах приёма — запись появится сама.</EmptyState>
          ) : (
            <>
              <p className="hint">{shots} {plural(shots, 'снимок', 'снимка', 'снимков')} · {patients} {plural(patients, 'пациент', 'пациента', 'пациентов')}</p>
              <JournalTable rows={rows} onOpen={onOpen} />
            </>
          )}
      {print && (
        <PrintSheet title="Журнал рентгена" onClose={() => setPrint(false)}>
          {() => <XrayPaper rows={rows} from={from} to={to} />}
        </PrintSheet>
      )}
    </section>
  )
}

function JournalTable({ rows, onOpen }: { rows: JournalRow[]; onOpen: (patientId: number) => void }) {
  return (
    <table className="table" aria-label="Записи журнала рентгена">
      <thead>
        <tr><th>Пациент</th><th>Дата</th><th>Снимок</th><th>Что снимали</th><th className="r">Снимков</th><th className="r">Доза</th><th>Аппарат</th><th>Записал</th></tr>
      </thead>
      <tbody>
        {rows.map(({ patientId, patientName, exam: e }) => (
          <tr key={e.id} {...rowOpen(() => onOpen(patientId))}>
            <td><button type="button" className="row-link" onClick={() => onOpen(patientId)}>{patientName}</button></td>
            <td className="nowrap num" data-label="Дата">{dayText(e.doneOn)}</td>
            <td data-label="Снимок">{kindText(e.kind)}</td>
            <td data-label="Что снимали">{e.area || '—'}</td>
            <td className="r num" data-label="Снимков">{e.shots}</td>
            <td className="r nowrap num" data-label="Доза">{doseText(e.totalUsv, e.estimated)}</td>
            <td data-label="Аппарат">{e.device || '—'}</td>
            <td className="hint" data-label="Записал">{e.createdName}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** Лист для проверки: графы бумажного журнала и место для подписи. */
export function XrayPaper({ rows, from, to }: { rows: JournalRow[]; from: string; to: string }) {
  return (
    <>
      <h1>Журнал рентгеновских исследований</h1>
      <p>За период {dayText(from)} — {dayText(to)}</p>
      <div className="xray-paper-scroll"><table className="xray-paper">
        <thead>
          <tr><th>№</th><th>Дата</th><th>Пациент</th><th>Исследование</th><th>Сн.</th><th>Доза, мкЗв</th><th>Аппарат</th><th>Записал</th></tr>
        </thead>
        <tbody>
          {rows.map(({ patientName, birthDate, exam: e }, i) => (
            <tr key={e.id}>
              <td>{i + 1}</td>
              <td className="nowrap">{dayText(e.doneOn)}</td>
              <td>{patientName}{birthDate ? <small>, {dayText(birthDate)}</small> : null}</td>
              <td>{[kindText(e.kind), e.area].filter(Boolean).join(', ')}{e.note ? <small> — {e.note}</small> : null}</td>
              <td>{e.shots}</td>
              <td className="nowrap">{doseText(e.totalUsv, e.estimated).replace(' мкЗв', '')}</td>
              <td>{e.device || '—'}</td>
              <td>{e.createdName}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
      {rows.some((r) => r.exam.estimated) && <p className="xray-paper-note">«≈» — доза примерная, по справочным данным для цифровых аппаратов.</p>}
      <div className="doc-signs"><span>Ответственный ______________</span></div>
    </>
  )
}
