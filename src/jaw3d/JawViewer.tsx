import { useEffect, useRef, useState } from 'react'

import type { JawLook } from '../atlas/engine/engine'
import type { JawPaint } from '../atlas/engine/realJawScene'
import type { EvenJaw } from './scene/scene'

const FRONT: JawLook = { from: 'front', jaw: 'both' }

/**
 * Холст «Зубов в 3D»: ровная челюсть с десной на светлом фоне (scene/scene.ts), зубы покрашены по карте.
 * Ленивый чанк вместе с three.js — открывают через React.lazy (Jaw3dDialog). Нажали зуб — onPick(место 11–48);
 * у выбранного — табличка «номер · что на нём», едет за моделью. Не вышло (нет WebGL, модель не загрузилась) — onFail.
 */
export default function JawViewer({ paint, selected, label, roots, open = 0.35, look = null, alt = 'Челюсть в 3D, зубы цветом по карте', onPick, onFail, loadingText }: {
  paint: ReadonlyMap<number, JawPaint>
  /** Выбранное место челюсти (11–48) или null. */
  selected: number | null
  /** Табличка у выбранного зуба: номер зуба на этом месте (у молочного свой), вид по карте и его цвет. */
  label: { number: string; text: string; color: string } | null
  /** «Корни и каналы»: десна и зубы прозрачные, видны каналы. */
  roots: boolean
  /** Насколько открыт рот, 0…1. */
  open?: number
  /** Откуда смотреть и какая челюсть; нет — спереди, обе */
  look?: JawLook | null
  alt?: string
  onPick: (slot: number) => void
  onFail: () => void
  loadingText: string
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const pin = useRef<HTMLSpanElement>(null)
  const [jaw, setJaw] = useState<EvenJaw | null>(null)
  const cb = useRef({ onPick, onFail })
  useEffect(() => {
    cb.current = { onPick, onFail }
  })

  useEffect(() => {
    let made: EvenJaw | null = null
    let dead = false
    const el = canvas.current
    if (!el) return
    const lost = (e: Event) => { e.preventDefault(); if (!dead) cb.current.onFail() }
    el.addEventListener('webglcontextlost', lost)
    import('./scene/scene').then(({ createEvenJaw }) => createEvenJaw(el, {
      onPick: (slot) => cb.current.onPick(slot),
      onPin: (at) => {
        const tag = pin.current
        if (!tag) return
        tag.hidden = !at
        if (!at) return
        // Сдвиг таблички от точки — тут же, в transform: свойство translate: — с Chrome 104, у клиник есть Chrome 90
        const x = Math.min(Math.max(at.x, tag.offsetWidth / 2 + 8), el.clientWidth - tag.offsetWidth / 2 - 8)
        tag.style.transform = `translate(${x.toFixed(1)}px, ${at.y.toFixed(1)}px) ${tag.hasAttribute('data-below') ? 'translate(-50%, 10px)' : 'translate(-50%, calc(-100% - 10px))'}`
      },
    })).then((ready) => {
      if (dead) { ready.dispose(); return }
      made = ready
      setJaw(ready)
    }).catch(() => { if (!dead) cb.current.onFail() })
    return () => {
      dead = true
      el.removeEventListener('webglcontextlost', lost)
      made?.dispose()
    }
  }, [])

  useEffect(() => { jaw?.setPaint(paint) }, [jaw, paint])
  useEffect(() => { jaw?.setRoots(roots) }, [jaw, roots])
  useEffect(() => { jaw?.setOpen(open) }, [jaw, open])
  useEffect(() => { jaw?.setLook(look ?? FRONT) }, [jaw, look])
  useEffect(() => { jaw?.setSelected(selected) }, [jaw, selected, label])

  return (
    <div className="jaw3d-view">
      <canvas ref={canvas} className="jaw3d-canvas" role="img" aria-label={alt} />
      <div className="jaw3d-pins" aria-hidden="true">
        {selected != null && label && (
          <span ref={pin} className="jaw3d-pin" data-below={selected > 30 ? '' : undefined} hidden>
            <b>{label.number}</b><i style={{ background: label.color }} />{label.text}
          </span>
        )}
      </div>
      {!jaw && <p className="jaw3d-loading" role="status">{loadingText}</p>}
    </div>
  )
}
