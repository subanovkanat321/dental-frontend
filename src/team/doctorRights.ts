import type { QueryClient } from '@tanstack/react-query'

import type { Schemas } from '../api/client'
import type { Doctor } from './PhoneParts'

type Me = Schemas['BookingViewsMe']

/** Перечитать врачей: они почти везде (переключатель в «Расписании», «Касса», склад, «Мой профиль»). */
export function refreshDoctors(client: QueryClient) {
  void client.invalidateQueries({ queryKey: ['doctors-admin'] })
  void client.invalidateQueries({ queryKey: ['me'] })
}

/**
 * Кто что правит в профиле врача (те же правила проверяет сервер):
 * имя, фото и «о себе» — сам врач; руководитель — только черновик, пока врач не вошёл;
 * «Телефон для пациентов», «Профиль на сайте» и услуги — сам врач или руководитель; регистратура — только смотрит.
 */
export function doctorRights(d: Doctor, me: Me) {
  const self = d.id === me.doctorId
  const admin = Boolean(me.admin)
  // Вошёл — Telegram или номер привязаны. У не-руководителя DoctorView без id — есть только признак
  const linked = d.telegramId != null || Boolean((d as Schemas['DoctorView']).telegramLinked)
  return { self, admin, linked, editsProfile: self || (admin && !linked), editsWork: self || admin }
}

/**
 * Номер клиники «по умолчанию» у врача (2026-12-08): врач в клинике один или это руководитель (сам себе врач) — первый номер
 * клиники; иначе — нет (у каждого врача свой номер, пусто — пациентам и так номер клиники).
 */
export function clinicPhoneFor(d: Doctor, me: Me, self: boolean): string | null {
  const phone = me.clinic?.phones?.[0]
  if (!phone) return null
  const alone = (me.doctors ?? []).filter((x) => x.active !== false).length <= 1
  const head = d.role === 'ADMIN' || (self && Boolean(me.admin))
  return alone || head ? phone : null
}
