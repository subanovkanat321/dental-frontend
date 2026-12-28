/**
 * Как врач платит технику: одни — сразу, другие — раз в месяц. Последний ответ в форме («Уже заплатили» или «Заплатим потом»)
 * подставляется в следующий раз — иначе второй половине врачей пришлось бы каждый раз исправлять, а забыли бы — лишний расход.
 * Только на этом устройстве и по номеру врача: ни пациента, ни суммы здесь нет.
 */
const KEY = 'crm.lab.paidNow'

function load(): Record<string, boolean> {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}) as Record<string, boolean>
  } catch {
    return {}
  }
}

export const paidLast = (doctorId: number | ''): boolean | undefined => load()[doctorId]

export function rememberPaid(doctorId: number | '', paid: boolean) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...load(), [doctorId]: paid }))
  } catch { /* нет хранилища — спросим как в первый раз */ }
}
