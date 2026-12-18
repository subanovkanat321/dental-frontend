import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'
import { isAssistant } from '../lib/roles'

type Me = Schemas['BookingViewsMe']

/** Инициалы для кружка блока «Я»: «Айгерим Садыкова» → «АС», «Асель» → «А». */
export function initials(name: string | null | undefined): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean)
  return words.slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?'
}

/**
 * Кто вошёл: имя (врачу — как в его карточке) и фото врача, если есть. memberName — имя сотрудника в «Персонале»
 * (GET /api/me/name): у руководителя или регистратора без карточки пациента в боте me.fullName пуст, а внизу меню
 * было «Без имени» (QA 2026-11-25).
 */
export function whoAmI(me: Me, memberName?: string | null): { name: string; photo?: string } {
  const own = (me.doctors ?? []).find((d) => d.id === me.doctorId)
  // Владелец платформы без кресла здесь: его имя — то, что он задал в «Мой профиль» (GET /api/me/name, V497 бэкенда), а не
  // имя его карточки пациента в боте (2026-12-18, владелец: «в Мой профиль нет имени»)
  const ownerName = me.owner && !own ? memberName?.trim() || undefined : undefined
  return { name: own?.fullName ?? ownerName ?? me.fullName ?? (memberName?.trim() || 'Без имени'), photo: own?.photoUrl }
}

/** {@link whoAmI} с именем из «Персонала», если своего нет: запрос — только тогда (тот же кэш, что у ProfileNotice). */
export function useWhoAmI(me: Me): { name: string; photo?: string } {
  const own = me.doctorId != null && (me.doctors ?? []).some((d) => d.id === me.doctorId)
  const member = useQuery({
    queryKey: ['me-name'],
    queryFn: () => unwrap(api.GET('/api/me/name')),
    // Имя из «Персонала» есть только у сотрудника клиники; команде Tish без клиники сервер ответил бы 403. Владелец платформы —
    // своё имя платформы (V497 бэкенда), его сервер отдаёт и без клиники
    enabled: !own && ((Boolean(me.doctor) && !me.fullName) || Boolean(me.owner)),
    staleTime: 10 * 60_000,
  })
  return whoAmI(me, member.data?.fullName)
}

/** Подпись под именем: роль и клиника («руководитель · Стоматология «Улыбка»») — блок «Я», сетка «Ещё», страница «Я». */
export function roleAndClinic(me: Me): { role: string; clinic: string } {
  const clinic = me.doctor ? me.clinic?.brandName || me.clinic?.name || 'Клиника' : 'Команда Tish'
  const role = !me.doctor ? (me.owner ? 'владелец платформы' : 'менеджер платформы')
    : me.admin ? 'руководитель' : me.reception ? 'регистратура' : isAssistant(me) ? 'ассистент' : 'врач'
  return { role, clinic }
}
