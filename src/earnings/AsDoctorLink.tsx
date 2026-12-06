import { openDoctorEarnings } from '../lib/route'

/**
 * «Как видит врач» у строки врача в «Зарплате» и «Итоге месяца по врачам» (руководитель): открывает экран врача в
 * «Зарплате». В адресе — только номер врача (#/cash/salary/12), без имени; новой записью — «Назад» вернёт.
 */
export function AsDoctorLink({ doctorId }: { doctorId: number }) {
  return (
    <button type="button" className="link small as-doctor-link" onClick={() => openDoctorEarnings(doctorId)}>Как видит врач</button>
  )
}
