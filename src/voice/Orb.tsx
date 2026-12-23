import { useEffect, useRef } from 'react'

import { hexRgb, orbTarget, type OrbState, type Rgb } from './orbMath'

const TAU = Math.PI * 2
/** Штрихов в кольце вокруг шара. */
const TICKS = 72

const rgba = (c: Rgb, alpha: number) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`
const mix = (a: Rgb, b: Rgb, k: number): Rgb => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k].map(Math.round) as Rgb

/**
 * Шар «Альтрона» — рисунок на холсте: светящееся ядро, кольцо штрихов и две дуги. Слушает — штрихи растут с голосом
 * человека, думает — дуги бегут быстрее и по кольцу идёт волна, отвечает — внутри ядра волна речи в такт голосу.
 * Цвета — цвет программы и индиго (`--orb-a`, `--orb-b` сцены). Движение здесь и есть сообщение «чья очередь»
 * (DESIGN.md → Motion); при «меньше движения» шар неподвижен и меняется только с состоянием.
 */
export function Orb({ state, level, beat }: {
  state: OrbState
  /** Измеренная громкость 0…1 (микрофон или звук ответа); null — мерить нечем */
  level: () => number | null
  /** Счётчик событий речи (распознанное или произнесённое слово): выросло — шар отвечает лёгким толчком */
  beat?: () => number
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const live = useRef({ state, level, beat, seen: 0, pulse: 0 })
  useEffect(() => {
    const l = live.current
    l.state = state
    l.level = level
    l.beat = beat
  })
  useEffect(() => {
    const el = canvas.current
    // Рисовать нечем (тесты: в jsdom холста нет) — остаётся кнопка без рисунка
    if (!el || typeof CanvasRenderingContext2D === 'undefined') return
    let ctx: CanvasRenderingContext2D | null = null
    try { ctx = el.getContext('2d') } catch { ctx = null }
    if (!ctx) return
    const g = ctx
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    const style = getComputedStyle(el)
    const a = hexRgb(style.getPropertyValue('--orb-a'), [60, 198, 185])
    const b = hexRgb(style.getPropertyValue('--orb-b'), [140, 130, 255])
    const white: Rgb = [255, 255, 255]
    const started = performance.now()
    let raf = 0
    let smooth = 0
    let last = ''
    const draw = (now: number) => {
      const { state: st } = live.current
      const seconds = still ? 0.4 : (now - started) / 1000
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const side = Math.round(Math.min(el.clientWidth, el.clientHeight) * dpr)
      if (side > 0 && (el.width !== side || el.height !== side)) {
        el.width = side
        el.height = side
      }
      const R = el.width / 2
      if (R <= 0) {
        if (!still) raf = requestAnimationFrame(draw)
        return
      }
      const count = live.current.beat?.() ?? 0
      if (count !== live.current.seen) {
        live.current.seen = count
        live.current.pulse = 1
      }
      const pulse = live.current.pulse
      live.current.pulse = pulse * 0.9
      const target = Math.min(1, orbTarget(st, st === 'idle' || st === 'thinking' ? null : live.current.level(), seconds) + pulse * 0.35)
      smooth = still ? target : smooth + (target - smooth) * 0.2
      const speaking = st === 'speaking'
      const thinking = st === 'thinking'
      g.clearRect(0, 0, el.width, el.height)
      g.save()
      g.translate(R, R)
      // 1. Свечение вокруг
      const glow = g.createRadialGradient(0, 0, R * 0.2, 0, 0, R)
      glow.addColorStop(0, rgba(a, 0.26 + smooth * 0.3))
      glow.addColorStop(0.55, rgba(b, 0.08 + smooth * 0.12))
      glow.addColorStop(1, rgba(b, 0))
      g.fillStyle = glow
      g.beginPath()
      g.arc(0, 0, R, 0, TAU)
      g.fill()
      // 2. Кольцо штрихов: длина — громкость, умноженная на свою волну у каждого штриха
      const ring = R * 0.6
      g.lineCap = 'round'
      g.lineWidth = Math.max(1, R * 0.013)
      for (let i = 0; i < TICKS; i++) {
        const angle = (i / TICKS) * TAU - Math.PI / 2
        const wave = thinking ? 0.5 + 0.5 * Math.sin(angle * 3 - seconds * 4.2)
          : 0.5 + 0.5 * Math.sin(i * 1.7 + seconds * 5.1) * Math.sin(i * 0.37 - seconds * 3.3)
        const length = R * (0.03 + (thinking ? 0.06 : 0.19 * smooth) * wave)
        const tone = mix(a, b, 0.5 + 0.5 * Math.sin(angle + seconds * 0.3))
        g.strokeStyle = rgba(tone, st === 'idle' ? 0.3 : 0.35 + 0.65 * wave)
        g.beginPath()
        g.moveTo(Math.cos(angle) * ring, Math.sin(angle) * ring)
        g.lineTo(Math.cos(angle) * (ring + length), Math.sin(angle) * (ring + length))
        g.stroke()
      }
      // 3. Две дуги: думает — бегут быстрее
      const speed = thinking ? 3.2 : 1
      g.lineWidth = Math.max(1, R * 0.008)
      g.strokeStyle = rgba(a, thinking ? 0.85 : 0.45)
      g.beginPath()
      g.arc(0, 0, R * 0.87, seconds * 0.25 * speed, seconds * 0.25 * speed + 1.2)
      g.stroke()
      g.strokeStyle = rgba(b, thinking ? 0.85 : 0.5)
      g.beginPath()
      g.arc(0, 0, R * 0.94, 2 - seconds * 0.4 * speed, 2.7 - seconds * 0.4 * speed)
      g.stroke()
      // 4. Ядро: объём — свет слева сверху, край — индиго
      const core = R * 0.4 * (1 + 0.03 * Math.sin(seconds * 1.6) + 0.1 * smooth)
      const body = g.createRadialGradient(-core * 0.3, -core * 0.35, core * 0.08, 0, 0, core)
      body.addColorStop(0, rgba(white, 0.95))
      body.addColorStop(0.32, rgba(mix(a, white, 0.25), 1))
      body.addColorStop(1, rgba(mix(a, b, speaking ? 0.75 : 0.45), 1))
      g.shadowColor = rgba(a, 0.85)
      // Небольшое: большое размытие тени холста тормозит недорогие телефоны, ореол уже даёт свечение вокруг
      g.shadowBlur = R * (0.1 + smooth * 0.12)
      g.fillStyle = body
      g.beginPath()
      g.arc(0, 0, core, 0, TAU)
      g.fill()
      g.shadowBlur = 0
      // 5. Внутри ядра — волна голоса (слушает и отвечает) или три точки (думает)
      g.save()
      g.beginPath()
      g.arc(0, 0, core * 0.92, 0, TAU)
      g.clip()
      if (thinking) {
        for (let i = -1; i <= 1; i++) {
          const up = 0.5 + 0.5 * Math.sin(seconds * 5 - i * 0.9)
          g.fillStyle = rgba(white, 0.45 + 0.5 * up)
          g.beginPath()
          g.arc(i * core * 0.3, -up * core * 0.08, core * 0.075, 0, TAU)
          g.fill()
        }
      } else if (st !== 'idle') {
        g.lineWidth = Math.max(1.5, R * 0.016)
        for (let line = 0; line < 2; line++) {
          g.strokeStyle = rgba(white, line === 0 ? 0.92 : 0.4)
          g.beginPath()
          for (let step = 0; step <= 40; step++) {
            const u = step / 40
            const x = (u * 2 - 1) * core * 0.78
            const envelope = Math.sin(Math.PI * u)
            const y = Math.sin(u * 11 + seconds * (speaking ? 9 : 5) + line * 1.4) * core * (0.06 + 0.34 * smooth) * envelope
            if (step === 0) g.moveTo(x, y)
            else g.lineTo(x, y)
          }
          g.stroke()
        }
      }
      g.restore()
      g.restore()
      if (!still) raf = requestAnimationFrame(draw)
    }
    if (!still) {
      raf = requestAnimationFrame(draw)
      return () => cancelAnimationFrame(raf)
    }
    // «Меньше движения»: один кадр на состояние
    const timer = window.setInterval(() => {
      if (live.current.state === last) return
      last = live.current.state
      draw(started)
    }, 200)
    draw(started)
    last = live.current.state
    return () => window.clearInterval(timer)
  }, [])
  return <canvas ref={canvas} className="altron-orb-canvas" aria-hidden="true" />
}
