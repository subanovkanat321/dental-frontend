import { useMe } from '../api/me'
import { missedCallText, selfBookingUrl, whatsappFollowUpText } from '../lib/texts'
import { WHATSAPP_MISSED, type Lead } from './leadsApi'

/** Название и самозапись клиники для «Написать»: из /api/patient/me, без лишних запросов. */
export function useClinicForMessages(): { clinic: string | null; bookingUrl: string | null } {
  const c = useMe().data?.clinic
  return { clinic: c?.brandName || c?.name || null, bookingUrl: selfBookingUrl(c?.code) }
}

/** Готовый текст «Написать» у обращения из WhatsApp: пропущенный звонок — с ссылкой на самозапись, остальное — «чем помочь?». */
export function writeText(lead: Pick<Lead, 'wish'>, clinic: string | null, bookingUrl: string | null): string {
  return lead.wish === WHATSAPP_MISSED ? missedCallText(clinic, bookingUrl) : whatsappFollowUpText(clinic)
}
