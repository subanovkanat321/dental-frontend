import type { CSSProperties } from 'react'

/** Параметры адреса страницы записи для фрейма (/c/<код>/embed): услуга и цвет из виджета сайта клиники. */
/** Услуга из ?service=<id> (data-service виджета): шаг «Услуга» сразу пройден. */
export function serviceFromUrl(search = window.location.search): number | null {
  const id = Number(new URLSearchParams(search).get('service'))
  return Number.isInteger(id) && id > 0 ? id : null
}

/**
 * Цвет кнопок записи из ?color=RRGGBB (цвет кнопки виджета на сайте клиники): та же гамма, что у кнопки. Не цвет — null
 * (бирюзовый Tish). Текст — белый или тёмный, что контрастнее: белый на жёлтом не прочитать.
 */
export function accentStyle(search = window.location.search): CSSProperties | null {
  const hex = new URLSearchParams(search).get('color') ?? ''
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return null
  const n = parseInt(hex, 16)
  const lin = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  const lum = 0.2126 * lin[0]! + 0.7152 * lin[1]! + 0.0722 * lin[2]!
  // Белый или тёмный текст — что контрастнее (тёмный — text #0F2A30, яркость ≈ 0,021)
  const white = 1.05 / (lum + 0.05) >= (lum + 0.05) / 0.071
  const color = `#${hex}`
  return {
    '--accent': color,
    '--accent-hover': `color-mix(in srgb, ${color} 86%, black)`,
    '--accent-text': white ? '#FFFFFF' : '#0F2A30',
    '--accent-soft': `color-mix(in srgb, ${color} 12%, white)`,
    '--accent-ink': `color-mix(in srgb, ${color} 70%, black)`,
    '--link': `color-mix(in srgb, ${color} 75%, black)`,
  } as CSSProperties
}
