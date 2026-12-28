import { useMutation } from '@tanstack/react-query'

import { api, unwrap, type ApiError, type Schemas } from '../api/client'
import { LAB_CABINET } from '../lib/brand'
import { nav } from '../lib/outLinks'
import { plural } from '../lib/plural'
import { agoText } from '../lib/texts'
import { formatPhone } from '../lib/time'

export type Lab = Schemas['LabPlatformViewsLab']

export const LABS = ['platform-labs'] as const

/** Не назвалась и клиники её не подписали — узнаём по номеру. */
export const labTitle = (lab: Pick<Lab, 'name' | 'phone'>): string => lab.name ?? formatPhone(lab.phone)

/**
 * Серая строка под названием: сначала важное — когда заходила и сколько у неё работы; на узком экране обрезается хвост (город,
 * клиники). Нулей не пишем — читается быстрее.
 */
export function labLine(lab: Lab): string {
  const techs = lab.techs.length
  return [
    // Для проверки — заходит только команда Tish, её входы сюда не считаются
    lab.test ? null : lab.seenAt ? `заходила ${agoText(lab.seenAt)}` : 'сама ещё не заходила',
    lab.orders ? `${lab.orders} ${plural(lab.orders, 'заказ', 'заказа', 'заказов')} за 30 дней` : null,
    techs ? `${techs} ${plural(techs, 'техник', 'техника', 'техников')}` : null,
    lab.clinics ? `${lab.clinics} ${plural(lab.clinics, 'клиника', 'клиники', 'клиник')} Tish` : null,
    lab.clients ? `${lab.clients} ${plural(lab.clients, 'своя клиника', 'свои клиники', 'своих клиник')}` : null,
    lab.city,
  ].filter(Boolean).join(' · ')
}

/**
 * Войти в кабинет: сервер ставит вход команды Tish (на 12 часов, свой вход лаборатории он не трогает), дальше — её страница /l.
 * Вернуться — полосой наверху кабинета (site/lab/LabSupportBar).
 */
export function useEnterLab() {
  return useMutation<unknown, ApiError, { phone: string; techId?: number }>({
    mutationFn: (body) => unwrap(api.POST('/api/platform/labs/enter', { body })),
    onSuccess: () => nav.go(LAB_CABINET),
  })
}
