import { Component, lazy, Suspense, type ComponentProps, type ReactNode } from 'react'

import { reloadForStaleChunk } from '../lib/staleChunk'

// Карта (Leaflet и файл городов) — своим куском: список и поиск её не ждут
const CatalogMap = lazy(() => import('./map/CatalogMap'))

const TEXTS = {
  ru: { failed: 'Карта не загрузилась — обновите страницу.', list: 'Списком' },
  ky: { failed: 'Карта жүктөлгөн жок — баракты жаңыртыңыз.', list: 'Тизме' },
  en: { failed: 'The map didn’t load — please refresh the page.', list: 'List' },
}

/** Карта каталога: рядом со списком (beside) или вместо него. wait — что показать, пока грузится; не загрузилась — строка на её месте. */
export function SideMap({ wait, ...map }: ComponentProps<typeof CatalogMap> & { wait: ReactNode }) {
  const t = TEXTS[map.lang]
  const failed = (
    <div className="map-failed" role="status">
      <p>{t.failed}</p>
      {map.onList && !map.beside && <button type="button" className="btn small" onClick={map.onList}>{t.list}</button>}
    </div>
  )
  return (
    <MapGuard failed={failed}>
      <Suspense fallback={wait}><CatalogMap {...map} /></Suspense>
    </MapGuard>
  )
}

/** Кусок карты не скачался (сервер обновили, связь пропала) — страница со списком работает дальше. */
class MapGuard extends Component<{ failed: ReactNode; children: ReactNode }, { broken: boolean }> {
  state = { broken: false }

  static getDerivedStateFromError() {
    return { broken: true }
  }

  componentDidCatch(error: unknown) {
    reloadForStaleChunk(error)
  }

  render() {
    return this.state.broken ? this.props.failed : this.props.children
  }
}
