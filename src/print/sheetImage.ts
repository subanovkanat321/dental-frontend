import { toSvg } from 'html-to-image'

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
 * iPhone «бесконечно готовил картинку» (владелец 2026-12-10) — две ловушки html-to-image в Safari, обе обходим сами:
 * 1) рисунки зубов — SVG `<image>` со ссылкой на спрайт; html-to-image подменяет ссылку на data: в отсоединённой копии и
 *    ждёт onload, а Safari у отсоединённого SVG-`<image>` событие не шлёт никогда. Поэтому картинки (зубы, логотип)
 *    заранее встраиваем data:-ссылками в копию, пока она в документе, — такие html-to-image не трогает (embedImages);
 * 2) готовый SVG html-to-image грузит через img.decode(), а Safari для SVG decode() порой отклоняет — и обещание не
 *    завершается вовсе. Поэтому берём только SVG (toSvg) и рисуем на холст сами: onload/onerror, без decode().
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
    await Promise.all([fontsReady(), embedPictures(copy)])
    const width = copy.offsetWidth
    const height = copy.offsetHeight
    const ratio = pixelRatioFor(width, height)
    const svg = await toSvg(copy, { backgroundColor: '#ffffff', width, height })
    const img = await loadImage(svg)
    // Safari первый раз рисует SVG без шрифтов и картинок — даём ему кадр и рисуем ещё раз
    if (webkit()) {
      drawOn(img, width, height, ratio)
      await wait(300)
    }
    return await canvasBlob(drawOn(img, width, height, ratio))
  } finally {
    host.remove()
  }
}

function drawOn(img: HTMLImageElement, width: number, height: number, ratio: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * ratio)
  canvas.height = Math.round(height * ratio)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Нет холста')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvas
}

function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Не получилось нарисовать лист'))), 'image/png'))
}

/** Картинка по адресу — только onload/onerror (без decode(): в Safari для SVG он может не завершиться). */
function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Картинка листа не загрузилась'))
    img.src = src
  })
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Сколько ждём одну картинку листа (логотип, спрайт зубов); не загрузилась — рисуем лист без неё. */
const PICTURE_MS = 5000

/**
 * Зубы (SVG `<image>`) и логотип (`<img>`) — встроить data:-ссылками, пока копия в документе. Одинаковые адреса
 * (спрайт зубов на всех 32 зубах) качаем один раз. Не скачалось — убираем картинку, лист рисуем без неё.
 */
async function embedPictures(root: HTMLElement) {
  const cache = new Map<string, Promise<string | null>>()
  const dataUrl = (url: string) => {
    if (!cache.has(url)) cache.set(url, Promise.race([toDataUrl(url), wait(PICTURE_MS).then(() => null)]).catch(() => null))
    return cache.get(url)!
  }
  const jobs: Promise<void>[] = []
  root.querySelectorAll<SVGImageElement>('image').forEach((el) => {
    const url = el.getAttribute('href') ?? el.getAttribute('xlink:href') ?? ''
    if (!url || url.startsWith('data:')) return
    jobs.push(dataUrl(url).then((d) => {
      if (!d) { el.remove(); return }
      el.removeAttribute('xlink:href')
      el.setAttribute('href', d)
    }))
  })
  root.querySelectorAll<HTMLImageElement>('img').forEach((el) => {
    const url = el.currentSrc || el.src
    if (!url || url.startsWith('data:')) return
    jobs.push(dataUrl(url).then((d) => {
      if (!d) { el.remove(); return }
      el.srcset = ''
      el.src = d
    }))
  })
  await Promise.all(jobs)
}

async function toDataUrl(url: string): Promise<string | null> {
  const res = await fetch(url, { credentials: 'same-origin' })
  if (!res.ok) return null
  const blob = await res.blob()
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null)
    reader.onerror = () => resolve(null)
    reader.readAsDataURL(blob)
  })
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
  'stroke-linecap', 'stop-color', 'opacity', 'mix-blend-mode', 'vector-effect', 'display', 'visibility', 'color'] as const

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
