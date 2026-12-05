import { openDoctorEarnings } from '../lib/route'

/**
 * «Как видит врач» у строки врача в «Зарплате» и «Итоге месяца по врачам» (руководитель): открывает «Касса → Заработок
 * врачей» на этом враче. В адресе — только номер врача (#/cash/earnings/12), без имени; новой записью — «Назад» вернёт.
 */
export function AsDoctorLink({ doctorId }: { doctorId: number }) {
  return (
    <button type="button" className="link small as-doctor-link" onClick={() => openDoctorEarnings(doctorId)}>👁 Как видит врач</button>
  )
}
