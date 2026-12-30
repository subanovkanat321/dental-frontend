import { useEffect, useRef, useState } from 'react'

import { KINDS, placesAt, stageOf, type ImplantKind } from './assembly'
import { ASSEMBLY, type AssemblyLang } from './assemblyTexts'
import { createImplantView, type ImplantView } from './implantScene'
import { drawLabels } from './partLabels'
import type { ToothPartTexts } from './scene'

/** Вся сборка, мс: винт успевает сделать свои обороты спокойно. */
const FULL_MS = 9000
const TURN_SIZES = { height: 1, stub: 1, screw: 1, crown: 1 }

/**
 * «По частям» (2026-12-30, по видео Dentra): имплант собирается на глазах — абатмент, винт с оборотами, коронка. Ход можно
 * остановить, перемотать пальцем или запустить назад; «В разрезе» видно, что внутри. Ленивый чанк вместе с three.js.
 */
export default function ImplantAssembly({ number, parts, lang = 'ru', onFail }: { number: number; parts?: ToothPartTexts; lang?: AssemblyLang; onFail: () => void }) {
  const t = ASSEMBLY[lang]
  const canvas = useRef<HTMLCanvasElement>(null)
  const layer = useRef<HTMLDivElement>(null)
  const view = useRef<ImplantView | null>(null)
  const [calm] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
  const [ready, setReady] = useState(false)
  const [p, setP] = useState(0)
  const [cut, setCut] = useState(false)
  const [kind, setKind] = useState<ImplantKind>('tapered')
  /** 1 — собирается, −1 — разбирается, 0 — стоит */
  const [run, setRun] = useState<1 | 0 | -1>(calm ? 0 : 1)
  const now = useRef({ p, cut, kind, onFail, parts })
  useEffect(() => { now.current = { p, cut, kind, onFail, parts } })

  useEffect(() => {
    const el = canvas.current
    if (!el) return
    let dead = false
    let observer: ResizeObserver | null = null
    setReady(false)
    const lost = (e: Event) => { e.preventDefault(); if (!dead) now.current.onFail() }
    el.addEventListener('webglcontextlost', lost)
    createImplantView(el, number, { progress: now.current.p, cut: now.current.cut, kind: now.current.kind }).then((v) => {
      if (dead) return v.dispose()
      view.current = v
      const fit = () => v.resize(el.clientWidth, el.clientHeight)
      fit()
      observer = new ResizeObserver(fit)
      observer.observe(el)
      v.onLabels((l) => { if (layer.current) drawLabels(layer.current, l) }, now.current.parts)
      setReady(true)
    }).catch(() => { if (!dead) now.current.onFail() })
    return () => {
      dead = true
      el.removeEventListener('webglcontextlost', lost)
      observer?.disconnect()
      view.current?.dispose()
      view.current = null
    }
  }, [number])
  useEffect(() => { view.current?.setProgress(p) }, [p, ready])
  useEffect(() => { view.current?.setCut(cut) }, [cut, ready])
  useEffect(() => { view.current?.setKind(kind) }, [kind, ready])

  useEffect(() => {
    if (!run || !ready) return
    let raf = 0, last = performance.now()
    const step = (at: number) => {
      const next = Math.min(1, Math.max(0, now.current.p + run * Math.min(60, at - last) / FULL_MS))
      last = at
      now.current.p = next
      setP(next)
      if (next === (run > 0 ? 1 : 0)) return setRun(0)
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [run, ready])

  const go = () => {
    if (run) return setRun(0)
    const way = p >= 1 ? -1 : 1
    if (!calm) return setRun(way)
    setP(way > 0 ? 1 : 0)
  }
  const turns = placesAt(p, TURN_SIZES).turns
  const from = useRef<{ x: number; y: number } | null>(null)
  return (
    <div className="implant-kit">
      <div className="tooth3d">
        <canvas ref={canvas} className="tooth3d-canvas" tabIndex={0} role="img" aria-label={t.canvas}
          onPointerDown={(e) => { from.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture?.(e.pointerId) }}
          onPointerMove={(e) => {
            if (!from.current) return
            view.current?.drag(e.clientX - from.current.x, e.clientY - from.current.y)
            from.current = { x: e.clientX, y: e.clientY }
          }}
          onPointerUp={() => { from.current = null }} onPointerCancel={() => { from.current = null }}
          onKeyDown={(e) => {
            const d = ({ ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] } as Record<string, [number, number]>)[e.key]
            if (!d) return
            e.preventDefault()
            view.current?.drag(d[0], d[1])
          }} />
        <div ref={layer} className={ready ? 'tooth3d-labels ready' : 'tooth3d-labels'} aria-hidden="true" />
        {ready && <Dial turns={turns} label={t.turns} lang={lang} />}
      </div>
      <p className="implant-kit-stage" aria-live="polite">{t.stage[stageOf(p)]}</p>
      <div className="implant-kit-play">
        <button type="button" className="big-tooth-play" onClick={go}>{run ? t.pause : p >= 1 ? t.back : t.play}</button>
        <input type="range" min={0} max={100} step={1} value={Math.round(p * 100)} aria-label={t.progress} aria-valuetext={t.stage[stageOf(p)]}
          onChange={(e) => { setRun(0); setP(Number(e.target.value) / 100) }} />
      </div>
      <div className="big-tooth-modes" role="group" aria-label={t.view}>
        <button type="button" aria-pressed={!cut} onClick={() => setCut(false)}>{t.whole}</button>
        <button type="button" aria-pressed={cut} onClick={() => setCut(true)}>{t.cut}</button>
      </div>
      <div className="implant-kit-kinds" role="group" aria-label={t.kind}>
        {KINDS.map((k) => <button key={k} type="button" aria-pressed={k === kind} onClick={() => setKind(k)}>{t.kinds[k][0]}</button>)}
      </div>
      <p className="big-tooth-hint"><b>{t.kinds[kind][0]}</b> — {t.kinds[kind][1]}. {t.hint}</p>
    </div>
  )
}

const TICKS = Array.from({ length: 24 }, (_, i) => i * 15)

/** Головка винта сверху: шестигранник поворачивается вместе с винтом, рядом — сколько оборотов. */
function Dial({ turns, label, lang }: { turns: number; label: string; lang: AssemblyLang }) {
  const text = turns.toLocaleString(lang === 'en' ? 'en' : 'ru', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  return (
    <figure className="implant-kit-dial">
      <svg viewBox="-50 -50 100 100" aria-hidden="true">
        <circle r="48" fill="#fff" />
        {TICKS.map((a) => <path key={a} d={a % 90 === 0 ? 'M0,-46V-38' : 'M0,-46V-42'} transform={`rotate(${a})`} stroke="#5b7370" strokeWidth="1.4" />)}
        <circle r="34" fill="#2f6fd6" /><circle r="27" fill="#4b88ea" />
        <g transform={`rotate(${(turns * 360).toFixed(1)})`}>
          <path d="M0,-18 15.6,-9 15.6,9 0,18 -15.6,9 -15.6,-9Z" fill="#12254a" /><path d="M0,-47 4,-37 -4,-37Z" fill="#2f6fd6" />
        </g>
      </svg>
      <figcaption>{label}: <b>{text}</b></figcaption>
    </figure>
  )
}
