import { useCallback, useEffect, useState } from 'react'

import type { Schemas } from '../../api/client'
import { getJson } from '../web'
import { useKept } from './labContext'

export type MyPage = Schemas['LabPageViewsMine']
export type PageDraft = Schemas['LabPageViewsDraft']

/** Страница лаборатории для неё самой — и закрытая. Открывали раньше — сразу прежнее, свежее придёт следом. */
export function useMyPage() {
  const [mine, setMine] = useKept<MyPage>('mine')
  const [failed, setFailed] = useState(false)
  const load = useCallback(() => getJson<MyPage>('/web/l/page').then(({ data }) => {
    if (data) setMine(data)
    setFailed(!data)
    // setMine каждый раз новая, а работает одинаково: с ней загрузка повторялась бы без конца
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [])
  useEffect(() => { void load() }, [load])
  return { mine, setMine, failed, load }
}
