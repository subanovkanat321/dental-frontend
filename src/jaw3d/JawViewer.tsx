import { useEffect, useRef, useState } from 'react'

import type { AtlasEngine, JawLook } from '../atlas/engine/engine'
import type { JawPaint } from '../atlas/engine/realJawScene'
import { realToothTip } from '../atlas/geometry/realJaw'

/**
 * Холст «3D-карты зубов»: движок атласа сразу на виде «Челюсть» (настоящая анатомия), зубы покрашены по карте.
 * Ленивый чанк вместе с three.js — открывают через React.lazy (Jaw3dDialog). Нажали зуб — onPick(место 11–48);
 * над выбранным зубом — табличка «номер · что на нём» (2026-12-17), едет за моделью. Не вышло (нет WebGL, модель не загрузилась) — onFail.
 */
export default function JawViewer({ paint, selected, label, roots, look = null, alt = 'Челюсть в 3D, зубы цветом по карте', onPick, onFail, loadingText }: {
  paint: ReadonlyMap<number, JawPaint>
  /** Выбранное место челюсти (11–48) или null. */
  selected: number | null
  /** Табличка над выбранным зубом: номер зуба на этом месте (у молочного свой), вид по карте и его цвет. */
  label: { number: string; text: string; color: string } | null
  /** «Корни и каналы»: кость и зубы прозрачнее, видны все каналы и нерв. */
  roots: boolean
  /** Откуда смотреть и какая челюсть (заказ лаборатории); нет — спереди, обе */
  look?: JawLook | null
  alt?: string
  onPick: (slot: number) => void
  onFail: () => void
  loadingText: string
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const pin = useRef<HTMLSpanElement>(null)
  const [engine, setEngine] = useState<AtlasEngine | null>(null)
  const [loading, setLoading] = useState(true)
  const cb = useRef({ onPick, onFail })
  useEffect(() => {
    cb.current = { onPick, onFail }
  })

  useEffect(() => {
    let made: AtlasEngine | null = null
    let dead = false
    const el = canvas.current
    if (!el) return
    const lost = (e: Event) => { e.preventDefault(); if (!dead) cb.current.onFail() }
    el.addEventListener('webglcontextlost', lost)
    import('../atlas/engine/engine').then(({ createAtlasEngine }) => {
      if (dead || !canvas.current) return
      made = createAtlasEngine(canvas.current, {
        onFrame: (points) => {
          const p = points[0]
          const tag = pin.current
          if (!tag) return
          if (!p) { tag.hidden = true; return }
          tag.hidden = !p.visible
          // Сдвиг таблички от точки — тут же, в transform: свойство translate: — с Chrome 104, у клиник есть Chrome 90
          const shift = tag.hasAttribute('data-below') ? 'translate(-50%, 8px)' : 'translate(-50%, calc(-100% - 8px))'
          tag.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) ${shift}`
        },
        onLoading: (on) => { if (!dead) setLoading(on) },
        onPickTooth: (fdi) => cb.current.onPick(fdi),
        onPickPart: () => undefined,
        onError: () => { if (!dead) cb.current.onFail() },
      }, { view: 'jaw' })
      setEngine(made)
    }).catch(() => { if (!dead) cb.current.onFail() })
    return () => {
      dead = true
      el.removeEventListener('webglcontextlost', lost)
      made?.dispose()
    }
  }, [])

  useEffect(() => { engine?.setChart(paint) }, [engine, paint])
  useEffect(() => { engine?.setRoots(roots) }, [engine, roots])
  useEffect(() => { if (look) engine?.setJawLook(look) }, [engine, look])
  useEffect(() => {
    if (!engine) return
    engine.setTooth(selected)
    engine.setAnchors(selected == null ? [] : [realToothTip(selected)])
  }, [engine, selected])

  return (
    <div className="jaw3d-view">
      <canvas ref={canvas} className="jaw3d-canvas" role="img" aria-label={alt} />
      <div className="jaw3d-pins" aria-hidden="true">
        {selected != null && label && (
          <span ref={pin} className="jaw3d-pin" data-below={selected < 30 ? '' : undefined} hidden>
            <b>{label.number}</b><i style={{ background: label.color }} />{label.text}
          </span>
        )}
      </div>
      {loading && <p className="jaw3d-loading" role="status">{loadingText}</p>}
    </div>
  )
}
