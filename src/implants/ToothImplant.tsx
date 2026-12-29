import { usePatientImplants } from './api'
import { ImplantState } from './ImplantCard'
import { implantLine } from './text'

/**
 * В карточке зуба медкарты — какой там имплант: «Osstem TSIII · Ø 4,5 × 10 мм · партия FTS21K114». Записи нет — строки нет:
 * записать предлагает блок «Импланты» под картой.
 */
export function ToothImplant({ patientId, number }: { patientId: number; number: number }) {
  const i = usePatientImplants(patientId).data?.implants.find((x) => x.tooth === number && x.stage !== 'REMOVED')
  if (!i) return null
  return (
    <p className="tooth-implant">
      <b>{implantLine(i)}</b>{i.lot && <span className="hint">партия {i.lot}</span>}<ImplantState implant={i} />
    </p>
  )
}
