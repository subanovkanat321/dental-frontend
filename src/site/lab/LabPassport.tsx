import { useEffect, useState } from 'react'

import type { Schemas } from '../../api/client'
import type { LinkLang } from '../linkPage'
import { getJson, sendSite, type SiteProblem } from '../web'
import { useLab } from './labContext'
import { LabIcon } from './LabIcon'
import { ownText } from './labOwnTexts'
import { passportText } from './labPassportTexts'
import { digits } from './labStockDraft'

type Files = Schemas['LabFileViewsFiles']
type Row = { id: number; name: string; lot: string }

const MAX = 10
/** Срок гарантии у лаборатории обычно один — помним прошлый на этом устройстве. */
const MONTHS = 'dental.labWarranty'

function lastMonths(): string {
  try {
    return localStorage.getItem(MONTHS) ?? '12'
  } catch {
    return '12'
  }
}

/** Форма паспорта: материалы и партии уже подставлены по норме прайса, остаётся проверить. Готовый PDF — в файлах заказа. */
export function LabPassport({ path, onDone, onCancel }: { path: string; onDone: (files: Files) => void; onCancel: () => void }) {
  const { lang, toast } = useLab()
  const t = passportText(lang)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [months, setMonths] = useState(lastMonths)
  const [terms, setTerms] = useState('')
  const [into, setInto] = useState<LinkLang>(lang)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<SiteProblem | null>(null)
  useEffect(() => {
    let live = true
    void getJson<Schemas['LabPassportViewsBlank']>(`${path}/passport`).then(({ data }) => {
      if (live) setRows((data?.materials ?? []).map((m, id) => ({ id, name: m.name, lot: m.lot ?? '' })))
    })
    return () => { live = false }
  }, [path])
  if (!rows) return null
  const change = (id: number, part: Partial<Row>) => setRows(rows.map((r) => r.id === id ? { ...r, ...part } : r))
  const save = async () => {
    setBusy(true)
    const { data, problem: failed } = await sendSite<Files>('POST', `${path}/passport`, {
      months: months ? Number(months) : undefined, terms: terms.trim() || undefined, lang: into,
      materials: rows.filter((r) => r.name.trim() || r.lot.trim()).map((r) => ({ name: r.name.trim(), lot: r.lot.trim() || undefined })),
    })
    setBusy(false)
    if (!data) return setProblem(failed ?? {})
    try {
      localStorage.setItem(MONTHS, months)
    } catch {
      // приватный режим: срок просто не запомним
    }
    toast({ text: t('done') })
    onDone(data)
  }
  return (
    <form className="lab-task-form lab-passport" aria-label={t('passport')} onSubmit={(e) => { e.preventDefault(); void save() }}>
      <p className="hint small">{t('hint')}</p>
      {rows.length > 0 && <ul>{rows.map((r, i) => (
        <li key={r.id}>
          <label className="field"><input aria-label={t('material', { n: i + 1 })} placeholder={t('material', { n: i + 1 })} maxLength={80} value={r.name} onChange={(e) => change(r.id, { name: e.target.value })} /></label>
          <label className="field"><input aria-label={t('lot', { n: i + 1 })} placeholder={t('lotPh')} maxLength={40} autoComplete="off" value={r.lot} onChange={(e) => change(r.id, { lot: e.target.value })} /></label>
          <button type="button" className="lab-iconbtn" aria-label={t('drop', { n: i + 1 })} onClick={() => setRows(rows.filter((x) => x.id !== r.id))}><LabIcon name="close" /></button>
        </li>
      ))}</ul>}
      {rows.length < MAX && <button type="button" className="btn small" onClick={() => setRows([...rows, { id: Math.max(-1, ...rows.map((r) => r.id)) + 1, name: '', lot: '' }])}><LabIcon name="plus" size={18} />{t('add')}</button>}
      <div className="lab-passport-term">
        <label className="field">{t('months')}<input inputMode="numeric" autoComplete="off" value={months} onChange={(e) => setMonths(digits(e.target.value).slice(0, 3))} /></label>
        <label className="field">{t('terms')}<input maxLength={500} placeholder={t('termsPh')} value={terms} onChange={(e) => setTerms(e.target.value)} /></label>
      </div>
      <div className="lab-passport-lang" role="group" aria-label={t('lang')}>
        {(['ru', 'ky'] as const).map((l) => <button key={l} type="button" className="btn small lab-chip" aria-pressed={into === l} onClick={() => setInto(l)}>{t(l)}</button>)}
      </div>
      {problem && <p className="error" role="alert">{problem.errors?.[0]?.message ?? problem.detail ?? ownText(lang)('failed')}</p>}
      <div className="lab-task-actions">
        <button type="submit" className="btn primary" disabled={busy}>{t('make')}</button>
        <button type="button" className="btn" onClick={onCancel}>{t('cancel')}</button>
      </div>
    </form>
  )
}
