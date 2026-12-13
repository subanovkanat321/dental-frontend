/**
 * Врач, выбранный в «Пациентах» (фильтр «Чьи пациенты»), — для подраздела, который открыла карточка сводки
 * («с планом, не записались», «можно попросить оценку»): подраздел открывается сразу с этим врачом, а не по всей клинике.
 * Только id врача и время — живёт несколько секунд, пока подраздел строится (не потребляется при чтении:
 * StrictMode зовёт начальное значение useState дважды).
 */
let preset: { doctorId: number; at: number } | null = null

export function setDoctorPreset(doctorId: number | null): void {
  preset = doctorId == null ? null : { doctorId, at: Date.now() }
}

/** id врача, если его выбрали только что (5 с), иначе undefined. */
export function doctorPreset(now = Date.now()): number | undefined {
  return preset && now - preset.at < 5_000 ? preset.doctorId : undefined
}
