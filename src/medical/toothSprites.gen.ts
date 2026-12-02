// Создано scripts/tooth-sprites.mjs — не править руками: node scripts/tooth-sprites.mjs
/**
 * Спрайты зубов (src/assets/teeth): порядок форм в полосе, размер клетки (px) и где на картинке вида сбоку
 * (в единицах рисунка 40 × 72) шейка, кончик коронки и середина коронки с полушириной — к ним привязаны
 * пометки состояния (кариес, пломба, коронка, поверхности).
 */
export const SPRITE_ORDER = ["incisorUpperCentral","incisorUpperLateral","canineUpper","premolarUpper","molarUpper","incisorLower","canineLower","premolarLower","molarLower"] as const

export type SpriteShape = (typeof SPRITE_ORDER)[number]

export const SIDE_CELL = {"w":120,"h":216} as const
export const TOP_CELL = 200

export const SPRITE_META: Record<SpriteShape, { neck: number; tip: number; cx: number; hw: number }> = {
  incisorUpperCentral: {
    neck: 40.2,
    tip: 69.1,
    cx: 20,
    hw: 11.6
  },
  incisorUpperLateral: {
    neck: 40.2,
    tip: 66.3,
    cx: 20,
    hw: 10.2
  },
  canineUpper: {
    neck: 40.2,
    tip: 69.2,
    cx: 20.1,
    hw: 10.6
  },
  premolarUpper: {
    neck: 40.2,
    tip: 61.5,
    cx: 20,
    hw: 9.3
  },
  molarUpper: {
    neck: 40.2,
    tip: 60.6,
    cx: 20,
    hw: 15.9
  },
  incisorLower: {
    neck: 31.8,
    tip: 5.7,
    cx: 20,
    hw: 7.5
  },
  canineLower: {
    neck: 31.8,
    tip: 1.5,
    cx: 20,
    hw: 9.6
  },
  premolarLower: {
    neck: 31.8,
    tip: 10.5,
    cx: 20,
    hw: 9.3
  },
  molarLower: {
    neck: 31.8,
    tip: 12.8,
    cx: 20,
    hw: 15.9
  }
}
