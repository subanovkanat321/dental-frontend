import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { hasWebGL } from '../../atlas/webgl'
import '../../jaw3d/jaw3d.css'
import { useBack } from '../../lib/back'
import { SCENES, type StoryId } from './serviceStory'
import type { CT } from './texts'

// three.js — своим чанком, только когда пациент открыл 3D
const ServiceViewer = lazy(() => import('./ServiceViewer'))

/**
 * «Что это было — в 3D» (2026-12-20): по услуге визита — готовая сцена атласа (чистка до и после, отбеливание, герметик,
 * заживление после удаления, имплант) и короткое объяснение простыми словами. Модель общая, не снимок зубов пациента — так и
 * подписано. Без WebGL — только текст.
 */
export function ServiceDialog({ story, t, onClose }: { story: StoryId; t: CT; onClose: () => void }) {
  const def = SCENES[story]
  const [after, setAfter] = useState(true)
  const [replay, setReplay] = useState(0)
  const [flat, setFlat] = useState(() => !hasWebGL())
  const scene = !after && def.before ? def.before : def.main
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
  return createPortal(
    <div className="jaw3d" role="dialog" aria-modal="true" aria-label={t(`story_${story}_title`)}>
      <div className="jaw3d-stage">
        <div className="jaw3d-bar">
          <div>
            <h2>{t(`story_${story}_title`)}</h2>
            <p>{t('storySub')}</p>
          </div>
          <button ref={close} type="button" className="jaw3d-close" onClick={onClose} aria-label={t('bracesClose')}>✕</button>
        </div>
        {!flat && (
          <Suspense fallback={<div className="jaw3d-view"><p className="jaw3d-loading">{t('bracesLoading')}</p></div>}>
            <ServiceViewer scene={scene} replayKey={replay} onFail={() => setFlat(true)} loadingText={t('bracesLoading')} />
          </Suspense>
        )}
        <div className="braces-slider">
          {def.before && (
            <div className="lang-switch" role="group" aria-label={t('storyView')}>
              <button type="button" aria-pressed={!after} onClick={() => setAfter(false)}>{t('storyBefore')}</button>
              <button type="button" aria-pressed={after} onClick={() => setAfter(true)}>{t('storyAfter')}</button>
            </div>
          )}
          {def.main.replay && !flat && (
            <button type="button" className="btn small" onClick={() => setReplay((n) => n + 1)}>{t('storyAgain')}</button>
          )}
        </div>
      </div>
      <div className="jaw3d-body">
        <p>{t(`story_${story}_text`)}</p>
        <p className="jaw3d-credit">{t('credit3d')} BodyParts3D © DBCLS, CC BY-SA 2.1 JP</p>
      </div>
    </div>,
    document.body,
  )
}
