import { useState, type FormEvent } from 'react'

import { PhoneInput } from '../clinic/PhoneInput'
import { phoneFromInput } from '../clinic/phone'
import { Spinner } from '../layout/Loading'
import { openLink } from '../lib/telegram'
import { formatPhone } from '../lib/time'
import { whatsappUrl } from '../lib/texts'
import { useMissedWhatsApp, type Lead } from './leadsApi'
import { useClinicForMessages, writeText } from './whatsappLeadText'

/**
 * «Написать» — WhatsApp с номером и готовым текстом (wa.me на телефоне, api.whatsapp.com на компьютере). Номер уходит только
 * в WhatsApp: ни в адрес CRM, ни на сервер.
 */
export function WriteButton({ lead, who }: { lead: Pick<Lead, 'phone' | 'wish'>; who: string }) {
  const { clinic, bookingUrl } = useClinicForMessages()
  if (!lead.phone) return null
  return (
    <button type="button" className="btn small" aria-label={`Написать в WhatsApp: ${who}`}
      onClick={() => openLink(whatsappUrl(lead.phone!, writeText(lead, clinic, bookingUrl)))}>Написать</button>
  )
}

/**
 * «📞 Пропущенный в WhatsApp» (2026-12-07): звонки в WhatsApp при coexistence Tish не видит (Meta их не присылает), поэтому
 * одна кнопка — вставили номер, Tish нашёл пациента (или «новый») и завёл обращение «Перезвонить: сейчас», в строке —
 * «Написать» с готовым текстом и ссылкой на самозапись.
 */
export function MissedWhatsApp() {
  const [open, setOpen] = useState(false)
  const [phone, setPhone] = useState('')
  const missed = useMissedWhatsApp()
  const done = missed.data
  const submit = (e: FormEvent) => {
    e.preventDefault()
    missed.mutate(phoneFromInput(phone), { onSuccess: () => setPhone('') })
  }
  if (!open) {
    return (
      <div className="missed-wa">
        <button type="button" className="btn" onClick={() => { missed.reset(); setOpen(true) }}>📞 Пропущенный в WhatsApp</button>
      </div>
    )
  }
  return (
    <form className="missed-wa form" aria-label="Пропущенный в WhatsApp" onSubmit={submit}>
      <label className="field"><span>Номер, который звонил в WhatsApp</span>
        <PhoneInput label="Номер, который звонил" value={phone} autoFocus onChange={(v) => { setPhone(v); missed.reset() }} /></label>
      {missed.error && <p className="error" role="alert">{missed.error.message}</p>}
      {done && (
        <div className="missed-wa-done" role="status">
          <span><strong>{done.patientName ?? 'Новый'}</strong>{done.phone ? ` · ${formatPhone(done.phone)}` : ''} — в списке «Перезвонить» ✓</span>
          <WriteButton lead={done} who={done.patientName ?? formatPhone(done.phone ?? '')} />
        </div>
      )}
      <div className="actions">
        <button type="submit" className="btn primary" disabled={!phone.trim() || missed.isPending}>
          {missed.isPending ? <><Spinner />Добавляем…</> : 'В «Перезвонить»'}</button>
        <button type="button" className="btn ghost" onClick={() => { setOpen(false); setPhone(''); missed.reset() }}>Закрыть</button>
      </div>
      <p className="hint small">Вставьте номер из WhatsApp (+996…, 0555…) — Tish найдёт пациента или отметит «новый» и поставит «перезвонить сейчас».</p>
    </form>
  )
}
