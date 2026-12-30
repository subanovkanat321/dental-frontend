import type { Schemas } from '../api/client'
import { ageYears } from '../lib/age'
import type { FamilyMember } from './family'

export type FamilyRole = NonNullable<Schemas['FamilyOverviewsMember']['role']>

/** Порядок в списке выбора: сначала те, кто бывает чаще. */
export const FAMILY_ROLES: [FamilyRole, string][] = [
  ['MOTHER', 'мама'], ['FATHER', 'папа'], ['SON', 'сын'], ['DAUGHTER', 'дочь'], ['WIFE', 'жена'], ['HUSBAND', 'муж'],
  ['GRANDMOTHER', 'бабушка'], ['GRANDFATHER', 'дедушка'], ['BROTHER', 'брат'], ['SISTER', 'сестра'], ['OTHER', 'родственник'],
]
const NAMES = Object.fromEntries(FAMILY_ROLES) as Record<FamilyRole, string>

type RoleOf = { role?: FamilyRole; relation?: Schemas['FamilyOverviewsMember']['relation']; birthDate?: string }

const isKid = (m: RoleOf) => m.role === 'SON' || m.role === 'DAUGHTER'
  || (!m.role && (m.relation === 'CHILD' || (ageYears(m.birthDate) ?? 99) < 18))

/** «папа»; муж и жена, у которых в семье есть дети, — тоже папа и мама. Роль не указали — null. */
export function roleText(role: FamilyRole | undefined, family: RoleOf[]): string | null {
  if (!role) return null
  if (family.some(isKid)) {
    if (role === 'HUSBAND') return NAMES.FATHER
    if (role === 'WIFE') return NAMES.MOTHER
  }
  return NAMES[role]
}

export type FamilyGroup = { title: string; members: FamilyMember[] }

/** Семья по поколениям: старшие, родители (или супруги), дети, остальные. Внутри — порядок сервера: старшие первыми. */
export function generations(members: FamilyMember[]): FamilyGroup[] {
  const kids = members.filter(isKid)
  const elders = members.filter((m) => m.role === 'GRANDMOTHER' || m.role === 'GRANDFATHER')
  const pair = members.filter((m) => m.role === 'FATHER' || m.role === 'MOTHER' || m.role === 'HUSBAND' || m.role === 'WIFE')
  const rest = members.filter((m) => ![...kids, ...elders, ...pair].includes(m))
  const parents = kids.length > 0 || pair.some((m) => m.role === 'FATHER' || m.role === 'MOTHER')
  return [
    { title: 'Бабушки и дедушки', members: elders },
    { title: parents ? 'Родители' : 'Супруги', members: pair },
    { title: 'Дети', members: kids },
    // Ролей ещё нет ни у кого из взрослых — «Другие родные» звучало бы странно
    { title: elders.length || pair.length ? 'Другие родные' : 'Взрослые', members: rest },
  ].filter((g) => g.members.length > 0)
}
