import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import type { ApiError, Schemas } from '../../api/client'
import { Loading } from '../../layout/Loading'
import { useBack } from '../../lib/back'
import { fetchSheet, sheetKey, type PostedNotice, type Sheet } from './api'
import { StocktakeDoc } from './StocktakeDoc'
import { StocktakeSheet } from './StocktakeSheet'
import { guarded } from '../../lib/unsaved'

type Me = Schemas['BookingViewsMe']

/** Раз в сколько черновик перечитывается: что вписали с другого устройства и не менялись ли остатки, пока считаем. */
const DRAFT_REFRESH_MS = 30_000

/**
 * Открытая инвентаризация на месте списка: черновик — лист пересчёта, проведённая — ведомость. «‹ Все инвентаризации»
 * и «назад» телефона возвращают к списку.
 */
export function StocktakeDocument({ id, me, onClose }: { id: number; me: Me; onClose: () => void }) {
  const sheet = useQuery<Sheet, ApiError>({
    queryKey: sheetKey(id),
    queryFn: () => fetchSheet(id),
    refetchInterval: (query) => (query.state.data?.stocktake.status === 'DRAFT' ? DRAFT_REFRESH_MS : false),
  })
  const [notice, setNotice] = useState<PostedNotice>(null)
  const leave = guarded(onClose)
  useBack(leave)
  const back = <button type="button" className="link stocktake-back" onClick={leave}>‹ Все инвентаризации</button>
  // 404 при перечитывании — черновик отменили с другого устройства: старый лист из кэша показывать уже нельзя
  const gone = sheet.error?.status === 404
  if (!sheet.data || gone) {
    return (
      <section className="card-block stocktake" aria-label="Инвентаризация">
        {back}
        {gone ? <p className="error" role="alert">Инвентаризация не найдена — возможно, её отменили с другого устройства.</p>
          : sheet.error ? <p className="error" role="alert">{sheet.error.message}</p>
            : <Loading />}
      </section>
    )
  }
  return sheet.data.stocktake.status === 'DRAFT'
    ? <StocktakeSheet sheet={sheet.data} me={me} back={back} onClose={onClose} onPosted={setNotice} />
    : <StocktakeDoc sheet={sheet.data} me={me} back={back} notice={notice} />
}
