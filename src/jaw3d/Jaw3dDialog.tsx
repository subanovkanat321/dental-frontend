import { lazy, Suspense, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import type { JawLook as JawLookFrom } from '../atlas/engine/engine'
import { hasWebGL } from '../atlas/webgl'
import { useBack } from '../lib/back'
import { useDialog } from '../lib/useDialog'
import { JAW3D_TEXTS, JAW_LAYER_TEXT, JAW_LOOK_TEXT, JAW_PAINT, jawLayers, jawLegend, jawPaint, type JawLang, type JawLayer, type JawLook, type JawSlot } from './model'
import './jaw3d.css'

// three.js и модель челюсти — своим чанком, только когда открыли 3D-карту
const JawViewer = lazy(() => import('./JawViewer'))

/**
 * «3D-карта зубов» на весь экран (2026-12-17, шаг 2 «3D как у Diagnocat»): светлая сцена, ровная челюсть с десной, зубы цветом
 * по карте (кариес красный, леченые сиреневые, коронка золотистая, имплант титан, удалённого нет, «под наблюдением»
 * жёлтый). Нажали зуб — под сценой карточка `info` этого места. Общая у врача (карта зубов) и пациента («Мои зубы»).
 * Модель — общая (не КТ пациента): это схема его карты, а не снимок; так и подписано.
 */
export function Jaw3dDialog({ title, sub, slots, lang = 'ru', looks, info, list, onClose }: {
  title: string
  sub?: string
  slots: ReadonlyMap<number, JawSlot>
  lang?: JawLang
  /** Свои подписи легенды: у пациента белый зуб — «Без отметок» (врачи могли его и не отмечать), а не «Здоров». */
  looks?: Partial<Record<JawLook, string>>
  /** Карточка выбранного места челюсти (11–48) и номера зуба на нём. */
  info: (slot: number, s: JawSlot) => ReactNode
  /** Без WebGL — список отмеченных зубов вместо сцены. */
  list?: ReactNode
  onClose: () => void
}) {
  const L = JAW3D_TEXTS[lang]
  const [flat, setFlat] = useState(() => !hasWebGL())
  const [roots, setRoots] = useState(false)
  const [layer, setLayer] = useState<JawLayer>('all')
  const [jaw, setJaw] = useState<'upper' | 'both' | 'lower'>('both')
  const [open, setOpen] = useState(35)
  // Одна челюсть — сразу на жевательную поверхность: ради неё её и открывают
  const look = useMemo((): JawLookFrom => (jaw === 'both' ? { from: 'front', jaw } : { from: 'top', jaw }), [jaw])
  const [selected, setSelected] = useState<number | null>(null)
  // Покраска меняется только с картой: новый Map с теми же зубами (перерисовка страницы) не перекрашивает 3D
  const paintKey = [...slots].map(([k, v]) => `${k}:${v.look}:${v.canals ? 1 : 0}:${v.perioMm ?? ''}`).join(',')
  // eslint-disable-next-line react-hooks/exhaustive-deps -- slots читаем по paintKey
  const paint = useMemo(() => jawPaint(slots, layer), [paintKey, layer])
  const legend = jawLegend(slots)
  const layers = jawLayers(slots)
  const closeBtn = useRef<HTMLButtonElement>(null)
  useBack(onClose)
  const dialog = useRef<HTMLDivElement>(null)
  useDialog(onClose, dialog, closeBtn)
  const picked = selected == null ? null : slots.get(selected) ?? null
  // Табличка у зуба на модели: номер и что на нём («36 · Кариес»), цветом карты — глазами не нужно спускаться к карточке
  const tag = picked?.number != null
    ? { number: String(picked.number), text: looks?.[picked.look] ?? JAW_LOOK_TEXT[lang][picked.look], color: JAW_PAINT[picked.look].color }
    : null
  return createPortal(
    <div ref={dialog} className="jaw3d" role="dialog" aria-modal="true" aria-label={title}>
      <div className="jaw3d-stage" data-light="">
        <div className="jaw3d-bar">
          <div>
            <h2>{title}</h2>
            {sub && <p>{sub}</p>}
          </div>
          <button ref={closeBtn} type="button" className="jaw3d-close" onClick={onClose} aria-label={L.close}>✕</button>
        </div>
        {flat ? <p className="jaw3d-nogl">{L.noGl}</p> : (
          <>
            <Suspense fallback={<div className="jaw3d-view"><p className="jaw3d-loading">{L.loading}</p></div>}>
              <JawViewer paint={paint} selected={selected} label={tag} roots={roots} open={open / 100} look={look}
                onPick={(slot) => setSelected((s) => (s === slot ? null : slot))} onFail={() => setFlat(true)} loadingText={L.loading} />
            </Suspense>
            {layers.length > 0 && (
              <div className="jaw3d-layers" role="group" aria-label={L.layers}>
                {[{ layer: 'all' as const, count: 0 }, ...layers].map(({ layer: l, count }) => (
                  <button key={l} type="button" aria-pressed={layer === l} onClick={() => { setLayer(l); if (l === 'canals') setRoots(true) }}>
                    {JAW_LAYER_TEXT[lang][l]}{l !== 'all' && <span className="num"> · {count}</span>}</button>
                ))}
              </div>
            )}
            <div className="jaw3d-tools">
              <div className="jaw3d-modes" role="group" aria-label={L.jaws}>
                {(['upper', 'both', 'lower'] as const).map((j) => <button key={j} type="button" aria-pressed={jaw === j} onClick={() => setJaw(j)}>{L[j]}</button>)}
              </div>
              <div className="jaw3d-modes">
                <button type="button" aria-pressed={roots} onClick={() => setRoots(!roots)}>{L.roots}</button>
              </div>
              {jaw === 'both' && (
                <label className="jaw3d-mouth"><span>{L.mouth}</span>
                  <input type="range" min={0} max={100} value={open} onChange={(e) => setOpen(Number(e.target.value))} /></label>
              )}
            </div>
          </>
        )}
        <ul className="jaw3d-legend" aria-label={L.legend}>
          {legend.map(({ look, count }) => (
            <li key={look} data-look={look}>
              <i style={{ background: JAW_PAINT[look].color }} aria-hidden="true" />{looks?.[look] ?? JAW_LOOK_TEXT[lang][look]} · {count}
            </li>
          ))}
        </ul>
        {!flat && <p className="jaw3d-hint">{L.hint}</p>}
      </div>
      <div className="jaw3d-body" aria-live="polite">
        {flat ? list : picked && selected != null ? info(selected, picked) : <p className="hint">{L.pick}</p>}
        <p className="jaw3d-credit">Анатомия: BodyParts3D © DBCLS, CC BY-SA 2.1 JP</p>
      </div>
    </div>,
    document.body,
  )
}
