import { somText } from '../lib/time'
import { useCashback } from '../schedule/cashback'

/**
 * «🎁 Бонусы: X» в шапке карточки пациента (V288): только когда бонусы клиники включены и на счёте что-то есть. Списывают
 * в оплате приёма («🎁 Бонусы: X · Списать»); здесь — чтобы регистратура видела остаток сразу, ещё до оплаты.
 */
export function BonusBalance({ patientId }: { patientId: number }) {
  const account = useCashback(patientId, true)
  const a = account.data
  if (!a?.enabled || a.balanceSom <= 0) return null
  return (
    <p className="patient-money-line num patient-bonus" title={`Списать — в оплате приёма, до ${a.spendPercent} % счёта`}>
      🎁 Бонусы: <strong>{somText(a.balanceSom)}</strong> <span className="hint">· списать до {a.spendPercent} % счёта</span>
    </p>
  )
}
