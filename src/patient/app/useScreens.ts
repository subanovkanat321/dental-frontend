import { useCallback, useEffect, useRef, useState } from 'react'

import { whenHistorySettled } from '../../lib/back'
import { launchSearch } from '../../lib/deepLink'
import { updateAtSafeMoment } from '../../pwa/version'
import { firstScreen, HOME, type Me, type Screen } from './model'
import { hashOf, screenOf } from './nav'

/** Запуск с просьбой открыть экран (?screen=…, ?doctor=…): она важнее адреса после решётки. */
const askedByLaunch = () => /[?&](screen|doctor)=/.test(launchSearch())

/** Номер экрана в истории браузера; нет — запись не наша. */
const numberOf = (state: unknown): number | null => {
  const n = (state as { pa?: unknown } | null)?.pa
  return typeof n === 'number' ? n : null
}

/**
 * Экраны пациента в истории браузера. Каждый переход — запись истории с номером ({pa: n}) и адресом (#/visits…), сам экран с
 * подробностями (кого записываем, чьи приёмы) — в памяти: это личное, в адрес и в историю его не пишем. «Назад» телефона,
 * браузера и свайп возвращают прошлый экран на прежнее место прокрутки. Окна поверх экрана и шаги мастера записи кладут в историю
 * свои шаги (lib/back) — у них номер тот же, и экран тогда не меняется.
 */
export function useScreens(me: Me, cabinet: boolean) {
  // behind — позади есть экран, открытый в этой странице: «Назад» ведёт на него, а не из приложения
  const [{ screen, behind }, setNow] = useState<{ screen: Screen; behind: boolean }>(() => (
    { screen: (askedByLaunch() ? null : screenOf(window.location.hash)) ?? firstScreen(me, cabinet), behind: false }))
  const [notice, setNotice] = useState('')
  const now = useRef(screen)
  const kept = useRef(new Map<number, { screen: Screen; y: number }>())
  const at = useRef(0)
  /** Что сделать с историей, когда новый экран уже на месте (прошлый к этому времени убрал из неё свои шаги) */
  const later = useRef<(() => void)[]>([])
  /** Подтверждение для экрана, на который возвращаемся («Запись перенесена») */
  const said = useRef('')

  useEffect(() => {
    for (const op of later.current.splice(0)) whenHistorySettled(op)
  })

  const show = useCallback((s: Screen, done: string, from: boolean | null, y = 0) => {
    now.current = s
    setNow((old) => ({ screen: s, behind: from ?? old.behind }))
    setNotice(done)
    if (y) requestAnimationFrame(() => window.scrollTo(0, y))
    else window.scrollTo(0, 0)
    // Другой экран — безопасный момент для тихого обновления (после отрисовки: проверит, что ничего не вводят)
    setTimeout(updateAtSafeMoment, 0)
  }, [])

  useEffect(() => {
    const had = window.history.scrollRestoration
    try { window.history.scrollRestoration = 'manual' } catch { /* старый браузер */ }
    at.current = numberOf(window.history.state) ?? 0
    if (numberOf(window.history.state) == null) window.history.replaceState({ ...(window.history.state as object | null), pa: at.current }, '')
    const onPop = (e: PopStateEvent) => {
      const n = numberOf(e.state)
      if (n === at.current) return // закрылось окно поверх экрана — экран тот же
      const left = kept.current.get(at.current)
      if (left) left.y = window.scrollY
      if (n == null) {
        // Адрес поменяли руками или по обычной ссылке #/…
        const asked = screenOf(window.location.hash)
        if (!asked) return
        at.current += 1
        window.history.replaceState({ pa: at.current }, '')
        kept.current.set(at.current, { screen: asked, y: 0 })
        show(asked, '', left != null)
        return
      }
      at.current = n
      const back = kept.current.get(n) ?? { screen: screenOf(window.location.hash) ?? HOME, y: 0 }
      kept.current.set(n, back)
      show(back.screen, said.current, kept.current.has(n - 1), back.y)
      said.current = ''
    }
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
      try { window.history.scrollRestoration = had } catch { /* старый браузер */ }
    }
  }, [show])

  /** Открыть экран — новый шаг истории. */
  const go = useCallback((s: Screen, done = '') => {
    const from = now.current
    kept.current.set(at.current, { screen: from, y: window.scrollY })
    // Тот же адрес (другой человек в «Приёмах») — та же запись истории: «Назад» не перебирает их по одному
    const same = hashOf(s) === hashOf(from) && s.name === from.name
    later.current.push(() => {
      if (!same) at.current += 1
      kept.current.set(at.current, { screen: s, y: 0 })
      // Параметры запуска (?screen=…) убираем: после обновления страницы они перебили бы адрес экрана
      const url = window.location.pathname + hashOf(s)
      if (same) window.history.replaceState({ pa: at.current }, '', url)
      else window.history.pushState({ pa: at.current }, '', url)
    })
    show(s, done, same ? null : true)
  }, [show])

  /** Вернуться: были на этом экране только что — настоящий шаг назад (прокрутка на месте, история не растёт), иначе — открыть его. */
  const up = useCallback((s: Screen, done = '') => {
    const before = kept.current.get(at.current - 1)?.screen
    if (before && hashOf(before) === hashOf(s)) {
      said.current = done
      window.history.back()
    } else go(s, done)
  }, [go])

  /** Экран вместо нынешнего: записались или отменили — возвращаться «назад» туда незачем. */
  const instead = useCallback((s: Screen, done = '') => {
    later.current.push(() => {
      kept.current.set(at.current, { screen: s, y: 0 })
      window.history.replaceState({ pa: at.current }, '', window.location.pathname + hashOf(s))
    })
    show(s, done, null)
  }, [show])

  const back = useCallback(() => window.history.back(), [])
  return { screen, notice, setNotice, go, up, instead, back: behind ? back : null }
}
