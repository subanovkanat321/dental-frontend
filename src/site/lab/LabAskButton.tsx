import { lazy, Suspense, useState } from 'react'

import { askText } from './labAskTexts'
import { useLab } from './labContext'
import { LabIcon } from './LabIcon'

// Разбор фраз и голос нужны, только когда спросили
const LabAsk = lazy(() => import('./LabAsk').then((m) => ({ default: m.LabAsk })))

/** «Спросите Альтрона» — строкой на «Сегодня». */
export function LabAskButton() {
  const { lang } = useLab()
  const t = askText(lang)
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="lab-askbtn" onClick={() => setOpen(true)}>
        <LabIcon name="sparkles" size={20} /><span><b>{t('open')}</b>{' '}<small>{t('openHint')}</small></span>
      </button>
      {open && <Suspense><LabAsk onClose={() => setOpen(false)} /></Suspense>}
    </>
  )
}
