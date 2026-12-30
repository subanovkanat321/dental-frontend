import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { ANAMNESIS_BY_PATIENT } from '../api/anamnesis'
import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { Sheet } from '../layout/Sheet'
import { shortDate } from '../lib/time'
import './quickAllergy.css'

type Anamnesis = Schemas['AnamnesisView']

/** Частые аллергии у стоматолога — кнопками (владелец 2026-12-14, как у конкурентов, но в ту же анкету). */
const ALLERGENS = ['лидокаин', 'артикаин', 'новокаин', 'ультракаин', 'пенициллин', 'амоксициллин', 'латекс', 'йод',
  'хлоргексидин', 'ибупрофен', 'аспирин', 'анальгин']

const split = (text: string) => text.split(/[,;]+/).map((s) => s.trim()).filter(Boolean)

/**
 * «＋ Аллергия» в шапке карточки пациента: готовые кнопки или своё слово — в ответ анкеты на вопрос об аллергии (тогда
 * красная пилюля и ❗ в расписании — как из анкеты); «Аллергий нет» — спокойная строка «проверено 14.12»: спросили,
 * а не забыли. Аллергия уже есть — пилюля рядом показывает её, кнопки нет (правка — в анкете).
 */
export function QuickAllergy({ patientId, an }: { patientId: number; an: Anamnesis }) {
  const [open, setOpen] = useState(false)
  const allergy = (an.items ?? []).find((i) => i.code === 'ALLERGY')
  if (!allergy) return null
  if (allergy.yes || allergy.text) return null
  return (
    <>
      {an.noAllergyAt ? (
        <button type="button" className="link small quick-allergy-none" onClick={() => setOpen(true)}
          title="Изменить: аллергия всё-таки есть">
          {an.noAllergyBy === ANAMNESIS_BY_PATIENT ? `✓ Аллергий нет — со слов пациента, ${shortDate(an.noAllergyAt)}` : `✓ Аллергий нет · проверено ${shortDate(an.noAllergyAt)}`}
        </button>
      ) : (
        <button type="button" className="link small quick-allergy-add" onClick={() => setOpen(true)}>＋ Аллергия</button>
      )}
      {open && <AllergySheet patientId={patientId} onClose={() => setOpen(false)} />}
    </>
  )
}

function AllergySheet({ patientId, onClose }: { patientId: number; onClose: () => void }) {
  const client = useQueryClient()
  const [text, setText] = useState('')
  const picked = new Set(split(text).map((s) => s.toLowerCase()))
  const save = useMutation<Anamnesis, ApiError, Schemas['AnamnesisAllergyRequest']>({
    mutationFn: (body) => unwrap(api.PUT('/api/patients/{patientId}/anamnesis/allergy', { params: { path: { patientId } }, body })),
    onSuccess: (fresh) => {
      client.setQueryData(['anamnesis', patientId], fresh)
      void client.invalidateQueries({ queryKey: ['med-alert', patientId] })
      onClose()
    },
  })
  const toggle = (name: string) => {
    const list = split(text)
    setText((picked.has(name) ? list.filter((s) => s.toLowerCase() !== name) : [...list, name]).join(', '))
  }
  const error = save.error ? Object.values(save.error.fieldErrors)[0] ?? save.error.message : null
  return (
    <Sheet label="Аллергия" title="Аллергия" onClose={onClose}>
      <form className="quick-allergy" onSubmit={(e) => { e.preventDefault(); if (text.trim()) save.mutate({ text }) }}>
        <label className="field">
          <input aria-label="На что аллергия" maxLength={500} value={text} onChange={(e) => setText(e.target.value)}
            placeholder="Например, лидокаин" />
        </label>
        <div className="quick-allergy-chips" role="group" aria-label="Частые аллергии">
          {ALLERGENS.map((name) => (
            <button key={name} type="button" className="source-chip" aria-pressed={picked.has(name)} onClick={() => toggle(name)}>
              {picked.has(name) ? '✓' : '＋'} {name[0]!.toUpperCase() + name.slice(1)}
            </button>
          ))}
        </div>
        <p className="hint small">Запишется в анкету: врач и ассистент увидят красную плашку у записи.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          {text.trim()
            ? <button type="submit" className="btn primary" disabled={save.isPending}>Сохранить</button>
            : <button type="button" className="btn primary" disabled={save.isPending} onClick={() => save.mutate({ none: true })}>Аллергий нет</button>}
          <button type="button" className="btn ghost" onClick={onClose}>Отмена</button>
        </div>
      </form>
    </Sheet>
  )
}
