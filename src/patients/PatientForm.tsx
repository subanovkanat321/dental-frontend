import { BirthInput } from '../layout/BirthInput'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRef, useState, type FormEvent } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { PhoneInput } from '../clinic/PhoneInput'
import { phoneFromInput, phoneFromText, phoneToInput } from '../clinic/phone'
import { ContactPick } from './ContactPick'
import { iosAutofill, useContactButton } from './contactButton'
import { InviterField } from '../refer/ReferralBox'
import { sourceChoices, useSources } from '../lib/sources'
import { formatPhone } from '../lib/time'
import { useClose } from '../lib/useClose'
import { Select } from '../layout/Select'
import { advanceOnEnter } from '../lib/advance'
import { NameNote } from '../lib/NameNote'
import { usePhoneHidden } from './usePhoneHidden'

type Patient = Schemas['PatientView']

const FIELDS = ['fullName', 'phone', 'birthDate', 'workplace', 'sourceId'] as const

/**
 * Имя, телефон, дата рождения, место работы и откуда узнал — новый пациент или правка. Те же проверки, что на
 * сервере: ошибки под полями (422), такой номер уже есть (409) — открыть того или «это другой человек».
 * Новый пациент — имя и номер можно взять из записной книжки («📇 Из контактов телефона», Android) или из
 * буфера («📋 Вставить номер»): ContactPick.
 */
