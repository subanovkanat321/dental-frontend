import { useEffect, useRef, useState } from 'react'

import type { AtlasEngine } from '../../atlas/engine/engine'
import { setPatientCrowding, type ToothPose } from '../../atlas/geometry/orthoModel'

/**
 * Холст «Мои брекеты в 3D»: обе челюсти спереди, зубы стоят так, как задал врач (poses — исходное положение), и
 * выравниваются до доли `done` (0…1); на замочках — резиночки того цвета, что поставил врач. Ленивый чанк вместе с three.js
 * (BracesDialog). Не вышло (нет WebGL, потерян контекст) — onFail.
 */
export default function BracesViewer({ poses, done, upper, lower, aligners = false, onFail, loadingText }: {
  poses: Partial<Record<number, ToothPose>>
  done: number
  upper: string | null
  lower: string | null
  /** Лечение капами: вместо брекетов — прозрачные капы на зубах */
  aligners?: boolean
  onFail: () => void
  loadingText: string
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [engine, setEngine] = useState<AtlasEngine | null>(null)
  const [loading, setLoading] = useState(true)
  const fail = useRef(onFail)
  useEffect(() => { fail.current = onFail })

  useEffect(() => {
    let made: AtlasEngine | null = null
    let dead = false
    const el = canvas.current
    if (!el) return
    setPatientCrowding(poses)
    const lost = (e: Event) => { e.preventDefault(); if (!dead) fail.current() }
    el.addEventListener('webglcontextlost', lost)
    import('../../atlas/engine/engine').then(({ createAtlasEngine }) => {
      if (dead || !canvas.current) return
      made = createAtlasEngine(canvas.current, {
        onFrame: () => undefined,
        onLoading: (on) => { if (!dead) setLoading(on) },
        onPickTooth: () => undefined,
        onPickPart: () => undefined,
        onError: () => { if (!dead) fail.current() },
      }, { view: 'braces' })
      made.setAnatomy(true)
      made.setOrtho(aligners ? 'aligners' : 'braces')
      made.setOrthoFixed(done)
      made.setOrthoLigatures(upper, lower)
      made.setView('braces')
      setEngine(made)
    }).catch(() => { if (!dead) fail.current() })
    return () => {
      dead = true
      el.removeEventListener('webglcontextlost', lost)
      made?.dispose()
      setPatientCrowding(null)
    }
    // Движок создаём один раз; положение и цвета обновляют эффекты ниже
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => { engine?.setOrthoFixed(done) }, [engine, done])
  useEffect(() => { engine?.setOrthoLigatures(upper, lower) }, [engine, upper, lower])

  return (
    <div className="jaw3d-view">
      <canvas ref={canvas} className="jaw3d-canvas" role="img" aria-label="3D-модель" />
      {loading && <p className="jaw3d-loading">{loadingText}</p>}
    </div>
  )
}
