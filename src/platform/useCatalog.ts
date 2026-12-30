import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, unwrap, type ApiError, type Schemas } from '../api/client'

type State = Schemas['OtherClinicsState']

const KEY = ['platform-outreach-catalog']

/** «Другие стоматологии» в каталоге tish.kg/clinics: включено ли и сколько клиник видно (сервер, OtherClinics). */
export function useCatalogState() {
  return useQuery({ queryKey: KEY, queryFn: () => unwrap(api.GET('/api/platform/outreach/catalog')) })
}

export function useCatalogTurn() {
  const client = useQueryClient()
  return useMutation<State, ApiError, boolean>({
    mutationFn: (on) => unwrap(api.PUT('/api/platform/outreach/catalog', { body: { on } })),
    onSuccess: (state) => client.setQueryData(KEY, state),
  })
}

/** «Убрать из каталога tish.kg» одну клинику и вернуть. */
export function useHideFromCatalog(id: number) {
  const client = useQueryClient()
  return useMutation<State, ApiError, boolean>({
    mutationFn: (hidden) => unwrap(api.PUT('/api/platform/outreach/{id}/catalog', { params: { path: { id } }, body: { hidden } })),
    onSuccess: (state) => {
      client.setQueryData(KEY, state)
      void client.invalidateQueries({ queryKey: ['platform-outreach'], exact: true })
    },
  })
}