export function PatientForm({ patient: p, onSaved, onOpenOther, onCancel }: {
  patient?: Patient
  onSaved: (p: Patient) => void
  onOpenOther?: (id: number) => void
  onCancel?: () => void
}) {
  const phoneHidden = usePhoneHidden()
  const client = useQueryClient()
  const [f, setF] = useState({ fullName: p?.fullName ?? '', phone: phoneToInput(p?.phone), birthDate: p?.birthDate ?? '', workplace: p?.workplace ?? '', source: p?.sourceId != null ? String(p.sourceId) : '' })
  const sources = useSources()
  // «Приведи друга» (2026-11-24): кто посоветовал — только у нового пациента; сохраняется сразу после карточки
  const [inviter, setInviter] = useState<{ id: number; fullName: string } | null>(null)
  const save = useMutation<Patient, ApiError, boolean>({
    mutationFn: async (allowDuplicate) => {
      const body = { fullName: f.fullName, phone: phoneFromInput(f.phone), allowDuplicate, birthDate: f.birthDate || undefined, workplace: f.workplace,
        sourceId: f.source ? Number(f.source) : undefined }
      const saved = await unwrap(p ? api.PUT('/api/patients/{id}', { params: { path: { id: p.id } }, body }) : api.POST('/api/patients', { body }))
      // Не сохранилось «пригласил» — карточка уже есть: выбрать можно в «Прочее → Приведи друга», форму не держим
      if (!p && inviter) await api.PUT('/api/patients/{id}/referral', { params: { path: { id: saved.id } }, body: { inviterId: inviter.id } }).catch(() => {})
      return saved
    },
    onSuccess: (saved) => {
      for (const key of ['patients', 'patient-card', 'appointments']) void client.invalidateQueries({ queryKey: [key] })
      onSaved(saved)
    },
  })
  const err = (k: string) => save.error?.fieldErrors[k]
  const other = save.error?.code === 'duplicate-patient' ? save.error.problem.patient as Patient | undefined : undefined
  const set = (k: keyof typeof f) => (v: string) => {
    save.reset()
    setF({ ...f, [k]: v })
  }
  /** Контакт из записной книжки или буфера: номер — в поле (9 цифр без 0), имя — если в контакте есть. */
  const fromContact = (name: string, raw: string) => {
    const phone = phoneFromText(raw)
    if (!phone) return false
    save.reset()
    setF((cur) => ({ ...cur, phone, fullName: name.trim() || cur.fullName }))
    return true
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    save.mutate(false)
  }
  // Новый пациент: круглая кнопка «Выбрать из контактов» в поле номера (2026-11-30); у существующего — нет
  const nameRef = useRef<HTMLInputElement>(null)
  const contactButton = useContactButton(fromContact, nameRef)
  const autofill = !p && iosAutofill()

  return (
    <form className="form" aria-label={p ? 'Данные пациента' : 'Новый пациент'} onSubmit={submit} data-advance onKeyDown={advanceOnEnter}>
      <label className="field"><span>Имя пациента</span>
        <input ref={nameRef} value={f.fullName} required maxLength={200} autoComplete={autofill ? 'name' : 'off'} autoFocus enterKeyHint="next" onChange={(e) => set('fullName')(e.target.value)} /></label>
      <NameNote name={f.fullName} saved={p?.fullName} error={err('fullName')} />
      {phoneHidden && p
        ? <p className="field"><span>Телефон</span><span className="hint">номер скрыт — его видит руководитель</span></p>
        : <label className="field"><span>Телефон</span>
            <PhoneInput label="Телефон" value={f.phone} onChange={set('phone')} trailing={p ? null : contactButton.button} autoFillTel={autofill} /></label>}
      {!p && contactButton.hint}
      {err('phone') && <p className="error">{err('phone')}</p>}
      {/* Как в тетради (2026-11-30): новый пациент — можно без номера; номер, который уже был, — только исправить */}
      {!(phoneHidden && p) && !p?.phone && !f.phone.trim() && !err('phone') && <p className="hint small">{p ? 'Номера пока нет — впишите, когда узнаете' : 'Номера нет под рукой — можно без него: добавите потом'}</p>}
      {!p && <ContactPick onContact={fromContact} picker={false} />}
      <div className="row birth-row">
        <label className="field"><span>Дата рождения</span>
          <BirthInput label="Дата рождения" value={f.birthDate} onChange={(e) => set('birthDate')(e.target.value)} /></label>
        <label className="field"><span>Место работы</span>
          <input value={f.workplace} maxLength={200} autoComplete="off" placeholder="Например: школа №5" onChange={(e) => set('workplace')(e.target.value)} /></label>
      </div>
      {(err('birthDate') || err('workplace')) && <p className="error">{err('birthDate') ?? err('workplace')}</p>}
      <label className="field"><span>Откуда узнал о клинике</span>
        <Select value={f.source} onChange={(e) => set('source')(e.target.value)}>
          <option value="">Не указано</option>
          {sourceChoices(sources.data, p?.sourceId).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </Select></label>
      {err('sourceId') && <p className="error">{err('sourceId')}</p>}
      {!p && <InviterField value={inviter} onChange={(v) => {
        setInviter(v)
        // Посоветовал пациент — «Откуда узнал»: «Посоветовали знакомые», если ещё не выбрано
        const recommendation = (sources.data ?? []).find((o) => o.code === 'RECOMMENDATION' && o.active)
        if (v && !f.source && recommendation) setF((cur) => ({ ...cur, source: String(recommendation.id) }))
      }} />}
      {other ? (
        <div className="duplicate" role="alert">
          <p>{save.error?.message}: {[other.fullName, other.phone ? formatPhone(other.phone) : null].filter(Boolean).join(', ')}</p>
          <div className="actions">
            {onOpenOther && other.id != null && <button type="button" className="btn" onClick={() => onOpenOther(other.id)}>Открыть его</button>}
            <button type="button" className="btn" onClick={() => save.mutate(true)}>Это другой человек — {p ? 'сохранить' : 'создать'}</button>
          </div>
        </div>
      ) : save.error && !FIELDS.some((k) => err(k)) && <p className="error" role="alert">{save.error.message}</p>}
      <div className="actions">
        <button type="submit" className="btn primary" disabled={save.isPending}>Сохранить</button>
        {onCancel && <button type="button" className="btn ghost" onClick={onCancel}>Отмена</button>}
      </div>
    </form>
  )
}

/** «Новый пациент» справа: карточка без записи — потом анкета, снимки и запись на приём. */
export function NewPatientPanel({ onClose, onCreated }: { onClose: () => void; onCreated: (id: number) => void }) {
  useClose(onClose)
  return (
    <aside className="panel" aria-label="Новый пациент">
      <header className="panel-head">
        <div>
          <h2>Новый пациент</h2>
          <span className="hint">Карточка без записи: потом анкета, снимки и запись на приём.</span>
        </div>
        <button type="button" className="btn ghost" aria-label="Закрыть" onClick={onClose}>✕</button>
      </header>
      <PatientForm onSaved={(p) => onCreated(p.id)} onOpenOther={onCreated} />
    </aside>
  )
}
