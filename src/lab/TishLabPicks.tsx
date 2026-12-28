import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, unwrap, type ApiError } from '../api/client'
import { LAB, type Lab } from './api'

const MAX = 6

/**
 * «＋ Новая лаборатория»: лаборатории, которые уже в Tish, — одной кнопкой, без названия и номера (владелец 2026-12-28: «и также
 * наоборот»). Наряд придёт им прямо в кабинет. Все с прайсом и фото работ — «Справочник города».
 */
export function TishLabPicks({ onAdded }: { onAdded: (lab: Lab) => void }) {
  const client = useQueryClient()
  const sites = useQuery({
    queryKey: ['city-directory', 'tish-labs'],
    queryFn: () => unwrap(api.GET('/api/labs/sites', { params: { query: {} } })),
    staleTime: 60_000,
  })
  const add = useMutation<Lab | undefined, ApiError, string>({
    mutationFn: async (code) => {
      const joined = await unwrap(api.POST('/api/labs/invite', { body: { code } }))
      const labs = await client.fetchQuery({ queryKey: [...LAB, 'labs', false], queryFn: () => unwrap(api.GET('/api/labs', { params: { query: { all: false } } })), staleTime: 0 })
      return labs.find((l) => l.id === joined.labId)
    },
    onSuccess: (lab) => {
      void client.invalidateQueries({ queryKey: ['city-directory'] })
      void client.invalidateQueries({ queryKey: LAB })
      if (lab) onAdded(lab)
    },
  })
  const fresh = (sites.data ?? []).filter((l) => !l.added).slice(0, MAX)
  if (fresh.length === 0) return null
  return (
    <div className="tish-lab-picks" role="group" aria-label="Уже в Tish">
      <p className="hint small">Уже в Tish — нажмите, и наряд сразу придёт в кабинет лаборатории:</p>
      <div className="chips">
        {fresh.map((l) => (
          <button key={l.code} type="button" className="chip" disabled={add.isPending} onClick={() => add.mutate(l.code)}>＋ {l.name}{l.city ? `, ${l.city}` : ''}</button>
        ))}
      </div>
      {add.error && <p className="error" role="alert">{add.error.message}</p>}
    </div>
  )
}
