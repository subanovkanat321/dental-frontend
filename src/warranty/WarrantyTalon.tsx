import { todayIn } from '../lib/time'
import { PrintSheet } from '../print/PrintSheet'
import type { Warranty } from './api'
import { dayText, termText } from './text'

/**
 * «🖨 Талон» в блоке «Гарантии»: лист для печати с шапкой клиники (PrintSheet — как выписка и квитанция) — пациент,
 * его действующие гарантии таблицей и место для подписей. Лист открывается поверх карточки: в адресе нет ни имени, ни id.
 */
export function WarrantyTalon({ patientName, warranties, onClose }: { patientName: string; warranties: Warranty[]; onClose: () => void }) {
  return (
    <PrintSheet title="Гарантийный талон" onClose={onClose}>
      {() => <WarrantyTalonPaper patientName={patientName} warranties={warranties} />}
    </PrintSheet>
  )
}

/**
 * Сам лист. Условия гарантии у каждой клиники свои, поэтому здесь только факты: что сделано, когда, кем и до какого
 * числа гарантия; про условия — одна нейтральная строка со ссылкой на договор и правила клиники.
 */
export function WarrantyTalonPaper({ patientName, warranties }: { patientName: string; warranties: Warranty[] }) {
  return (
    <>
      <h1>Гарантийный талон</h1>
      <dl>
        <dt>Пациент</dt><dd>{patientName}</dd>
        <dt>Дата выдачи</dt><dd>{dayText(todayIn())}</dd>
      </dl>
      <table className="talon-table">
        <thead>
          <tr><th>Работа</th><th>Зуб</th><th>Выполнена</th><th>Врач</th><th>Гарантия</th><th>Действует до</th></tr>
        </thead>
        <tbody>
          {warranties.map((w) => (
            <tr key={w.id}>
              <td>{w.serviceName}</td>
              <td className="nowrap">{w.tooth ?? '—'}</td>
              <td className="nowrap">{dayText(w.startsOn)}</td>
              <td>{w.doctorName ?? '—'}</td>
              <td className="nowrap">{termText(w.months)}</td>
              <td className="nowrap"><b>{dayText(w.endsOn)}</b></td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="talon-terms">При обращении по гарантии возьмите талон с собой. Условия гарантии — по договору на оказание услуг и правилам клиники.</p>
      <div className="doc-signs">
        <span>Врач ______________</span>
        <span>Пациент ______________</span>
      </div>
    </>
  )
}
