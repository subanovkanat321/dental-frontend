import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { BirthInput, type BirthChange } from '../layout/BirthInput'
import { EditButton } from '../layout/EditButton'
import { ageYears, yearsText } from '../lib/age'
import { shortDate } from '../lib/time'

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
  /** Правят дату: что в поле. null — просто показываем */
  const [typed, setTyped] = useState<BirthChange | null>(null)
  const saveButton = useRef<HTMLButtonElement>(null)
  const save = useMutation<Schemas['PatientView'], ApiError, string>({
    mutationFn: (birthDate) => unwrap(api.PUT('/api/patients/{id}/birth-date', { params: { path: { id: p.id } }, body: { birthDate: birthDate || undefined } })),
    onSuccess: async () => {
      await Promise.all(['patients', 'patient-card', 'appointments', 'appointment'].map((key) => client.invalidateQueries({ queryKey: [key] })))
      setTyped(null)
    },
  })
  const edit = (value: string) => setTyped({ target: { value }, unfinished: false })
  if (typed != null) {
    const birth = typed.target.value
    const ready = !save.isPending && !typed.unfinished && birth !== (p.birthDate ?? '')
    // Не <form>: в новой записи строка стоит внутри её формы, а вложенных форм не бывает. Поэтому и «Готово» на клавиатуре
    // сохраняет здесь, а не отправляет запись целиком
    return (
      <div className="birth-line is-edit" role="group" aria-label="Дата рождения" onKeyDown={(e) => {
        if (e.key !== 'Enter' || !(e.target instanceof HTMLInputElement)) return
        e.preventDefault()
        e.stopPropagation()
        if (ready) save.mutate(birth)
      }}>
        <label className="field"><span>Дата рождения</span>
          <BirthInput label="Дата рождения" autoFocus value={birth} onChange={setTyped} onDone={() => saveButton.current?.focus()} /></label>
        <button ref={saveButton} type="button" className="btn small primary" disabled={!ready} onClick={() => save.mutate(birth)}>Сохранить</button>
        <button type="button" className="btn small ghost" onClick={() => { setTyped(null); save.reset() }}>Отмена</button>
        {save.error && <p className="error" role="alert">{save.error.fieldErrors.birthDate ?? save.error.message}</p>}
      </div>
    )
  }
  if (!p.birthDate) return canEdit ? <button type="button" className="link birth-add" onClick={() => edit('')}>＋ Дата рождения</button> : null
  const age = ageYears(p.birthDate)
  return (
    <p className="birth-line">
      <span><span className="hint birth-label">Дата рождения:</span> <span className="nowrap num">{shortDate(`${p.birthDate}T12:00:00Z`)}</span>{age != null && (kidAge || age >= 18) && <span className="hint nowrap birth-years"><span className="birth-dot"> · </span>{yearsText(age)}</span>}</span>
      {canEdit && <EditButton label="Изменить дату рождения" onClick={() => edit(p.birthDate!)} />}
    </p>
  )
}
