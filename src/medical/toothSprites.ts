import { useSyncExternalStore } from 'react'

import topUrl from '../assets/teeth/top.webp'
import { isPrimaryTooth } from './dentition'
import { TOOTH_FORMS, TOP_BOX, TOP_CELL, type ToothForm } from './toothSprites.gen'

/**
 * Картинки зубов — одни и те же на карте, в приёме, в плане и у пациента; нарисованы из 3D-моделей заранее
 * (scripts/tooth-sprites.mjs). Здесь — какая картинка у номера FDI, зеркалить ли её и загрузились ли картинки (нет — рисуем
 * схематичный зуб, ToothSchematic).
 */
const FILES = import.meta.glob<string>('../assets/teeth/[ul][1-8].webp', { eager: true, query: '?url', import: 'default' })

export function isUpperJaw(n: number): boolean {
  const q = Math.floor(n / 10)
  return q === 1 || q === 2 || q === 5 || q === 6
}

/**
 * Картинки нарисованы для зубов правой верхней (1-я четверть) и левой нижней (3-я) — зубы чётных четвертей
 * (и молочных 6, 8) — их зеркало по горизонтали.
 */
export function isMirrored(n: number): boolean {
  return Math.floor(n / 10) % 2 === 0
}

/** Молочные — формой постоянных, мельче: место от середины → чья форма и масштаб (4 и 5 у молочных — моляры). */
const PRIMARY: Record<number, [number, number]> = { 1: [1, 0.78], 2: [2, 0.78], 3: [3, 0.8], 4: [6, 0.68], 5: [6, 0.82] }

export type ToothArt = ToothForm & { shape: string; url: string; scale: number }
const ready = new Map<number, ToothArt>()

/** Зуб сбоку, с корнями: картинка, её разметка и масштаб. У каждого места в челюсти — своя форма. */
export function toothArt(n: number): ToothArt {
  const known = ready.get(n)
  if (known) return known
  const [form, scale] = isPrimaryTooth(n) ? PRIMARY[n % 10]! : [n % 10, 1]
  const shape = `${isUpperJaw(n) ? 'u' : 'l'}${form}` as keyof typeof TOOTH_FORMS
  const art: ToothArt = { ...TOOTH_FORMS[shape], shape, url: FILES[`../assets/teeth/${shape}.webp`]!, scale }
  ready.set(n, art)
  return art
}

export type TopShape = keyof typeof TOP_BOX
const TOPS = Object.keys(TOP_BOX) as TopShape[]

/** Форма вида сверху по номеру: у молочных 4 и 5 — моляры (премоляров у молочного прикуса нет). */
export function topShape(n: number): TopShape {
  const up = isUpperJaw(n)
  const pos = n % 10
  if (pos === 1) return up ? 'incisorUpperCentral' : 'incisorLower'
  if (pos === 2) return up ? 'incisorUpperLateral' : 'incisorLower'
  if (pos === 3) return up ? 'canineUpper' : 'canineLower'
  if (pos <= 5 && !isPrimaryTooth(n)) return up ? 'premolarUpper' : 'premolarLower'
  return up ? 'molarUpper' : 'molarLower'
}

/** Где в клетке top.webp сам зуб: x, y, ширина, глубина — px. */
export const topBox = (n: number) => TOP_BOX[topShape(n)]

/** Полоса вида сверху: адрес, размеры и клетка зуба — viewBox вложенного svg обрезает соседей. */
export const TOP = { url: topUrl, cell: TOP_CELL, width: TOP_CELL * TOPS.length }
export const topCell = (n: number) => `${TOPS.indexOf(topShape(n)) * TOP_CELL} 0 ${TOP_CELL} ${TOP_CELL}`

type Status = 'loading' | 'ok' | 'failed'

/**
 * Загрузились ли картинки: один раз на страницу. Пока грузятся — рисуем их (браузер покажет, как придут); ошибка —
 * `useOk` даёт false, и рисуем схему.
 */
function pictures(urls: readonly string[]) {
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

const side = pictures(Object.values(FILES))
const top = pictures([topUrl])

/** false — картинки зубов сбоку не загрузились (нет сети, блокировщик): рисовать схему. */
export const useTeethOk = side.useOk

/** false — не загрузился вид сверху. */
export const useTopOk = top.useOk

/** Для тестов: как будто картинки не загрузились / снова загружаются. */
export const setTeethStatusForTest = side.set
