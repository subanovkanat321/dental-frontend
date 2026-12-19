import { useMemo, useState } from 'react'

import { ServiceDialog } from './cabinet/ServiceDialog'
import { storyOf } from './cabinet/serviceStory'
import { cabinetText } from './cabinet/texts'
import type { Lang } from './i18n'

/**
 * «🦷 Как это делают — в 3D» у процедуры плана лечения (2026-12-20): чистка, отбеливание, виниры, герметик, удаление, имплант —
 * та же сцена, что у прошедшего визита в кабинете. Услуги без сцены — ничего не показывает.
 */
export function PlanItemStory({ title, lang }: { title?: string | null; lang: Lang }) {
  const [open, setOpen] = useState(false)
  const t = useMemo(() => cabinetText(lang), [lang])
  const story = storyOf(title)
  if (!story) return null
  return (
    <>
      {' '}<button type="button" className="link small" onClick={() => setOpen(true)}>🦷 {t('story3dPlan')}</button>
      {open && <ServiceDialog story={story} t={t} onClose={() => setOpen(false)} />}
    </>
  )
}
