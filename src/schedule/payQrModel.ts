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
 * Есть что платить по QR — так же, как считает сервер (PayQrService.dueOf): долг, сумма «на кассу» или сумма услуг.
 * Ассистенту приём приходит без денег — кнопки нет и у него.
 */
export function hasPayQrAmount(a: Appointment): boolean {
  if (a.status === 'CANCELLED' || a.status === 'NO_SHOW') return false
  if (a.paidSom != null) return a.debtSom > 0
  return (a.chargeSom ?? a.servicesTotalSom ?? 0) > 0
}
