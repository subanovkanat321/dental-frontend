import { useState } from 'react'

import { DateInput } from '../layout/DateInput'
import { formatPhone, todayIn } from '../lib/time'
import { callbackText, CHANNEL_TITLE, useLeads, useLeadStatus, type Lead } from '../patients/leadsApi'
import { CALL_REASONS, callbacksOn, defaultCallbackDay, laterText, leadLate, leadName, outcome, REASON_TITLE, type Reason } from './callbacksModel'
import { MissedWhatsApp, WriteButton } from '../patients/MissedWhatsApp'
import '../patients/leads.css'

/**
 * «📞 Перезвонить» сверху «Пациенты → Задачи» (с 2026-12-09; раньше своя вкладка «Перезвонить», ещё раньше — строка внизу дня
 * и окно в расписании). Владелец: «врач сразу перезвонит в WhatsApp и не станет карточку создавать; если занят — прямо в
 * записи или задачку создать» — отдельная вкладка дублировала «Задачи». Обращения «Не записался» (и «Записать позже» с
 * врачом, услугой и днём) — здесь, одним местом: «Позвонить», «Написать», «Записать», «Не записался», «Закрыть». Нет
 * никого — блока нет, только «📞 Пропущенный в WhatsApp». Ассистенту обращений нет (сервер — 403): блок не зовут.
 */
export function CallbacksSection({ onBook }: { onBook: (lead: Lead) => void }) {
  const leads = useLeads(true)
  const count = leads.data ? callbacksOn(leads.data, todayIn()).length : 0
  return (
    <section className="calm-day callbacks-block" aria-label="Перезвонить">
      {leads.error && <p className="error" role="alert">{leads.error.message}</p>}
      {count > 0 && (
        <>
          <h3>📞 Перезвонить <span className="hint">{count}</span></h3>
          <CallbacksList leads={leads.data!} date={todayIn()} onBook={onBook} />
        </>
      )}
      <MissedWhatsApp />
    </section>
  )
}

/** Список «Перезвонить» на день (и просроченные): позвонить, записать, «Не записался», закрыть. */
function CallbacksList({ leads, date, onBook }: { leads: readonly Lead[]; date: string; onBook: (lead: Lead) => void }) {
  const list = callbacksOn(leads, date)
  const [open, setOpen] = useState<number | null>(null)
  const status = useLeadStatus()
  return (
    <>
      {list.length === 0 && <p className="tone-ok" role="status">Перезванивать некому ✓</p>}
      {status.error && <p className="error" role="alert">{status.error.message}</p>}
      <ul className="callbacks">
        {list.map((l) => {
          const who = leadName(l, formatPhone)
          const fresh = l.channel === 'WHATSAPP' && l.patientId == null ? 'новый' : null
          const sub = [l.wish, CHANNEL_TITLE[l.channel], fresh, l.mine ? null : l.responsibleName].filter(Boolean).join(' · ')
          return (
            <li key={l.id} className={leadLate(l) ? 'callback late' : 'callback'} aria-label={who}>
              <div className="callback-head">
                <strong>{who}</strong>
                {l.callbackAt
                  ? <span className={l.overdue ? 'lead-callback overdue' : 'lead-callback'}>{callbackText(l.callbackAt)}</span>
                  : <span className="hint small">новое</span>}
              </div>
              {sub && <span className="hint small">{sub}</span>}
              {laterText(l) && <span className="lead-later small">{laterText(l)}</span>}
              <div className="callback-actions">
                {l.phone
                  ? <a className="btn small primary" href={`tel:+${l.phone}`} aria-label={`Позвонить: ${who}`} onClick={() => setOpen(l.id)}>Позвонить</a>
                  : <button type="button" className="btn small" disabled title="Номера нет — добавьте его в карточке пациента">Нет номера</button>}
                {l.channel === 'WHATSAPP' && <WriteButton lead={l} who={who} />}
                <button type="button" className="btn small" onClick={() => onBook(l)}
                  title={l.wantDoctorId || l.wantServiceId ? 'Врач, услуга и день — из «Записать позже»' : undefined}>Записать</button>
                <button type="button" className="btn small" aria-expanded={open === l.id} onClick={() => setOpen(open === l.id ? null : l.id)}>Не записался</button>
                <button type="button" className="btn small ghost" disabled={status.isPending} aria-label={`Закрыть: ${who}`}
                  onClick={() => status.mutate({ id: l.id, status: l.status === 'NEW' ? 'THINKING' : l.status })}>Закрыть</button>
              </div>
              {open === l.id && (
                <NotBookedPick reasons={CALL_REASONS} busy={status.isPending} onSave={(reason, day) => {
                  const o = outcome(reason, day, '')
                  status.mutate({ id: l.id, status: o.status, callbackAt: o.callbackAt }, { onSuccess: () => setOpen(null) })
                }} />
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}

/**
 * Что ответил — одним нажатием; у «Перезвонить» и «Не дозвонились» — день (по умолчанию завтра). Для списка
 * «Перезвонить»: выбрали — «Сохранить».
 */
function NotBookedPick({ reasons, busy, onSave }: { reasons: Reason[]; busy: boolean; onSave: (reason: Reason, day: string) => void }) {
  const [reason, setReason] = useState<Reason | null>(null)
  const [day, setDay] = useState(defaultCallbackDay())
  return (
    <div className="lead-result" role="group" aria-label="Что ответил">
      <ReasonChips reasons={reasons} value={reason} onChange={setReason} />
      {(reason === 'callback' || reason === 'noanswer') && <CallbackDay value={day} onChange={setDay} />}
      <button type="button" className="btn small primary" disabled={!reason || busy} onClick={() => reason && onSave(reason, day)}>Сохранить</button>
    </div>
  )
}

/** Чипы «Спросил цену · Думает · Перезвонить · Отказался» — общие для «Новой записи» и списка. */
export function ReasonChips({ reasons, value, onChange }: { reasons: Reason[]; value: Reason | null; onChange: (r: Reason) => void }) {
  return (
    <div className="chips-pick lead-result-pick" role="group" aria-label="Что ответил">
      {reasons.map((r) => (
        <button key={r} type="button" className="chip" aria-pressed={value === r} onClick={() => onChange(r)}>{REASON_TITLE[r]}</button>
      ))}
    </div>
  )
}

/** День «перезвонить»: завтра по умолчанию, раньше сегодня — нельзя. Время — 10:00 (напоминание ответственному). */
export function CallbackDay({ value, onChange }: { value: string; onChange: (day: string) => void }) {
  return (
    <label className="field callback-day"><span>Перезвонить <span className="hint">— в 10:00</span></span>
      <DateInput weekday aria-label="Когда перезвонить" value={value} min={todayIn()} onChange={(e) => e.target.value && onChange(e.target.value)} /></label>
  )
}
