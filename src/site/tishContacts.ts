import { useEffect, useState } from 'react'

import { localPhone, TISH_INSTAGRAM, TISH_PHONE, TISH_TELEGRAM, TISH_WHATSAPP, tgHandle, tishWhatsapp } from '../lib/brand'
import { getJson, type Links } from './web'

/**
 * Связь с Tish — из «Сведений о платформе» (GET /web/links), как на главной: поменяли номер в «Платформе» — он и на
 * страницах-рассказах (до 2026-12-14 номера были вшиты в /about). Пусто или сервер не ответил — адреса по умолчанию (lib/brand.ts).
 * waText — готовое первое сообщение в WhatsApp; whatsappWith — ссылка на тот же номер с другим первым сообщением
 * (блок «Переезд» на /about: «хочу перенести пациентов» вместо общего «хочу узнать»).
 */
export function useTishContacts(waText: string) {
  const [links, setLinks] = useState<Links>({})
  useEffect(() => {
    void getJson<Links>('/web/links').then(({ data }) => setLinks(data ?? {}))
  }, [])
  const wa = (links.supportWhatsapp || TISH_WHATSAPP).replace(/\D/g, '')
  const phone = (links.supportPhones?.[0] || links.supportPhone || TISH_PHONE).replace(/\D/g, '')
  const telegram = links.supportUrl && tgHandle(links.supportUrl) ? links.supportUrl : TISH_TELEGRAM
  return {
    instagram: TISH_INSTAGRAM,
    telegram,
    telegramName: tgHandle(telegram) ?? '@veratti_16',
    whatsapp: tishWhatsapp(waText, wa),
    whatsappWith: (text: string) => tishWhatsapp(text, wa),
    whatsappNumber: localPhone(wa),
    phone: `tel:+${phone}`,
    phoneNumber: localPhone(phone),
  }
}
