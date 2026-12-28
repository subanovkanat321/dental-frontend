import { useRef, useState } from 'react'

import type { GeoPoint } from './catalogFilter'
import { telegram } from './telegram'
import { telegramHears } from './telegramBridge'

/**
 * «📍 Рядом со мной» в каталоге /clinics и в поиске Mini App: где пациент — спрашиваем у Telegram (Mini App, Bot API 8.0)
 * или у браузера, держим только в памяти страницы. Не сохраняем (ни localStorage, ни адрес) и не отправляем на сервер:
 * расстояние и порядок считает lib/catalogFilter у пациента.
 */
export type NearState = { status: 'off' } | { status: 'asking' } | { status: 'denied' } | { status: 'on'; point: GeoPoint }

/** Где пациент: Telegram, если умеет, иначе браузер. null — не разрешил или нет геолокации. */
export function locate(): Promise<GeoPoint | null> {
  const lm = telegramHears() ? telegram()?.LocationManager : undefined
  if (lm) {
    return new Promise((resolve) => {
      const get = () => lm.getLocation((d) => resolve(d ? { lat: d.latitude, lon: d.longitude } : null))
      if (lm.isInited) get()
      else lm.init(get)
    })
  }
  if (!('geolocation' in navigator)) return Promise.resolve(null)
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 5 * 60_000 },
    )
  })
}

/** Кнопка «Рядом со мной»: включить — спросить геопозицию, выключить — забыть её. */
export function useNearMe() {
  const [state, setState] = useState<NearState>({ status: 'off' })
  // Номер запроса: выключили, пока Telegram или браузер ещё спрашивали, — поздний ответ уже не включает «рядом»
  const asked = useRef(0)
  const off = () => {
    asked.current += 1
    setState({ status: 'off' })
  }
  const toggle = async () => {
    if (state.status === 'on' || state.status === 'asking') {
      off()
      return
    }
    const id = ++asked.current
    setState({ status: 'asking' })
    const point = await locate()
    if (id === asked.current) setState(point ? { status: 'on', point } : { status: 'denied' })
  }
  return { state, point: state.status === 'on' ? state.point : null, toggle, off }
}
