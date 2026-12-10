import { toBlob } from 'html-to-image'

/**
 * Лист печати (`.print-sheet`) картинкой PNG — «📷 Отправить листом». Грузится отдельным кусочком только по нажатию
 * (import('./sheetImage')): кто листом не отправляет, тот его и не скачивает.
 *
 * Как рисуем: копию листа кладём за край экрана в `.sheet-capture` — там он всегда шириной A4 (794 точки CSS), даже на
 * телефоне, где на экране лист ужат (print.css), и не короче листа A4. html-to-image переносит в копию вычисленные стили
 * каждого элемента, шрифты (Golos Text, Geologica) встраивает из наших же @font-face, всё вместе — SVG с foreignObject,
 * которое браузер рисует на canvas → PNG. Рисунки зубов — встроенный SVG, их браузер рисует как есть. Плотность ×2 —
 * текст в мессенджере читается при увеличении.
 *
 * Одно «но»: стили SVG-деталей html-to-image не переносит — без них зубы вышли бы чёрными силуэтами (цвета — классами и
 * переменными --tooth-*). Поэтому до рисования сами вписываем в каждую деталь рисунка её вычисленные fill, stroke и т. п.
 *
 * Safari (и Telegram на iPhone) с первого раза иногда рисует без шрифтов — там рисуем дважды, берём второй.
 *
 * iPhone не рисует холст больше ~16,7 млн точек (4096 × 4096): длинный план ×2 туда не влезал бы — картинка вышла бы
 * пустой или не вышла. Поэтому плотность ×2 только пока лист влезает в MAX_PIXELS, длиннее — плотность меньше (pixelRatio).
 * Шрифты ждём не дольше FONTS_MS: на iPhone document.fonts.ready иногда не приходит вовсе.
 */
export async function sheetPng(sheet: HTMLElement): Promise<Blob> {
  const host = document.createElement('div')
  host.className = 'sheet-capture'
  host.setAttribute('aria-hidden', 'true')
  const copy = sheet.cloneNode(true) as HTMLElement
  host.appendChild(copy)
  document.body.appendChild(host)
  try {
    inlineSvgStyles(copy)
    await fontsReady()
    const width = copy.offsetWidth
    const height = copy.offsetHeight
    const options = {
      pixelRatio: pixelRatioFor(width, height),
      backgroundColor: '#ffffff',
      width,
      height,
    }
    let blob = await toBlob(copy, options)
    if (webkit()) blob = await toBlob(copy, options)
    if (!blob) throw new Error('Не получилось нарисовать лист')
    return blob
  } finally {
    host.remove()
  }
}

/** Предел холста с запасом: iPhone — 16 777 216 точек (4096 × 4096). */
export const MAX_PIXELS = 16_000_000
const FONTS_MS = 3000

/** Плотность картинки: ×2, но чтобы холст (ширина × высота × плотность²) не вышел за MAX_PIXELS. */
export function pixelRatioFor(width: number, height: number): number {
  const area = Math.max(1, width) * Math.max(1, height)
  return Math.min(2, Math.sqrt(MAX_PIXELS / area))
}

function fontsReady(): Promise<unknown> {
  const ready = document.fonts?.ready
  if (!ready) return Promise.resolve()
  return Promise.race([ready, new Promise((resolve) => setTimeout(resolve, FONTS_MS))])
}

/** Что рисует SVG: цвета, обводка, пунктир, прозрачность — из CSS (классы, data-state, переменные) прямо в style детали. */
const SVG_PROPS = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-opacity', 'stroke-linejoin',
  'stroke-linecap', 'opacity', 'vector-effect', 'display', 'visibility', 'color'] as const

function inlineSvgStyles(root: HTMLElement) {
  root.querySelectorAll<SVGElement>('svg, svg *').forEach((el) => {
    const css = getComputedStyle(el)
    for (const prop of SVG_PROPS) {
      const value = css.getPropertyValue(prop)
      if (value) el.style.setProperty(prop, value)
    }
  })
}

function webkit(): boolean {
  const ua = navigator.userAgent
  return /AppleWebKit/.test(ua) && !/Chrome|Chromium|Android/.test(ua)
}
