import { useEffect, useState } from 'react'

import type { Schemas } from '../api/client'
import { whenHistorySettled } from '../lib/back'
import { getJson } from './web'

export type Place = Schemas['CityPlacesPlace']
export type LabCard = Schemas['LabSitesCard']
export type PlacesTab = 'clinics' | 'shops' | 'doctors'

type Places = Schemas['CityPlacesPlaces']

export const isShop = (p: Place) => p.kinds.includes('SHOP')
export const forDoctors = (p: Place) => p.kinds.some((k) => k !== 'SHOP')

/** Магазины, лаборатории и склады города — для вкладок каталога; пока грузится или ошибка — пусто, вкладок нет. */
export function useCityPlaces(): Places {
  const [places, setPlaces] = useState<Places>({ labs: [], places: [] })
  useEffect(() => {
    void getJson<Places>('/web/places').then(({ data }) => { if (data) setPlaces(data) })
  }, [])
  return places
}

/** Вкладка каталога в адресе (/clinics?tab=shops): ссылкой на магазины можно поделиться. */
export function tabFromUrl(): PlacesTab {
  const tab = new URLSearchParams(window.location.search).get('tab')
  return tab === 'shops' || tab === 'doctors' ? tab : 'clinics'
}

/** Открыта ли карта (/clinics?view=map) — ссылкой на карту тоже можно поделиться. */
export const mapFromUrl = () => new URLSearchParams(window.location.search).get('view') === 'map'

export function mapToUrl(on: boolean) {
  const write = () => {
    const url = new URL(window.location.href)
    if (on) url.searchParams.set('view', 'map')
    else url.searchParams.delete('view')
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url)
  }
  // Карта на телефоне, закрываясь, убирает свой шаг «назад» из истории (lib/back) — адрес правим после этого: иначе `?view=map`
  // вернулся бы вместе с прежней записью, и обновление страницы снова открыло бы карту
  if (on) write()
  else whenHistorySettled(write)
}

export function tabToUrl(tab: PlacesTab) {
  const url = new URL(window.location.href)
  if (tab === 'clinics') url.searchParams.delete('tab')
  else url.searchParams.set('tab', tab)
  if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url)
}
