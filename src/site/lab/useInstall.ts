import { useState } from 'react'

import { appInstalled, isIos, isMobile, usePwa } from '../../pwa/pwa'

const LATER = 'tish.lab.install-later'

function wasClosed(): boolean {
  try {
    return localStorage.getItem(LATER) === '1'
  } catch {
    return false
  }
}

/**
 * Как поставить кабинет на экран: button — браузер сам предлагает установку, ios — по шагам в Safari, menu — через меню
 * браузера телефона; null — уже стоит или на этом компьютере нельзя. closed — подсказку на первой странице закрыли.
 */
export function useInstall() {
  const { prompt, installed } = usePwa()
  const [closed, setClosed] = useState(wasClosed)
  const way = installed || appInstalled() ? null : prompt ? 'button' : isIos() ? 'ios' : isMobile() ? 'menu' : null
  const close = () => {
    try {
      localStorage.setItem(LATER, '1')
    } catch {
      // Хранилище закрыто — подсказка вернётся в следующий раз
    }
    setClosed(true)
  }
  return { way, closed, close } as const
}
