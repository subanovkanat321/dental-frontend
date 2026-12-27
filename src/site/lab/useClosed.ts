import { useState } from 'react'

function read(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

/** Подсказку закрыли — на этом устройстве она больше не появится. */
export function useClosed(key: string): [closed: boolean, close: () => void] {
  const [closed, setClosed] = useState(() => read(key))
  return [closed, () => {
    try {
      localStorage.setItem(key, '1')
    } catch {
      // Хранилище закрыто — подсказка вернётся в следующий раз
    }
    setClosed(true)
  }]
}
