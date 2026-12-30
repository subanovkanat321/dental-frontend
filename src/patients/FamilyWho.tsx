import { useMutation, useQueryClient } from '@tanstack/react-query'

import { api, ApiError, unwrap } from '../api/client'
import { Select } from '../layout/Select'
import { firstName, type FamilyMember, type FamilyOverview } from './family'
import { FAMILY_ROLES, roleText, type FamilyRole } from './familyRoles'

/** Сохранить, кто есть кто: одному или всем сразу. Обновляет семью, список семей и карточки. */
function useSaveRoles(familyId: number) {
  const client = useQueryClient()
  return useMutation<unknown, ApiError, { patientId: number; role?: FamilyRole }[]>({
    mutationFn: (members) => unwrap(api.PUT('/api/families/{id}/roles', { params: { path: { id: familyId } }, body: { members } })),
    onSuccess: () => {
      for (const key of ['family', 'families']) void client.invalidateQueries({ queryKey: [key] })
    },
  })
}

/** «папа» рядом с именем: нажать — выбрать другую роль. Ещё не указали — «Кто это?». */
export function RolePick({ family, m }: { family: FamilyOverview; m: FamilyMember }) {
  const save = useSaveRoles(family.id)
  const current = m.role ?? ''
  return (
    <span className={m.role ? 'family-role' : 'family-role is-empty'}>
      <Select aria-label={`Кто это: ${m.fullName}`} value={current} disabled={save.isPending}
        onChange={(e) => save.mutate([{ patientId: m.id, role: (e.target.value || undefined) as FamilyRole | undefined }])}>
        <option value="">{m.role ? 'не указано' : 'Кто это?'}</option>
        {FAMILY_ROLES.map(([key, text]) => <option key={key} value={key}>{key === m.role ? roleText(key, family.members ?? []) : text}</option>)}
      </Select>
      {save.error && <span className="error" role="alert">{save.error.message}</span>}
    </span>
  )
}

/** Tish сам понял по возрасту и фамилии, кто есть кто, — сотруднику остаётся одно нажатие. */
export function RoleGuess({ family }: { family: FamilyOverview }) {
  const save = useSaveRoles(family.id)
  const members = family.members ?? []
  const guessed = members.filter((m) => !m.role && m.guess)
  if (!guessed.length) return null
  return (
    <div className="family-guess" role="note" aria-label="Кто есть кто">
      <p><b>Верно?</b> {guessed.map((m) => `${firstName(m.fullName)} — ${roleText(m.guess, [...members, ...guessed.map((g) => ({ role: g.guess }))])}`).join(', ')}</p>
      <button type="button" className="btn primary small" disabled={save.isPending}
        onClick={() => save.mutate(guessed.map((m) => ({ patientId: m.id, role: m.guess })))}>Да, сохранить</button>
      {save.error && <p className="error" role="alert">{save.error.message}</p>}
    </div>
  )
}
