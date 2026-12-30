import { useEffect, useState } from 'react'

import type { Schemas } from '../../api/client'
import { dateOf, somText } from '../../lib/time'
import { linkDayText } from '../linkPage'
import { getJson, sendSite } from '../web'
import { useLab } from './labContext'
import { ownText } from './labOwnTexts'
import { LabReworkCause, type Cause } from './LabReworkCause'
import { reworkText, type Rework } from './labReworkTexts'
import { LabCard } from './LabUi'

type Reworks = Schemas['LabReworkViewsReworks']

/** Почему заказ возвращали: у своего заказа и у наряда клиники Tish одинаково. Не возвращали — карточки нет. stamp сменился — читаем заново. */
export function LabReworks({ path, stamp }: { path: string; stamp?: string }) {
  const { lang, can, toast } = useLab()
  const t = reworkText(lang)
  const [data, setData] = useState<Reworks | null>(null)
  const [draft, setDraft] = useState<Cause | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let live = true
    void getJson<Reworks>(`${path}/reworks`).then((r) => { if (live && r.data) setData(r.data) })
    return () => { live = false }
  }, [path, stamp])
  if (!data?.reworked) return null
  const last = data.list[0]
  const save = async (c: Cause) => {
    setBusy(true)
    const { data: saved, problem } = await sendSite<Reworks>('PUT', `${path}/reworks`, { reason: c.reason, fault: c.fault, materialSom: c.material ? Number(c.material) : undefined })
    setBusy(false)
    if (!saved) return toast({ text: problem?.detail ?? ownText(lang)('failed'), bad: true })
    setData(saved)
    setDraft(null)
  }
  return (
    <LabCard title={data.list.length > 1 ? t('titleN', { n: data.list.length }) : t('title')} hint={t('private')} className="is-rework">
      {data.list.length > 0 && <ul className="lab-reworks">{data.list.map((r) => <Row key={r.returnedAt} r={r} />)}</ul>}
      {draft ? (
        <form className="lab-task-form" onSubmit={(e) => { e.preventDefault(); void save(draft) }}>
          <LabReworkCause lang={lang} value={draft} money={can.money} onChange={setDraft} />
          <div className="lab-task-actions">
            <button type="submit" className="btn primary" disabled={busy}>{t('save')}</button>
            <button type="button" className="btn" onClick={() => setDraft(null)}>{t('cancel')}</button>
          </div>
        </form>
      ) : <button type="button" className="btn" onClick={() => setDraft({ reason: last?.reason, fault: last?.fault, material: last?.materialSom != null ? String(last.materialSom) : '' })}>{t(last?.reason ? 'change' : 'name')}</button>}
    </LabCard>
  )
}

function Row({ r }: { r: Rework }) {
  const { lang } = useLab()
  const t = reworkText(lang)
  const sums = [r.materialSom ? t('materials', { som: somText(r.materialSom) }) : '', r.techsSom ? t('techs', { som: somText(r.techsSom) }) : '', r.chargedSom ? t('charged', { som: somText(r.chargedSom) }) : ''].filter(Boolean)
  return (
    <li>
      <span><strong>{t(r.reason ?? 'none')}</strong>{r.fault && ` · ${t(r.fault === 'LAB' ? 'byLab' : 'byClinic')}`}<small className="hint">{linkDayText(lang, dateOf(r.returnedAt))}</small></span>
      {sums.length > 0 && <small>{sums.join(' · ')}</small>}
    </li>
  )
}
