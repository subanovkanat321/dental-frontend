import { useEffect, useRef, useState } from 'react'

import { useBack, whenHistorySettled } from '../../lib/back'
import { useDialog } from '../../lib/useDialog'
import { scanQr } from '../../lib/scanQr'
import { blankText } from './labBlankTexts'
import { useLab } from './labContext'
import { LabIcon } from './LabIcon'
import { scannedOrder } from './labRoute'

/** Камера во весь экран: навели на QR бланка — открылся заказ (у техника — его задание). Камеры нет или её закрыли — QR с фото. */
export function LabScan({ onClose }: { onClose: () => void }) {
  const { lang, reload, go } = useLab()
  const t = blankText(lang)
  const root = useRef<HTMLDivElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const [camera, setCamera] = useState<'starting' | 'on' | 'denied' | 'none'>('starting')
  const [note, setNote] = useState<string | null>(null)
  useDialog(onClose, root, closeButton)
  useBack(onClose)

  /** true — это бланк: берём свежие данные (заказ могли записать минуту назад) и открываем его. */
  const take = useRef<(text: string) => boolean>(() => false)
  useEffect(() => {
    take.current = (text) => {
      const href = scannedOrder(text)
      if (!href) {
        setNote(t('other'))
        return false
      }
      setNote(t('opening'))
      void reload().finally(() => {
        onClose()
        whenHistorySettled(() => go(href))
      })
      return true
    }
  })
  useEffect(() => {
    let alive = true
    let stop: (() => void) | undefined
    scanQr(video.current!, (text) => { if (alive && take.current(text)) alive = false }).then((off) => {
      if (!alive) return off()
      stop = off
      setCamera('on')
    }, (e: unknown) => { if (alive) setCamera(e instanceof DOMException && e.name === 'NotAllowedError' ? 'denied' : 'none') })
    return () => {
      alive = false
      stop?.()
    }
  }, [])
  const fromPhoto = async (file: File | undefined) => {
    if (!file) return
    setNote(null)
    const { readQrFromImage } = await import('../../clinic/readQr')
    const text = await readQrFromImage(file).catch(() => null)
    if (text) take.current(text)
    else setNote(t('noQr'))
  }
  const off = camera === 'denied' || camera === 'none'
  return (
    <div ref={root} className={off ? 'lab-scan is-off' : 'lab-scan'} role="dialog" aria-modal="true" aria-label={t('scan')}>
      <video ref={video} muted playsInline aria-hidden="true" hidden={off} />
      <button ref={closeButton} type="button" className="lab-scan-close" aria-label={t('close')} onClick={onClose}><LabIcon name="close" size={24} /></button>
      {!off && <span className="lab-scan-frame" aria-hidden="true" />}
      <div className="lab-scan-foot">
        {off && <LabIcon name="scan" size={64} />}
        <p role="status">{note ?? (camera === 'on' ? t('aim') : camera === 'starting' ? t('starting') : t(camera))}</p>
        <label className={off ? 'btn primary' : 'btn'}>{t('photo')}<input type="file" className="sr-only" accept="image/*" onChange={(e) => { void fromPhoto(e.target.files?.[0]); e.target.value = '' }} /></label>
      </div>
    </div>
  )
}
