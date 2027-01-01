import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'

type Appointment = Schemas['AppointmentView']

/** QR банка клиники и врачи со своим QR — по нему видно, показывать ли кнопку (общий для всех карточек запрос). */
export function useBankQr() {
  return useQuery({
    queryKey: ['clinic-bank-qr'],
    queryFn: () => unwrap(api.GET('/api/clinic/bank-qr')),
    staleTime: 5 * 60_000,
  })
}

/**
 * Сколько платить по QR — так же, как считает сервер (PayQrService.dueOf): долг; оплаты нет — сумма «на кассу» или
 * сумма услуг, минус полученная предоплата. Ассистенту приём приходит без денег — у него 0 и кнопки нет.
 */
export function payQrDue(a: Appointment): number {
  if (a.status === 'CANCELLED' || a.status === 'NO_SHOW') return 0
  if (a.paidSom != null) return a.debtSom
  const deposit = a.depositStatus === 'RECEIVED' ? a.depositSom ?? 0 : 0
  return Math.max((a.chargeSom ?? a.servicesTotalSom ?? 0) - deposit, 0)
}

/** Есть что платить по QR. */
export const hasPayQrAmount = (a: Appointment): boolean => payQrDue(a) > 0
