import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'

type Me = Schemas['BookingViewsMe']

/** Ключ кэша «Мои клиники» (GET /api/me/clinics). */
export const MY_CLINICS_KEY = ['my-clinics']

/**
 * Клиники входа (ADR 0017 бэкенда): своя и подключённые. Спрашиваем только у сотрудника клиники; у врача одной клиники
 * в ответе одна клиника — переключателя нет.
 */
export function useMyClinics(me: Me) {
  return useQuery({
    queryKey: MY_CLINICS_KEY,
    queryFn: () => unwrap(api.GET('/api/me/clinics')),
    enabled: Boolean(me.doctor),
    staleTime: 5 * 60_000,
  })
}

/** Рабочие разделы: у каждой клиники свои — над ними и видно, в какой клинике человек (ClinicHere). */
const WORK_PAGES = ['schedule', 'patients', 'cash', 'stock', 'lab']

export const isWorkPage = (page: string) => WORK_PAGES.includes(page)

/**
 * Перейти в другую свою клинику и загрузить приложение заново: в кэше экрана не должно остаться ни одного пациента
 * прежней клиники (изоляция клиник — и на экране тоже). Открываем тот же раздел с начала — карточки, открытой в прежней
 * клинике, в новой нет, — а из «Моих клиник» и настроек — расписание.
 */
export async function switchClinic(clinicId: number, reload: () => void = () => window.location.reload()): Promise<void> {
  await unwrap(api.PUT('/api/me/clinics/current', { body: { clinicId } }))
  const page = window.location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] ?? ''
  window.history.replaceState(null, '', `#/${isWorkPage(page) ? page : 'schedule'}`)
  reload()
}
