/**
 * Талон на приём картинкой PNG (владелец 2026-12-21: «один маленький лист, лучше картинкой, а не PDF»). Рисуем сами на
 * canvas, а не снимаем страницу: так результат один и тот же в Safari, Chrome и Telegram и не зависит от стилей экрана.
 * Раскладка ({@link layoutTicket}) отдельно от рисования: её проверяют тесты без canvas. Шрифты — системные.
 * Имени и телефона пациента на талоне нет — его можно показать и переслать.
 */

export type TicketData = {
  clinic: string
  address?: string | null
  phones?: string[] | null
  title: string
  pending?: string | null
  when: string
  doctorLabel: string
  doctor?: string | null
  serviceLabel: string
  service?: string | null
  memo: string
  /** адрес карты клиники — из него QR «Как добраться»; нет — без QR */
  mapUrl?: string | null
  routeCaption: string
}

/** Одна строка или значок на листе: координаты в логических точках (ширина WIDTH). */
export type Op =
  | { kind: 'text'; text: string; x: number; y: number; font: string; align: 'left' | 'center'; color: string }
  | { kind: 'rule'; y: number }
  | { kind: 'qr'; y: number; size: number }

export const WIDTH = 360
const PAD = 24
const MONO = "ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace"
const INK = '#1c2528'
const MUTED = '#4c6268'

/** Ширина текста в данном шрифте; в тестах — подставная (длина строки × 8). */
export type Measure = (text: string, font: string) => number

/** Разбить текст на строки не шире maxWidth; длиннее слово — по буквам. */
export function wrap(text: string, font: string, maxWidth: number, measure: Measure): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word
    if (measure(next, font) <= maxWidth) {
      line = next
      continue
    }
    if (line) lines.push(line)
    line = ''
    let rest = word
    while (measure(rest, font) > maxWidth) {
      let cut = rest.length - 1
      while (cut > 1 && measure(rest.slice(0, cut), font) > maxWidth) cut -= 1
      lines.push(rest.slice(0, cut))
      rest = rest.slice(cut)
    }
    line = rest
  }
  if (line) lines.push(line)
  return lines
}

export function layoutTicket(d: TicketData, measure: Measure): { ops: Op[]; height: number } {
  const ops: Op[] = []
  const inner = WIDTH - PAD * 2
  let y = PAD
  const text = (value: string, font: string, size: number, opts: { align?: 'left' | 'center'; color?: string; gap?: number } = {}) => {
    const align = opts.align ?? 'left'
    for (const line of wrap(value, font, inner, measure)) {
      y += size
      ops.push({ kind: 'text', text: line, x: align === 'center' ? WIDTH / 2 : PAD, y, font, align, color: opts.color ?? INK })
      y += Math.round(size * 0.35)
    }
    y += opts.gap ?? 4
  }
  const rule = () => {
    y += 4
    ops.push({ kind: 'rule', y })
    y += 12
  }
  text(d.clinic, `700 20px ${MONO}`, 20, { align: 'center' })
  if (d.address) text(d.address, `13px ${MONO}`, 13, { align: 'center', color: MUTED })
  if (d.phones?.length) text(d.phones.join(', '), `13px ${MONO}`, 13, { align: 'center', color: MUTED })
  rule()
  text(d.title, `700 20px ${MONO}`, 20, { align: 'center', gap: 8 })
  if (d.pending) text(d.pending, `13px ${MONO}`, 13, { align: 'center', color: MUTED, gap: 8 })
  text(d.when, `700 20px ${MONO}`, 20, { gap: 10 })
  if (d.doctor) text(`${d.doctorLabel}: ${d.doctor}`, `16px ${MONO}`, 16)
  if (d.service) text(`${d.serviceLabel}: ${d.service}`, `16px ${MONO}`, 16)
  rule()
  text(d.memo, `13px ${MONO}`, 13, { color: MUTED, gap: 8 })
  if (d.mapUrl) {
    const size = 120
    y += 4
    ops.push({ kind: 'qr', y, size })
    y += size + 6
    text(d.routeCaption, `12px ${MONO}`, 12, { align: 'center', color: MUTED })
  }
  return { ops, height: y + PAD - 8 }
}

/** Нарисовать талон и отдать PNG шириной 1080 точек (×3): читается и на экране телефона, и при пересылке. */
export async function ticketPng(d: TicketData): Promise<Blob> {
  const scale = 3
  const probe = document.createElement('canvas').getContext('2d')
  if (!probe) throw new Error('canvas недоступен')
  const { ops, height } = layoutTicket(d, (value, font) => {
    probe.font = font
    return probe.measureText(value).width
  })
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH * scale
  canvas.height = Math.ceil(height) * scale
  const g = canvas.getContext('2d')
  if (!g) throw new Error('canvas недоступен')
  g.scale(scale, scale)
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, WIDTH, height)
  for (const op of ops) {
    if (op.kind === 'text') {
      g.font = op.font
      g.fillStyle = op.color
      g.textAlign = op.align
      g.fillText(op.text, op.x, op.y)
    } else if (op.kind === 'rule') {
      g.strokeStyle = '#9aa9ad'
      g.lineWidth = 2
      g.setLineDash([2, 4])
      g.beginPath()
      g.moveTo(PAD, op.y)
      g.lineTo(WIDTH - PAD, op.y)
      g.stroke()
      g.setLineDash([])
    }
  }
  const qr = ops.find((op) => op.kind === 'qr')
  if (qr?.kind === 'qr' && d.mapUrl) {
    const { encode } = await import('uqr')
    const { data, size } = encode(d.mapUrl, { ecc: 'M', border: 1 })
    const cell = qr.size / size
    const left = (WIDTH - qr.size) / 2
    g.fillStyle = '#0F2A30'
    data.forEach((row, r) => row.forEach((on, c) => {
      if (on) g.fillRect(left + c * cell, qr.y + r * cell, Math.ceil(cell * scale) / scale, Math.ceil(cell * scale) / scale)
    }))
  }
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('не вышло нарисовать талон'))), 'image/png')
  })
}
