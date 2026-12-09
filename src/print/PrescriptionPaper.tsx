import type { Schemas } from '../api/client'
import { docDate } from './paper'

type Line = Schemas['VisitPrescriptionsItem']

/**
 * Лист «Назначения» (V369) — внутри PrintSheet: шапка клиники с логотипом, пациент, дата приёма, таблица и подпись врача.
 * Дозы и дни — как написал врач; фронт ничего не досчитывает.
 */
export function PrescriptionPaper({ patient, startAt, doctor, items }: {
  patient?: string
  startAt: string
  doctor?: string
  items: Line[]
}) {
  return (
    <>
      <h1>Назначения</h1>
      <dl>
        {patient && <><dt>Пациент</dt><dd>{patient}</dd></>}
        <dt>Приём</dt><dd>{docDate(startAt)}</dd>
      </dl>
      <table className="rx-table">
        <thead>
          <tr><th>№</th><th>Препарат</th><th>Доза</th><th>Как принимать</th><th>Дней</th></tr>
        </thead>
        <tbody>
          {items.map((i, k) => (
            <tr key={k}><td>{k + 1}</td><td>{i.drug}</td><td>{i.dose ?? ''}</td><td>{i.how ?? ''}</td><td>{i.days ?? ''}</td></tr>
          ))}
        </tbody>
      </table>
      <div className="doc-signs">
        <span>Врач{doctor ? `: ${doctor}` : ''}</span>
        <span>Подпись ____________</span>
      </div>
    </>
  )
}
