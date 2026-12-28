import { useMemo, useState } from 'react'
import { LineIcon } from '../layout/LineIcon'

import { ServiceDialog } from './cabinet/ServiceDialog'
import { storyOf } from './cabinet/serviceStory'
import { cabinetText } from './cabinet/texts'
import type { Lang } from './i18n'

/**
 * «🦷 Как это делают — в 3D» у процедуры плана лечения (2026-12-20): чистка, отбеливание, виниры, герметик, удаление, имплант —
 * та же сцена, что у прошедшего визита в кабинете. Услуги без сцены — ничего не показывает.
 */
export function PlanItemStory({ title, lang, tooth, onTooth }: {
  title?: string | null; lang: Lang
  /** Номер зуба процедуры и открытие его рассказа по шагам плана (имплант: удаление → имплант → коронка) */
  tooth?: number | null; onTooth?: (n: number) => void
}) {
  const [open, setOpen] = useState(false)
  const t = useMemo(() => cabinetText(lang), [lang])
  const story = storyOf(title)
  if (!story) return null
  if (story === 'implant' && tooth && onTooth) {
    return <>{' '}<button type="button" className="link small" onClick={() => onTooth(tooth)}><LineIcon name="tooth" size={16} />{t('story3dImplantSteps')}</button></>
  }
  return (
    <>
      {' '}<button type="button" className="link small" onClick={() => setOpen(true)}><LineIcon name="tooth" size={16} />{t('story3dPlan')}</button>
      {open && <ServiceDialog story={story} t={t} onClose={() => setOpen(false)} />}
    </>
  )
}
