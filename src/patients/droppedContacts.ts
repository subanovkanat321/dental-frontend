import type { Schemas } from '../api/client'
import { openLink } from '../lib/telegram'
import { whatsappUrl } from '../lib/texts'
import { talkItems, type ContactItem } from '../schedule/contactItems'
import { continueText } from './dropped'

type Row = Schemas['PlanStatesDropped']

/**
 * «📞 Связаться ▾» у пациента с планом лечения — «Бросили лечение» и этап воронки планов в «Аналитике»: звонок и
 * WhatsApp, плюс WhatsApp с готовым вежливым текстом «продолжить лечение» (номер представителя, если есть).
 */
export function planContacts(r: Row, clinic?: string): ContactItem[] {
  const talk = talkItems({ phone: r.contactPhone }, { whatsapp: false })
  const phone = r.contactPhone
  return [...talk, ...(phone ? [{
    label: 'WhatsApp: продолжить лечение', group: 'contact' as const, icon: 'whatsapp', hint: 'готовый вежливый текст',
    onSelect: () => openLink(whatsappUrl(phone, continueText(r, clinic))),
  }] : [])]
}
