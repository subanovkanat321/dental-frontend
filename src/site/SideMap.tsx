import { Component, lazy, Suspense, type ComponentProps, type ReactNode } from 'react'

import { reloadForStaleChunk } from '../lib/staleChunk'

// Карта (Leaflet и файл городов) — своим куском: список и поиск её не ждут
const CatalogMap = lazy(() => import('./map/CatalogMap'))

type Props = ComponentProps<typeof CatalogMap>

/** Карта каталога: рядом со списком (beside) или во весь экран телефона. Не загрузилась — строка на её месте, страница работает. */
export function SideMap({ wait, failed, ...map }: Props & { wait: ReactNode; failed: string }) {
  return (
    <MapGuard failed={failed}>
      <Suspense fallback={wait}><CatalogMap {...map} /></Suspense>
    </MapGuard>
  )
}

class MapGuard extends Component<{ failed: string; children: ReactNode }, { broken: boolean }> {
  state = { broken: false }

  static getDerivedStateFromError() {
    return { broken: true }
  }

  componentDidCatch(error: unknown) {
    reloadForStaleChunk(error)
  }

  render() {
    return this.state.broken ? <p className="map-failed" role="status">{this.props.failed}</p> : this.props.children
  }
}
