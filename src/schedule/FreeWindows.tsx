import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { useSettings } from '../api/settings'
import { contactPhone } from '../lib/guardian'
import { freeSlotText, whatsappUrl } from '../lib/texts'
import { openLink } from '../lib/telegram'
import { sendsItself, useClinicWhatsApp } from '../lib/whatsapp'
import { plural } from '../lib/plural'
import { shortDate, timeOf } from '../lib/time'
import { fitsText, useFreeWindows, waitingCount, windowTitle, WINDOWS_KEY, type FreeWindow } from './windowsModel'

type Match = Schemas['WaitlistWindowsMatch']
type Offered = Schemas['WaitlistOffersOffered']

/** Одно окно: заголовок и пациенты с «Предложить: В бот / WhatsApp». Тоже — в карточке отменённого приёма. */
export function WindowCard({ w, doctorName, onBook, collapsed = false, onToggle }: {
  w: FreeWindow
  doctorName: (id: number) => string
  onBook?: () => void
  /** Свёрнуто строкой: время, врач, сколько подходят — нажать, чтобы раскрыть */
  collapsed?: boolean
  onToggle?: () => void
}) {
  if (onToggle && collapsed) {
    return (
      <section className="fw-window folded" aria-label={windowTitle(w)}>
        <button type="button" className="fw-fold" aria-expanded={false} onClick={onToggle}>
          <span className="fw-window-head">
            <strong className="num">{windowTitle(w)}</strong>
            {/* Коротко — одной строкой: «Айгерим Т. · подходят 3» */}
            <span className="hint small">{doctorName(w.doctorId)} · {waitingCount(w) ? `${plural(waitingCount(w), 'подходит', 'подходят', 'подходят')} ${waitingCount(w)}` : 'все отказались'}</span>
          </span>
          <span className="fw-fold-caret" aria-hidden="true">›</span>
        </button>
      </section>
    )
  }
  return (
    <section className="fw-window" aria-label={windowTitle(w)}>
      {onToggle && <button type="button" className="link fw-unfold" aria-expanded onClick={onToggle}>Свернуть</button>}
      {/* «Записать на 14:00» — сразу в шапке окна (раньше — ссылкой в самом низу, после всех пациентов) */}
      <div className="fw-window-top">
        <span className="fw-window-head">
          <strong className="num">{windowTitle(w)}</strong>
          <span className="hint small">{doctorName(w.doctorId)} · {waitingCount(w) ? fitsText(waitingCount(w)) : 'все из листа отказались'}</span>
        </span>
        {onBook && <button type="button" className="btn small fw-book" onClick={onBook}>Записать на {timeOf(w.start)}</button>}
      </div>
      <ul className="fw-list">
        {w.matches.map((m) => <MatchRow key={m.entryId} m={m} doctorId={w.doctorId} />)}
      </ul>
    </section>
  )
}

function MatchRow({ m, doctorId }: { m: Match; doctorId: number }) {
  const client = useQueryClient()
  const settings = useSettings()
  // WhatsApp клиники подключён и «Лист ожидания» включён — Tish предложит сам с номера клиники (ADR 0013 бэкенда, дополнение)
  const wa = useClinicWhatsApp()
  const itself = sendsItself(wa.data, 'WAITLIST')
  const [done, setDone] = useState<'TELEGRAM' | 'WHATSAPP' | 'WHATSAPP_AUTO' | null>(null)
  const manualText = () => freeSlotText(m.patient.fullName, m.startAt, settings.data?.clinicSignature)
  const offer = useMutation<Offered, ApiError, 'TELEGRAM' | 'WHATSAPP'>({
    mutationFn: (channel) => unwrap(api.POST('/api/waitlist/{id}/offer', { params: { path: { id: m.entryId } }, body: { doctorId, startAt: m.startAt, channel } })),
    onSuccess: (r, channel) => {
      if (channel === 'WHATSAPP' && itself && !r?.whatsappAuto) {
        // Сам не смог (нет номера, окно и шаблон) — как раньше, WhatsApp сотрудника
        openLink(whatsappUrl(contactPhone(m.patient) ?? '', manualText()))
      }
      setDone(channel === 'WHATSAPP' && r?.whatsappAuto ? 'WHATSAPP_AUTO' : channel)
      void client.invalidateQueries({ queryKey: WINDOWS_KEY })
      void client.invalidateQueries({ queryKey: ['waitlist'] })
    },
  })
  const whatsapp = () => {
    offer.mutate('WHATSAPP')
    // Вручную — не ждём ответа: WhatsApp открывается сразу (иначе браузер может не дать открыть окно)
    if (!itself) openLink(whatsappUrl(contactPhone(m.patient) ?? '', manualText()))
  }
  const state = m.declined ? 'отказался' : done ? (done === 'TELEGRAM' ? '✓ отправили через бот'
    : done === 'WHATSAPP_AUTO' ? '✓ Отправлено в WhatsApp с номера клиники' : '✓ WhatsApp открыт')
    : m.offeredAt ? `предложили ${timeOf(m.offeredAt)}${m.offeredVia === 'WHATSAPP' ? ' · WhatsApp' : ' · через бот'}` : null
  return (
    <li>
      <span className="fw-who">
        <strong>{m.patient.fullName}</strong>
        <span className="hint small">с {timeOf(m.startAt)} · {m.durationMinutes} мин{m.upcomingAt ? ` · записан ${shortDate(m.upcomingAt, true)}` : ''}
          {state && <> · <span className={m.declined ? 'tone-bad' : 'tone-ok'}>{state}</span></>}</span>
        {offer.error && <span className="error small" role="alert">{offer.error.message}</span>}
      </span>
      {!m.declined && (
        <span className="fw-actions">
          {m.patient.telegram && (
            <button type="button" className="btn small primary" disabled={offer.isPending}
              aria-label={`Предложить через бот: ${m.patient.fullName}`} onClick={() => offer.mutate('TELEGRAM')}>Через бот</button>
          )}
          {contactPhone(m.patient) && (
            <button type="button" className={m.patient.telegram ? 'btn small' : 'btn small primary'} disabled={offer.isPending || !settings.data}
              aria-label={`Предложить в WhatsApp: ${m.patient.fullName}`} onClick={whatsapp}>💬 WhatsApp</button>
          )}
        </span>
      )}
    </li>
  )
}

/**
 * В карточке отменённого приёма (сегодня или завтра): «Освободилось 15:00–16:00 · подходят 2 пациента из листа ожидания» и
 * «Предложить» у каждого — то же окно, что в «🔔 Окна».
 */
export function FreedHere({ appointment: a, me }: { appointment: Schemas['AppointmentView']; me: Schemas['BookingViewsMe'] }) {
  const windows = useFreeWindows()
  const w = windows.data?.find((x) => x.doctorId === a.doctorId && x.start < a.endAt && x.end > a.startAt && waitingCount(x) > 0)
  if (!w) return null
  const name = (id: number) => (me.doctors ?? []).find((d) => d.id === id)?.fullName ?? ''
  return <WindowCard w={w} doctorName={name} />
}
