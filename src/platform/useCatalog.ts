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

type OpenMap = Schemas['OtherClinicsOpenMap']

const OPEN_MAP = ['platform-open-map']

/** Слой «с открытой карты» (OpenStreetMap) в каталоге tish.kg: включён ли и какие места в нём (сервер, OpenMapClinics). */
export function useOpenMap() {
  return useQuery({ queryKey: OPEN_MAP, queryFn: () => unwrap(api.GET('/api/platform/outreach/open-map')) })
}

/** Включить слой или выключить: выключенный наружу не выходит вовсе. */
export function useTurnOpenMap() {
  const client = useQueryClient()
  return useMutation<OpenMap, ApiError, boolean>({
    mutationFn: (on) => unwrap(api.PUT('/api/platform/outreach/open-map', { body: { on } })),
    onSuccess: (state) => client.setQueryData(OPEN_MAP, state),
  })
}

/** «Убрать» место с сайта (закрылось, попросили) и «Вернуть». */
export function useHideOpenPlace() {
  const client = useQueryClient()
  return useMutation<OpenMap, ApiError, { id: string; hidden: boolean }>({
    mutationFn: ({ id, hidden }) => unwrap(api.PUT('/api/platform/outreach/open-map/{id}', { params: { path: { id } }, body: { hidden } })),
    onSuccess: (state) => client.setQueryData(OPEN_MAP, state),
  })
}
