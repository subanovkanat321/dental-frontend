import { useEffect, useRef, useState } from 'react'

import type { AtlasEngine } from '../atlas/engine/engine'
import type { ToothPose } from '../atlas/geometry/orthoModel'
import '../jaw3d/jaw3d.css'

type Poses = Partial<Record<number, ToothPose>>

/** Камеры правки: те же точки, что у «Брекетов» атласа, и вид сверху/снизу — там зуб двигают вперёд-назад. */
const VIEWS = {
  front: { label: 'Спереди', pos: [0, 1.2, 11.4], target: [0, 0, -1.2] },
  top: { label: 'Сверху', pos: [0, 11.5, -0.4], target: [0, 1.0, -1.2] },
  bottom: { label: 'Снизу', pos: [0, -9.5, -0.4], target: [0, -1.0, -1.2] },
} as const
type ViewId = keyof typeof VIEWS

/**
 * Правка положения зубов руками (медкарта → брекеты → «Ход лечения», 2026-12-20): 3D-челюсти, зуб берут мышью или пальцем и
 * двигают прямо по экрану, пустое место — вращение камеры. Спереди зуб ходит вбок и вверх-вниз, сверху/снизу — вбок и вперёд-назад;
 * Shift (или кнопки ↺ ↻) — поворот вокруг оси. Ленивый чанк вместе с three.js. Нет 3D — onFail (врач увидит числовую правку).
 */
export default function OrthoPose3d({ poses, onChange, onFail }: {
  poses: Poses
  onChange: (poses: Poses) => void
  onFail: () => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [engine, setEngine] = useState<AtlasEngine | null>(null)
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState<number | null>(null)
  const [view, setView] = useState<ViewId>('front')
  const fail = useRef(onFail)
  const change = useRef(onChange)
  const first = useRef(poses)
  useEffect(() => { fail.current = onFail; change.current = onChange })

  useEffect(() => {
    let made: AtlasEngine | null = null
    let dead = false
    const el = canvas.current
    if (!el) return
    const lost = (e: Event) => { e.preventDefault(); if (!dead) fail.current() }
    el.addEventListener('webglcontextlost', lost)
    import('../atlas/engine/engine').then(({ createAtlasEngine }) => {
      if (dead || !canvas.current) return
      made = createAtlasEngine(canvas.current, {
        onFrame: () => undefined,
        onLoading: (on) => { if (!dead) setLoading(on) },
        onPickTooth: () => undefined,
        onPickPart: () => undefined,
        onError: () => { if (!dead) fail.current() },
      }, { view: 'braces' })
      made.setAnatomy(true)
      made.setOrtho('braces')
      made.setOrthoFixed(0)
      made.setOrthoPoses(first.current)
      made.setOrthoEdit({ onSelect: (f) => { if (!dead) setSelected(f) }, onChange: (p) => { if (!dead) change.current(p) } })
      made.setView('braces')
      setEngine(made)
    }).catch(() => { if (!dead) fail.current() })
    return () => {
      dead = true
      el.removeEventListener('webglcontextlost', lost)
      made?.setOrthoEdit(null)
      made?.dispose()
    }
  }, [])

  const look = (id: ViewId) => {
    setView(id)
    const v = VIEWS[id]
    engine?.setCameraPose(v.pos, v.target, 30)
  }
  const reset = () => {
    if (selected == null) return
    engine?.setOrthoPoses({ ...poses, [selected]: { dn: 0, dt: 0, dy: 0, rot: 0 } })
    change.current({ ...poses, [selected]: { dn: 0, dt: 0, dy: 0, rot: 0 } })
  }

  return (
    <div className="ortho-pose3d">
      <div className="ortho-pose3d-bar" role="group" aria-label="Вид">
        {(Object.keys(VIEWS) as ViewId[]).map((id) => (
          <button key={id} type="button" className={`btn small${view === id ? ' primary' : ''}`} aria-pressed={view === id} onClick={() => look(id)}>{VIEWS[id].label}</button>
        ))}
        <span className="ortho-pose3d-sel">
          {selected == null ? 'Возьмите зуб и сдвиньте' : `Зуб ${selected}`}
        </span>
        <button type="button" className="btn small" disabled={selected == null} aria-label="Повернуть против часовой" onClick={() => engine?.rotateOrthoTooth(-5)}>↺</button>
        <button type="button" className="btn small" disabled={selected == null} aria-label="Повернуть по часовой" onClick={() => engine?.rotateOrthoTooth(5)}>↻</button>
        <button type="button" className="btn small ghost" disabled={selected == null} onClick={reset}>На место</button>
      </div>
      <div className="jaw3d-view ortho-pose3d-view">
        <canvas ref={canvas} className="jaw3d-canvas" role="img" aria-label="3D-челюсти: зубы можно двигать" style={{ touchAction: 'none' }} />
        {loading && <p className="jaw3d-loading">Загружаю 3D…</p>}
      </div>
      <p className="hint small">Тяните зуб по экрану; пустое место — повернуть камеру. Спереди — вбок и вверх-вниз, сверху или снизу — вбок и вперёд-назад. Shift — поворот зуба.</p>
    </div>
  )
}
