import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap } from '../api/client'
import { DoctorArt } from '../lib/DoctorArt'
import { guessGender } from '../lib/doctorArt'
import type { Doctor } from './PhoneParts'

/** Выбор: 'm' — мужчина, 'f' — женщина, null — по фамилии (как было раньше). */
type Choice = 'm' | 'f' | null

const CHOICES: { value: Choice; title: string }[] = [
  { value: 'f', title: 'Женщина' },
  { value: 'm', title: 'Мужчина' },
  { value: null, title: 'По фамилии' },
]

function choiceOf(v: string | null | undefined): Choice {
  return v === 'm' || v === 'f' ? v : null
}

/**
 * «Рисунок, пока нет фото» (V313, просьба владельца 2026-12-03: «можно выбирать фотки врачей мужской или женский, а то есть
 * ошибки»): рисунок угадывал пол по окончанию фамилии и ошибался. Три кнопки в ряд, в каждой — сам рисунок (живое превью),
 * сохраняется сразу по нажатию. Сам врач и руководитель — и после входа врача (рисунок на сайте клиники, как «Профиль на
 * сайте»); у врача с фото блока нет — рисунок пациенты не видят.
 */
export function DoctorArtPicker({ doctor: d, onSaved }: { doctor: Doctor; onSaved: () => void }) {
  const [value, setValue] = useState<Choice>(choiceOf(d.artGender))
  const save = useMutation<unknown, ApiError, Choice>({
    mutationFn: (artGender) => unwrap(api.PUT('/api/doctors/{id}/art-gender', { params: { path: { id: d.id } }, body: { artGender: artGender ?? undefined } })),
    onSuccess: onSaved,
    onError: () => setValue(choiceOf(d.artGender)),
  })
  const pick = (next: Choice) => {
    if (next === value || save.isPending) return
    setValue(next)
    save.mutate(next)
  }
  const guessed = guessGender(d.fullName ?? '')
  const auto = guessed === 'f' ? 'по фамилии получается женщина' : guessed === 'm' ? 'по фамилии получается мужчина' : 'по фамилии не понять — рисунок любой'
  return (
    <fieldset className="art-picker">
      <legend>Рисунок, пока нет фото</legend>
      <div className="art-segmented">
        {CHOICES.map((c) => (
          <label key={c.title} className={value === c.value ? 'on' : undefined}>
            <input type="radio" name={`art-gender-${d.id}`} checked={value === c.value} disabled={save.isPending} onChange={() => pick(c.value)} />
            <DoctorArt doc={{ id: d.id, fullName: d.fullName, artGender: c.value }} className="art-option" />
            <span>{c.title}</span>
          </label>
        ))}
      </div>
      <p className="hint small" aria-live="polite">
        {save.error ? <span className="error" role="alert">{save.error.message}</span>
          : save.isSuccess ? 'Сохранено — так врач нарисован на сайте клиники'
            : value === null ? `Сейчас ${auto}` : 'Так врач нарисован на сайте клиники, пока нет фото'}
      </p>
    </fieldset>
  )
}
