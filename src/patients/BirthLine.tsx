import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { DateInput } from '../layout/DateInput'
import { EditButton } from '../layout/EditButton'
import { ageYears, yearsText } from '../lib/age'
import { shortDate, todayIn } from '../lib/time'

/**
 * Дата рождения — на виду у каждого пациента (владелец, 2026-12-25): в новой записи, в приёме и в карточке. Нет — «＋ Дата рождения»
 * и вписать на месте. Свой запрос, а не вся карточка: телефон и остальное он не трогает.
 */
export function BirthLine({ patient: p, canEdit, kidAge = false }: {
  patient: Pick<Schemas['PatientView'], 'id' | 'birthDate'>; canEdit: boolean
  /** Возраст ребёнка — здесь: рядом нет значка «Ребёнок, 7 лет» (KidInfo). */
  kidAge?: boolean
}) {
  const client = useQueryClient()
  const [typed, setTyped] = useState<string | null>(null)
  const save = useMutation<Schemas['PatientView'], ApiError, string>({
    mutationFn: (birthDate) => unwrap(api.PUT('/api/patients/{id}/birth-date', { params: { path: { id: p.id } }, body: { birthDate: birthDate || undefined } })),
    onSuccess: async () => {
      await Promise.all(['patients', 'patient-card', 'appointments', 'appointment'].map((key) => client.invalidateQueries({ queryKey: [key] })))
      setTyped(null)
    },
  })
  if (typed != null) {
    // Не <form>: в новой записи строка стоит внутри её формы, а вложенных форм не бывает
    return (
      <div className="birth-line is-edit" role="group" aria-label="Дата рождения">
        <label className="field"><span>Дата рождения</span>
          <DateInput birth min="1900-01-01" max={todayIn()} value={typed} placeholder="Не указана" onChange={(e) => setTyped(e.target.value)} /></label>
        <button type="button" className="btn small primary" disabled={save.isPending || (!typed && !p.birthDate)} onClick={() => save.mutate(typed)}>Сохранить</button>
        <button type="button" className="btn small ghost" onClick={() => { setTyped(null); save.reset() }}>Отмена</button>
        {save.error && <p className="error" role="alert">{save.error.fieldErrors.birthDate ?? save.error.message}</p>}
      </div>
    )
  }
  if (!p.birthDate) return canEdit ? <button type="button" className="link birth-add" onClick={() => setTyped('')}>＋ Дата рождения</button> : null
  const age = ageYears(p.birthDate)
  return (
    <p className="birth-line">
      <span><span className="hint birth-label">Дата рождения:</span> <span className="nowrap num">{shortDate(`${p.birthDate}T12:00:00Z`)}</span>{age != null && (kidAge || age >= 18) && <span className="hint nowrap"> · {yearsText(age)}</span>}</span>
      {canEdit && <EditButton label="Изменить дату рождения" onClick={() => setTyped(p.birthDate!)} />}
    </p>
  )
}
