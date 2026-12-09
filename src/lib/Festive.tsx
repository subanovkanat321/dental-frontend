import { useEffect, useRef, useState } from 'react'

import { FESTIVE_EVENT, festiveHidden, FLAKES, isNewYearSeason } from './season'
import './festive.css'

const reducedMotion = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
const phone = () => typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 760px)').matches


/**
 * Новогоднее оформление (2026-12-09): тонкая гирлянда по верхнему краю и редкий снег в полосе шапки — с 20.12 по 10.01
 * (lib/season.ts), сами по датам. Нет, если клиника выключила («О клинике», clinic.festiveOff) или сотрудник скрыл у себя
 * («Я → Оформление»). Снег — крошечный canvas без библиотек: спит, пока вкладка скрыта, и не рисуется при
 * prefers-reduced-motion (гирлянда остаётся — она неподвижна).
 *
 * @param clinicOff клиника выключила оформление; undefined — клиника не известна (сайт Tish, вход)
 * @param now «сейчас» — для тестов и скриншотов
 */
export function Festive({ clinicOff, now }: { clinicOff?: boolean | null; now?: Date }) {
  const [hidden, setHidden] = useState(festiveHidden)
  useEffect(() => {
    const update = () => setHidden(festiveHidden())
    window.addEventListener(FESTIVE_EVENT, update)
    // Скрыли в другой вкладке — и здесь
    window.addEventListener('storage', update)
    return () => {
      window.removeEventListener(FESTIVE_EVENT, update)
      window.removeEventListener('storage', update)
    }
  }, [])
  if (hidden || clinicOff || !isNewYearSeason(now)) return null
  return (
    <div className="festive" aria-hidden="true" data-testid="festive">
      <div className="festive-garland" />
      {!reducedMotion() && <Snow count={phone() ? FLAKES.phone : FLAKES.desktop} />}
    </div>
  )
}

type Flake = { x: number; y: number; r: number; speed: number; drift: number; phase: number }

function Snow({ count }: { count: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    let width = 0
    let height = 0
    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      width = canvas.clientWidth
      height = canvas.clientHeight
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    }
    resize()
    const flake = (y: number): Flake => ({
      x: Math.random() * width, y, r: 1 + Math.random() * 1.6,
      speed: 10 + Math.random() * 14, drift: 6 + Math.random() * 10, phase: Math.random() * Math.PI * 2,
    })
    const flakes = Array.from({ length: count }, () => flake(Math.random() * height))
    const color = getComputedStyle(canvas).getPropertyValue('--festive-snow').trim() || 'rgba(120, 156, 176, .55)'
    let frame = 0
    let last = 0
    const draw = (t: number) => {
      // Секунды с прошлого кадра; после сна вкладки — не прыгаем
      const dt = last ? Math.min((t - last) / 1000, 0.1) : 0
      last = t
      ctx.clearRect(0, 0, width, height)
      ctx.fillStyle = color
      for (const f of flakes) {
        f.y += f.speed * dt
        f.phase += dt * 0.8
        if (f.y - f.r > height) Object.assign(f, flake(-f.r))
        ctx.beginPath()
        ctx.arc(f.x + Math.sin(f.phase) * f.drift, f.y, f.r, 0, Math.PI * 2)
        ctx.fill()
      }
      frame = requestAnimationFrame(draw)
    }
    const start = () => {
      if (frame || document.hidden) return
      last = 0
      frame = requestAnimationFrame(draw)
    }
    const stop = () => {
      cancelAnimationFrame(frame)
      frame = 0
    }
    // Вкладка скрыта — ни одного кадра
    const onVisibility = () => (document.hidden ? stop() : start())
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('resize', resize)
    start()
    return () => {
      stop()
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('resize', resize)
    }
  }, [count])
  return <canvas ref={ref} className="festive-snow" data-flakes={count} />
}
