import { useCallback, useEffect, useState } from 'react'

import type { Schemas } from '../../api/client'
import { getJson } from '../web'

export type LabChannel = Schemas['CommunityServiceChannelView']

/** Непрочитанное видно на любом экране; чаще незачем — в открытой теме свой опрос. */
const EVERY = 60_000

/** Темы «Сообщества» с непрочитанным и последним сообщением. Не загрузились — просто пусто: кабинет работает и без них. */
export function useLabChannels(): [channels: LabChannel[], reload: () => void] {
  const [channels, setChannels] = useState<LabChannel[]>([])
  const load = useCallback(() => {
    if (document.visibilityState !== 'visible') return
    void getJson<LabChannel[]>('/web/l/community/channels').then((r) => { if (r.data) setChannels(r.data) })
  }, [])
  useEffect(() => {
    load()
    const timer = window.setInterval(load, EVERY)
    document.addEventListener('visibilitychange', load)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', load)
    }
  }, [load])
  return [channels, load]
}
