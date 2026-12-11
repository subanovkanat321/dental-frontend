import type { Schemas } from '../api/client'

/** Счётчик месяца без сообщений (V440 бэкенда) — для моков «Настроек → WhatsApp». */
export const NO_WA_COST: Schemas['WhatsAppAdminCostView'] = {
  total: 0, utility: 0, marketing: 0, authentication: 0, som: 0, delivered: false, lines: [], marketingSom: 5,
}

/** Поля режима номеров (V440): один номер клиники, он подключён, если connected. */
export function clinicMode(connected: boolean): Pick<Schemas['WhatsAppAdminClinicView'], 'mode' | 'clinicNumber' | 'doctors' | 'cost'> {
  return { mode: 'CLINIC', clinicNumber: connected, doctors: [], cost: NO_WA_COST }
}
