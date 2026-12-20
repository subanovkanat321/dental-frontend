import { useEffect, useRef, useState } from 'react'

import type { AtlasEngine } from '../../atlas/engine/engine'
import type { StoryScene } from './serviceStory'

/**
 * Холст «Что это было — в 3D»: одна из готовых сцен атласа по услуге визита. Ленивый чанк вместе с three.js (ServiceDialog).
 * scene меняется (чистка «до» и «после») — сцена переключается без пересоздания движка; replay — ролик с начала.
 */
export default function ServiceViewer({ scene, replayKey, onFail, loadingText }: {
  scene: StoryScene
  replayKey: number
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
    const lost = (e: Event) => { e.preventDefault(); if (!dead) fail.current() }
    el.addEventListener('webglcontextlost', lost)
    Promise.all([import('../../atlas/engine/engine'), import('../../atlas/engine/learnScene')]).then(([{ createAtlasEngine }, learn]) => {
      if (dead || !canvas.current) return
      made = createAtlasEngine(canvas.current, {
        onFrame: () => undefined,
        onLoading: (on) => { if (!dead) setLoading(on) },
        onPickTooth: () => undefined,
        onPickPart: () => undefined,
        onError: () => { if (!dead) fail.current() },
      }, { view: 'tooth' })
      made.setView('tooth')
      learnFactory.current = learn.createLearnScene
      setEngine(made)
    }).catch(() => { if (!dead) fail.current() })
    return () => {
      dead = true
      el.removeEventListener('webglcontextlost', lost)
      made?.dispose()
    }
  }, [])

  const learnFactory = useRef<typeof import('../../atlas/engine/learnScene').createLearnScene | null>(null)

  useEffect(() => {
    if (!engine) return
    const id = scene.learn
    const make = learnFactory.current
    engine.setCustom(id && make ? (m) => make(m, id) : null)
    if (scene.mode) engine.setMode(scene.mode)
    if (scene.pose) engine.setCameraPose(scene.pose.pos, scene.pose.target, scene.pose.fov)
    engine.replay()
  }, [engine, scene, replayKey])

  return (
    <div className="jaw3d-view">
      <canvas ref={canvas} className="jaw3d-canvas" role="img" aria-label="3D-модель" />
      {loading && <p className="jaw3d-loading">{loadingText}</p>}
    </div>
  )
}
