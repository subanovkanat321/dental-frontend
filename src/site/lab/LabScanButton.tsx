import { lazy, Suspense, useState } from 'react'

import { blankText } from './labBlankTexts'
import { useLab } from './labContext'
import { LabIcon } from './LabIcon'

// Камера и чтение QR нужны, только когда нажали
const LabScan = lazy(() => import('./LabScan').then((m) => ({ default: m.LabScan })))

/** «Сканировать бланк» — на телефоне и планшете: камера открывает заказ, с которым пришли. На компьютере быстрее набрать номер. */
export function LabScanButton() {
  const { lang } = useLab()
  const [open, setOpen] = useState(false)
  const label = blankText(lang)('scan')
  return (
    <>
      <button type="button" className="lab-scanbtn" aria-label={label} title={label} onClick={() => setOpen(true)}><LabIcon name="scan" size={22} /></button>
      {open && <Suspense><LabScan onClose={() => setOpen(false)} /></Suspense>}
    </>
  )
}
