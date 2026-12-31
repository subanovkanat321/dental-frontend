import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'
import { useQr, type Qr } from '../lib/qr'
import type { PlanSheet } from './sheet'

export type SheetLang = 'ru' | 'ky'

type Tooth = Schemas['ToothView']

/** Что нужно листу плана: слова и суммы с сервера, карта зубов и QR-код записи. */
export type PlanSheetData = {
  sheet?: PlanSheet
  teeth: Tooth[]
  qr: Qr | null
  /** Всё пришло и свежее — лист можно печатать и рисовать картинкой */
  ready: boolean
  error: string | null
}

/**
 * Лист плана пациента для печати и картинки (GET …/plan/sheet).
 *
 * @param version от чего зависит план (этапы, варианты): поправили этап — лист загрузится заново, а не напечатается вчерашним
 * @param enabled false — лист пока не нужен (окно отправки открыто на «Ссылкой»)
 */
export function usePlanSheet(patientId: number, version: string, options: { view: 'STAGES' | 'TEETH' | 'PRIORITY'; prices: boolean; lang: SheetLang },
  enabled = true): PlanSheetData {
  const { view, prices, lang } = options
  const sheet = useQuery({
    queryKey: ['plan-sheet', patientId, version, view, prices, lang],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/plan/sheet', { params: { path: { patientId }, query: { view, prices, lang } } })),
    // Объяснение врача, график платежей и карточка врача меняются и без правки этапов — перед печатью всегда свежий лист
    staleTime: 0, retry: false, enabled,
    // Переключили вид или язык — прежний лист остаётся на экране, пока не придёт новый
    placeholderData: (last, query) => (query?.queryKey[1] === patientId ? last : undefined),
  })
  const teeth = useQuery({
    queryKey: ['teeth', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/teeth', { params: { path: { patientId } } })),
    retry: false, enabled,
  })
  const link = sheet.data?.next?.bookUrl ?? null
  const qr = useQr(link)
  return {
    sheet: sheet.data, teeth: teeth.data ?? [], qr: qr === 'error' ? null : qr,
    ready: Boolean(sheet.data) && !sheet.isFetching && !teeth.isPending && (link == null || qr != null),
    error: sheet.error?.message ?? null,
  }
}
