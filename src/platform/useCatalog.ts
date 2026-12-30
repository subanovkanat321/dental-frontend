import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, unwrap, type ApiError, type Schemas } from '../api/client'

type State = Schemas['OtherClinicsState']

const KEY = ['platform-outreach-catalog']

/** «Другие стоматологии» в каталоге tish.kg/clinics: сколько согласившихся видно (сервер, OtherClinics). */
export function useCatalogState() {
  return useQuery({ queryKey: KEY, queryFn: () => unwrap(api.GET('/api/platform/outreach/catalog')) })
}

/** «Клиника согласна» — карточка появляется в каталоге; false — «Убрать из каталога». */
export function useAgreeToCatalog(id: number) {
  const client = useQueryClient()
  return useMutation<State, ApiError, boolean>({
    mutationFn: (agreed) => unwrap(api.PUT('/api/platform/outreach/{id}/catalog', { params: { path: { id } }, body: { agreed } })),
    onSuccess: (state) => {
      client.setQueryData(KEY, state)
      void client.invalidateQueries({ queryKey: ['platform-outreach'], exact: true })
    },
  })
}
