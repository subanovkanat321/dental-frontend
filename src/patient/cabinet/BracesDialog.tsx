import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import type { Schemas } from '../../api/client'
import type { ToothPose } from '../../atlas/geometry/orthoModel'
import { hasWebGL } from '../../atlas/webgl'
import '../../jaw3d/jaw3d.css'
import { useBack } from '../../lib/back'
import { dateYear, type Lang } from '../i18n'
import { ligaturesOf } from './bracesColors'
import type { CT } from './texts'

// three.js — своим чанком, только когда пациент открыл 3D
const BracesViewer = lazy(() => import('./BracesViewer'))

type Progress = Schemas['PatientBracesProgress']
type Part = Schemas['PatientBracesPart']

/** Доля пути по времени, когда врач ещё не отмечал осмотры: от начала лечения до срока «обычно», не больше 95%. */
function byTime(p: Progress, now: number): number {
  const start = Date.parse(`${p.startedOn}T00:00:00+06:00`)
  const total = Math.max(1, p.plannedMonths) * 30.4 * 86_400_000
  return Math.max(0, Math.min(95, Math.round(((now - start) / total) * 100)))
}

/**
 * «Брекеты: путь к ровной улыбке» (владелец 2026-12-19): зубы пациента такими, как задал врач, и ползунок «начало → сейчас →
 * после снятия»; «Сейчас» — по последней отметке врача на осмотре (нет отметок — по времени от начала лечения). Резиночки на
 * замочках — того цвета, что поставил врач. Модель общая, не снимок: так и подписано.
 */
export function BracesDialog({ progress, active, t, lang, onClose }: {
  progress: Progress; active: readonly Part[]; t: CT; lang: Lang; onClose: () => void
}) {
  const [now] = useState(() => Date.now())
  const last = progress.stages.length ? progress.stages[progress.stages.length - 1]! : null
  const current = last ? last.percent : byTime(progress, now)
  const [pct, setPct] = useState(current)
  const [flat, setFlat] = useState(() => !hasWebGL())
  const close = useRef<HTMLButtonElement>(null)
  const closeFn = useRef(onClose)
  useEffect(() => { closeFn.current = onClose })
  useBack(onClose)
  useEffect(() => {
    close.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      closeFn.current()
    }
    window.addEventListener('keydown', onKey, true)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey, true)
      document.body.style.overflow = overflow
    }
  }, [])
  const trays = progress.alignerTrays ?? 0
  const tray = trays ? Math.round((pct * trays) / 100) : 0
  const lig = ligaturesOf(active)
  const poses = progress.poses as Partial<Record<number, ToothPose>>
  const posesByNumber = Object.fromEntries(Object.entries(poses).map(([k, v]) => [Number(k), v])) as Partial<Record<number, ToothPose>>
  return createPortal(
    <div className="jaw3d" role="dialog" aria-modal="true" aria-label={t(trays ? 'alignerViewTitle' : 'bracesViewTitle')}>
      <div className="jaw3d-stage">
        <div className="jaw3d-bar">
          <div>
            <h2>{t(trays ? 'alignerViewTitle' : 'bracesViewTitle')}</h2>
            <p>{t('bracesViewSub')}</p>
          </div>
          <button ref={close} type="button" className="jaw3d-close" onClick={onClose} aria-label={t('bracesClose')}>✕</button>
        </div>
        {!flat && (
          <Suspense fallback={<div className="jaw3d-view"><p className="jaw3d-loading">{t('bracesLoading')}</p></div>}>
            <BracesViewer poses={posesByNumber} done={trays ? tray / trays : pct / 100} aligners={trays > 0} upper={lig.upper} lower={lig.lower}
              onFail={() => setFlat(true)} loadingText={t('bracesLoading')} />
          </Suspense>
        )}
        <div className="braces-slider">
          {trays > 0 ? (
            <>
              <label htmlFor="braces-pct">{t('alignerSlider')}: <b className="num">{t('alignerTray', { n: String(tray), total: String(trays) })}</b></label>
              <input id="braces-pct" type="range" min={0} max={trays} step={1} value={tray} onChange={(e) => setPct((Number(e.target.value) * 100) / trays)} />
            </>
          ) : (
            <>
              <label htmlFor="braces-pct">{t('bracesSlider')}: <b className="num">{t('bracesPercent', { n: String(pct) })}</b></label>
              <input id="braces-pct" type="range" min={0} max={100} step={1} value={pct} onChange={(e) => setPct(Number(e.target.value))} />
            </>
          )}
          <div className="braces-slider-marks">
            <span aria-hidden="true">{t('bracesStart')}</span>
            <button type="button" onClick={() => setPct(current)}>{t('bracesNow')}</button>
            <span aria-hidden="true">{t('bracesDone')}</span>
          </div>
        </div>
      </div>
      <div className="jaw3d-body">
        {last && <p className="hint">{t('bracesLastCheck', { date: dateYear(lang, last.day) })} · {t('bracesPercent', { n: String(last.percent) })}</p>}
        <p className="hint">{t('bracesMonths', { n: String(progress.plannedMonths) })}</p>
        <p className="jaw3d-credit">{t('credit3d')} BodyParts3D © DBCLS, CC BY-SA 2.1 JP</p>
      </div>
    </div>,
    document.body,
  )
}
