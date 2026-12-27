import { appInstalled, isIos, isMobile, usePwa } from '../../pwa/pwa'
import { useClosed } from './useClosed'

/**
 * Как поставить кабинет на экран: button — браузер сам предлагает установку, ios — по шагам в Safari, menu — через меню
 * браузера телефона; null — уже стоит или на этом компьютере нельзя. closed — подсказку на первой странице закрыли.
 */
export function useInstall() {
  const { prompt, installed } = usePwa()
  const [closed, close] = useClosed('tish.lab.install-later')
  const way = installed || appInstalled() ? null : prompt ? 'button' : isIos() ? 'ios' : isMobile() ? 'menu' : null
  return { way, closed, close } as const
}
