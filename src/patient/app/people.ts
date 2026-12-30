import type { Schemas } from '../../api/client'
import { bookingsOf, type Booking, type Me, type Relation, type FamilyRole, ROLE_RELATION } from './model'

/**
 * Люди приложения пациента: сам, родственники, которых он записывает, и подопечные клиники. Всё, что про человека, лежит в
 * разных ответах («кто я», «Моя улыбка»): приёмы текущей клиники — в одном, других клиник и история — в другом. Здесь это
 * сходится по людям, чтобы «Главная», «Приёмы» и «Семья» показывали одно и то же.
 */

export type Smile = Schemas['MySmileView']
export type SmileClinic = Schemas['MySmileClinic']
export type Checkup = Schemas['MySmileCheckup']

/** Приём впереди — в любой клинике. here — в выбранной сейчас: там его можно перенести и отменить сразу. */
export type Soon = {
  id: number; startAt: string; status?: string; serviceName?: string; doctorName?: string; doctorId?: number
  self: boolean; name?: string; clinicId?: number; clinicName?: string; here: boolean
  /** Подробности есть только у приёма выбранной клиники */
  booking?: Booking
}

/** Прошедший визит вместе с клиникой, где он был. */
export type Past = Schemas['MySmileVisit'] & { clinic: SmileClinic }

export type Person = {
  /** 'self', 'r12' — родственник, 'w7' — подопечный клиники, 'n…' — визиты есть, а в списке семьи нет */
  key: string
  kind: 'self' | 'relative' | 'ward' | 'other'
  id?: number
  name: string
  relation?: Relation
  role?: FamilyRole
  birthDate?: string
  next?: Soon
  last?: Past
  checkup?: Checkup
}

export const sameName = (a?: string | null, b?: string | null) => norm(a) !== '' && norm(a) === norm(b)
const norm = (s?: string | null) => (s ?? '').trim().replace(/\s+/g, ' ').toLowerCase()

/** Приёмы впереди, ближайшие первыми: выбранной клиники — из «кто я» (свежее), остальные — из «Моей улыбки». */
export function soonOf(me: Me, smile?: Smile): Soon[] {
  const clinic = me.clinic?.brandName || me.clinic?.name || undefined
  const list: Soon[] = bookingsOf(me).filter((b) => b.startAt).map((b) => ({
    id: b.id, startAt: b.startAt!, status: b.status, serviceName: b.serviceName, doctorName: b.doctorName, doctorId: b.doctorId,
    self: b.self !== false, name: b.patientName, clinicName: clinic, here: true, booking: b,
  }))
  const known = new Set(list.map((s) => s.id))
  for (const c of smile?.clinics ?? []) {
    for (const u of c.upcoming ?? []) {
      if (known.has(u.id) || !u.startAt) continue
      list.push({
        id: u.id, startAt: u.startAt, status: u.status, serviceName: u.serviceName, doctorName: u.doctorName,
        self: u.self, name: u.patientName, clinicId: c.clinicId, clinicName: c.name, here: false,
      })
      known.add(u.id)
    }
  }
  // «Моя улыбка» ещё не пришла, а «кто я» уже знает про приём в другой клинике — показываем сразу
  const e = me.elsewhere
  if (e?.booking?.startAt && !known.has(e.booking.id)) {
    const b = e.booking
    list.push({
      id: b.id, startAt: b.startAt!, status: b.status, serviceName: b.serviceName, doctorName: b.doctorName,
      self: b.self !== false, name: b.patientName, clinicId: e.clinicId, clinicName: e.clinicName, here: false,
    })
  }
  return list.sort((a, b) => a.startAt.localeCompare(b.startAt))
}

/** Прошедшие визиты во всех клиниках, свежие первыми. */
export function pastOf(smile?: Smile): Past[] {
  return (smile?.clinics ?? []).flatMap((c) => (c.visits ?? []).filter((v) => v.startAt).map((v) => ({ ...v, clinic: c })))
    .sort((a, b) => b.startAt!.localeCompare(a.startAt!))
}

/** Приём этого человека? Свои — по отметке «себе», остальные — по имени: номера карточек в разных клиниках разные. */
export function belongsTo(p: Pick<Person, 'kind' | 'name'>, v: { self?: boolean; name?: string; patientName?: string }): boolean {
  if (p.kind === 'self') return v.self !== false
  return v.self === false && sameName(p.name, v.name ?? v.patientName)
}

/** Семья: сам, родственники, подопечные клиники и те, у кого визиты есть, а в списке их нет (карточка в другой клинике). */
export function peopleOf(me: Me, smile?: Smile): Person[] {
  const list: Person[] = [{ key: 'self', kind: 'self', name: me.fullName ?? '', birthDate: me.birthDate }]
  for (const r of me.relatives ?? []) list.push({ key: `r${r.id}`, kind: 'relative', id: r.id, name: r.fullName ?? '', relation: r.relation, role: r.role, birthDate: r.birthDate })
  for (const w of me.wards ?? []) if (!list.some((p) => sameName(p.name, w.fullName))) list.push({ key: `w${w.id}`, kind: 'ward', id: w.id, name: w.fullName ?? '' })
  const soon = soonOf(me, smile)
  const past = pastOf(smile)
  const others = [...soon.map((s) => ({ self: s.self, name: s.name })), ...past.map((v) => ({ self: v.self, name: v.patientName })),
    ...(smile?.checkups ?? []).map((c) => ({ self: c.self, name: c.name }))]
  for (const o of others) {
    if (o.self !== false || !o.name || list.some((p) => p.kind !== 'self' && sameName(p.name, o.name))) continue
    list.push({ key: `n${norm(o.name)}`, kind: 'other', name: o.name })
  }
  return list.map((p) => ({
    ...p,
    next: soon.find((s) => belongsTo(p, s)),
    last: past.find((v) => belongsTo(p, v)),
    checkup: (smile?.checkups ?? []).find((c) => belongsTo(p, c)),
  }))
}

/**
 * Кто это: точно («Сын»), если сказал сам пациент. Не сказал — роль в семье от клиники: «Мама», «Папа», «Бабушка» под общим
 * заголовком «Семья Канатовых» читаются как место в семье, чей бы телефон ни был (владелец 30.12: «кто мама, кто папа»).
 */
export function relationKey(p: Pick<Person, 'relation' | 'role'>): `role${FamilyRole}` | `rel${Relation}` | `fam${Exclude<FamilyRole, 'OTHER'>}` | null {
  if (p.relation) return p.role && ROLE_RELATION[p.role] === p.relation && p.role !== 'OTHER' ? `role${p.role}` : `rel${p.relation}`
  return p.role && p.role !== 'OTHER' ? `fam${p.role}` : null
}

/** «Семья Канатовых» по своей фамилии — только по-русски и если фамилия узнаётся по окончанию; иначе просто «Семья». */
export function familyTitle(name: string): string | null {
  for (const w of name.trim().split(/\s+/)) {
    if (/.{2,}(ов|ев|ёв)$/i.test(w)) return `Семья ${w}ых`
    if (/.{2,}(ова|ева|ёва)$/i.test(w)) return `Семья ${w.slice(0, -1)}ых`
    if (/.{2,}(ский|цкий|ская|цкая)$/i.test(w)) return `Семья ${w.slice(0, -2)}их`
  }
  return null
}
