import { useSyncExternalStore } from 'react'

import sideUrl from '../assets/teeth/side.webp'
import topUrl from '../assets/teeth/top.webp'
import { isPrimaryTooth } from './dentition'
import { SIDE_CELL, SPRITE_CANALS, SPRITE_META, SPRITE_ORDER, TOP_CELL, type SpriteShape } from './toothSprites.gen'

/**
 * Картинки зубов для формулы: две полосы по девять форм, отрисованные из 3D-атласа один раз заранее
 * (scripts/tooth-sprites.mjs). Здесь — какая форма у номера FDI, где она в полосе, зеркалить ли, и загрузились
 * ли картинки (нет — формула рисует схематичный зуб, ToothSchematic).
 */

export { SIDE_CELL, SPRITE_CANALS, SPRITE_META, TOP_CELL, type SpriteShape }
export const SIDE_URL = sideUrl
export const TOP_URL = topUrl
export const SPRITE_COUNT = SPRITE_ORDER.length

export function isUpperJaw(n: number): boolean {
  const q = Math.floor(n / 10)
  return q === 1 || q === 2 || q === 5 || q === 6
}

/** Форма картинки по номеру: у молочных 4 и 5 — моляры (премоляров у молочного прикуса нет). */
export function spriteShape(n: number): SpriteShape {
  const up = isUpperJaw(n)
  const pos = n % 10
  if (pos === 1) return up ? 'incisorUpperCentral' : 'incisorLower'
  if (pos === 2) return up ? 'incisorUpperLateral' : 'incisorLower'
  if (pos === 3) return up ? 'canineUpper' : 'canineLower'
  if (pos <= 5 && !isPrimaryTooth(n)) return up ? 'premolarUpper' : 'premolarLower'
  return up ? 'molarUpper' : 'molarLower'
}

export function spriteIndex(shape: SpriteShape): number {
  return SPRITE_ORDER.indexOf(shape)
}

/**
 * Картинки нарисованы для зубов правой верхней (1-я четверть) и левой нижней (3-я) — зубы чётных четвертей
 * (и молочных 6, 8) — их зеркало по горизонтали.
 */
export function isMirrored(n: number): boolean {
  return Math.floor(n / 10) % 2 === 0
}

/** Молочный мельче, зуб мудрости чуть меньше первого моляра. */
export function spriteScale(n: number): number {
  if (isPrimaryTooth(n)) return 0.78
  return n % 10 === 8 ? 0.92 : 1
}

type Status = 'loading' | 'ok' | 'failed'

/**
 * Загрузились ли картинки: один раз на страницу. Пока грузятся — рисуем их (браузер покажет, как придут); ошибка —
 * `useOk` даёт false, и рисуем проще: карта зубов — схемой, ряд на листе плана (toothRow.ts) — картинками карты.
 */
export function pictures(urls: readonly string[]) {
  let status: Status = 'loading'
  let started = false
  const listeners = new Set<() => void>()
  const set = (s: Status) => {
    status = s
    for (const l of listeners) l()
  }
  const start = () => {
    if (started || typeof Image === 'undefined') return
    started = true
    let left = urls.length
    for (const url of urls) {
      const img = new Image()
      img.onload = () => {
        if (--left === 0 && status === 'loading') set('ok')
      }
      img.onerror = () => set('failed')
      img.src = url
    }
  }
  const subscribe = (l: () => void) => {
    start()
    listeners.add(l)
    return () => listeners.delete(l)
  }
  return { useOk: () => useSyncExternalStore(subscribe, () => status !== 'failed', () => true), set }
}

const sprites = pictures([sideUrl, topUrl])

/** false — картинки зубов не загрузились (нет сети, блокировщик): рисовать схему. */
export const useSpritesOk = sprites.useOk

/** Для тестов: как будто картинки не загрузились / снова загружаются. */
export const setSpriteStatusForTest = sprites.set
