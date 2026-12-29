import { useMemo, useState } from 'react'

import type { JawLook } from '../../atlas/engine/engine'
import type { JawPaint } from '../../atlas/engine/realJawScene'
import { ALL_FDI } from '../../atlas/fdi'
import JawViewer from '../../jaw3d/JawViewer'
import type { LinkLang } from '../linkPage'
import { jawOf, sideOf, WORK_COLOR, type DrawnWork } from './labTeethModel'
import { teethText } from './labTeethTexts'
import { LabSwitch } from './LabUi'
import '../../jaw3d/jaw3d.css'

type From = 'front' | 'side' | 'top' | 'upper' | 'lower'

/** 3D-челюсть с зубами заказа: цвет — из наряда, иначе бирюзовый. Работа в одной челюсти — сверху видна только она; в обеих — каждая своей кнопкой. */
export default function LabTeeth3d({ lang, works, onFail }: { lang: LinkLang; works: DrawnWork[]; onFail: () => void }) {
  const t = teethText(lang)
  const [from, setFrom] = useState<From>('front')
  const [only, setOnly] = useState(false)
  const [picked, setPicked] = useState<number | null>(null)
  const key = works.map((w) => `${w.teeth.join('.')}:${w.color ?? ''}`).join('|')
  const { teeth, colors } = useMemo(() => {
    const map = new Map<number, string>()
    for (const w of works) for (const n of w.teeth) map.set(n, w.color ?? WORK_COLOR)
    return { teeth: [...map.keys()], colors: map }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- works читаем по key: экран перерисовывается, а модель перекрашивать незачем
  }, [key])
  const paint = useMemo(() => new Map<number, JawPaint>(ALL_FDI.map((n) => {
    const color = colors.get(n)
    return [n, color ? { color } : { color: '#ffffff', faded: !only, hidden: only }]
  })), [colors, only])
  const jaw = jawOf(teeth)
  const look = useMemo((): JawLook => from === 'front' ? { from, jaw: 'both' } : from === 'side' ? { from: sideOf(teeth), jaw: 'both' }
    : { from: 'top', jaw: from === 'top' ? jaw : from }, [from, jaw, teeth])
  const views: From[] = ['front', 'side', ...(jaw === 'both' ? ['upper', 'lower'] as const : ['top'] as const)]
  const work = picked == null ? undefined : works.find((w) => w.teeth.includes(picked))
  return (
    <div className="lab-3d">
      <JawViewer paint={paint} selected={work ? picked : null} roots={false} look={look} alt={t('model', { teeth: teeth.join(', ') })} loadingText={t('loading')} onFail={onFail}
        label={work && picked != null ? { number: String(picked), text: work.shade ? `${work.work} · ${work.shade}` : work.work, color: work.color ?? WORK_COLOR } : null}
        onPick={(n) => setPicked((was) => (was === n || !colors.has(n) ? null : n))} />
      <LabSwitch label={t('from')} value={from} onChange={setFrom} options={views.map((value) => ({ value, label: t(value) }))} />
      <label className="check"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /><span>{t('only')}</span></label>
      <p className="hint small">{t('turn')}. {t('credit')}</p>
    </div>
  )
}
