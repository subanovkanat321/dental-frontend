import { useEffect, useRef, useState } from 'react'

import type { StoryStep } from '../medical/bigToothText'
import { createToothView, type ToothLook, type ToothPartLabel, type ToothPartTexts, type ToothView } from './scene'

/**
 * Canvas «большого зуба» (scene.ts): грузит модель, крутится, поворачивается пальцем или мышью. Ленивый чанк вместе с
 * three.js — открывают через React.lazy из окна зуба (medical/BigTooth.tsx). Не вышло (нет модели, WebGL отказал) —
 * onFail: окно покажет плоскую схему зуба.
 */
export default function ToothViewer({ number, look, onFail, story, onStoryStep, onStoryEnd, parts, section = false, exploded = false }: {
  number: number; look: ToothLook; onFail: () => void
  /** «В разрезе» (2026-12-17): половина зуба срезана — видны эмаль, дентин, нерв и каналы */
  section?: boolean
  /** Имплант «по частям»: коронка, абатмент и винт отдельно */
  exploded?: boolean
  /** Подписи частей зуба на языке экрана (по умолчанию — по-русски) */
  parts?: ToothPartTexts
  /** «Как лечили»: новый token — рассказ сначала, 0 — остановить (зуб как на карте). */
  story?: { token: number; steps: readonly StoryStep[] }
  onStoryStep?: (i: number) => void
  onStoryEnd?: () => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const layer = useRef<HTMLDivElement>(null)
  const partsRef = useRef(parts)
  const view = useRef<ToothView | null>(null)
  const [ready, setReady] = useState(false)
  const fail = useRef(onFail)
  const cb = useRef({ onStoryStep, onStoryEnd })
  useEffect(() => {
    fail.current = onFail
    cb.current = { onStoryStep, onStoryEnd }
    partsRef.current = parts
  })
  // Рассказ включают и до того, как сцена готова: запускаем, когда появится
  const run = useRef(story)
  const runStory = (v: ToothView) => {
    const s = run.current
    if (!s?.token) { v.stop(); return }
    v.play(s.steps, (i) => cb.current.onStoryStep?.(i), () => cb.current.onStoryEnd?.())
  }
  const token = story?.token ?? 0
  useEffect(() => {
    run.current = story
    if (view.current) runStory(view.current)
    // story читаем через token: новый объект с тем же token рассказ не перезапускает
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])
  const cutRef = useRef(section)
  useEffect(() => {
    cutRef.current = section
    view.current?.setSection(section)
  }, [section])
  const apartRef = useRef(exploded)
  useEffect(() => {
    apartRef.current = exploded
    view.current?.setExploded(exploded)
  }, [exploded])
  const key = `${number}|${look.state ?? ''}|${(look.surfaces ?? []).join('')}|${look.endo ?? ''}`

  useEffect(() => {
    const el = canvas.current
    if (!el) return
    let dead = false
    let observer: ResizeObserver | null = null
    setReady(false)
    // Видеокарта сбросила WebGL (слабый телефон, много вкладок) — вместо белого квадрата плоская схема
    const lost = (e: Event) => { e.preventDefault(); if (!dead) fail.current() }
    el.addEventListener('webglcontextlost', lost)
    createToothView(el, number, look, { section: cutRef.current, exploded: apartRef.current }).then((v) => {
      if (dead) { v.dispose(); return }
      view.current = v
      const fit = () => v.resize(el.clientWidth, el.clientHeight)
      fit()
      observer = new ResizeObserver(fit)
      observer.observe(el)
      if (run.current?.token) runStory(v)
      v.onLabels((l) => { if (layer.current) drawLabels(layer.current, l) }, partsRef.current)
      setReady(true)
    }).catch(() => { if (!dead) fail.current() })
    return () => {
      dead = true
      el.removeEventListener('webglcontextlost', lost)
      observer?.disconnect()
      view.current?.dispose()
      view.current = null
    }
    // look читаем через key: новый объект с теми же значениями не пересоздаёт сцену
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  // Поворот: тянем пальцем/мышью (стрелки клавиатуры — тоже)
  const from = useRef<{ x: number; y: number } | null>(null)
  return (
    <div className="tooth3d">
      <canvas ref={canvas} className="tooth3d-canvas" tabIndex={0} role="img"
        aria-label={`Зуб ${number} в 3D. Поверните пальцем или стрелками`}
        onPointerDown={(e) => { from.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture?.(e.pointerId) }}
        onPointerMove={(e) => {
          if (!from.current) return
          view.current?.drag(e.clientX - from.current.x, e.clientY - from.current.y)
          from.current = { x: e.clientX, y: e.clientY }
        }}
        onPointerUp={() => { from.current = null }}
        onPointerCancel={() => { from.current = null }}
        onKeyDown={(e) => {
          const step: Record<string, [number, number]> = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] }
          const d = step[e.key]
          if (!d) return
          e.preventDefault()
          view.current?.drag(d[0], d[1])
        }} />
      {/* Подписи частей — картинка поверх 3D; читалке их заменяет подпись canvas и легенда под сценой */}
      <div ref={layer} className={ready ? 'tooth3d-labels ready' : 'tooth3d-labels'} aria-hidden="true" />
      {!ready && <p className="tooth3d-loading" aria-live="polite">Загружаем зуб…</p>}
    </div>
  )
}

/**
 * Подписи частей зуба (каждый кадр, без React): точка на зубе, линия к краю экрана и текст у края — так влезает и на
 * узком телефоне, где сбоку от зуба места нет.
 */
function drawLabels(layer: HTMLDivElement, labels: readonly ToothPartLabel[]) {
  const w = layer.clientWidth, h = layer.clientHeight
  const seen = new Set<string>()
  for (const l of labels) {
    seen.add(l.key)
    let el = layer.querySelector<HTMLDivElement>(`[data-part="${l.key}"]`)
    if (!el) {
      el = document.createElement('div')
      el.dataset.part = l.key
      el.className = 'tooth3d-label'
      el.append(document.createElement('i'), document.createElement('b'), document.createElement('span'))
      layer.append(el)
    }
    const [line, dot, text] = el.children as unknown as [HTMLElement, HTMLElement, HTMLElement]
    if (text.textContent !== l.text) text.textContent = l.text
    const x = l.x * w, y = l.y * h
    const right = l.side === 'right'
    text.style.maxWidth = `${Math.max(90, Math.min(180, w * 0.45))}px`
    const tw = text.offsetWidth
    // Текст у края; линия — от точки до текста. Точка у самого края (широкий зуб на узком экране) — текст над ней,
    // без линии: тёмные буквы не ложатся на кольцо точки
    const tx = right ? w - 6 - tw : 6
    const lineFrom = right ? x : tx + tw
    const lineTo = right ? tx : x
    const tight = lineTo - lineFrom < 10
    // Только visibility: у display:none ширина текста — 0, и подпись мигала бы кадр через кадр
    el.style.visibility = y < 8 || y > h - 8 ? 'hidden' : ''
    el.dataset.side = l.side
    dot.style.transform = `translate(${x}px, ${y}px)`
    line.style.transform = `translate(${lineFrom}px, ${y}px)`
    line.style.width = `${tight ? 0 : lineTo - lineFrom}px`
    text.style.transform = `translate(${tx}px, ${y}px) translateY(${tight ? '-135%' : '-50%'})`
  }
  for (const el of [...layer.children] as HTMLElement[]) if (!seen.has(el.dataset.part ?? '')) el.remove()
}
