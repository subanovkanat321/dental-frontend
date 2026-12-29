import { useState, type FormEvent } from 'react'

import { Select } from '../../layout/Select'
import { SomInput } from '../../layout/SomInput'
import { somNumber } from '../../lib/time'
import { sendSite } from '../web'
import { useKept, useLab } from './labContext'
import { LabIcon } from './LabIcon'
import { moneyText, pdfHref } from './labMoneyTexts'
import type { OwnClient } from './labOwnTexts'
import { pageText } from './labPageTexts'
import { sectionsOf } from './labPrice'
import { ownClinicHref } from './labRoute'
import { LabSaveBar } from './LabSaveBar'
import { stageText } from './labStageTexts'
import { LabCard, LabEmpty, LabPage } from './LabUi'

/** Работа прайса → своя цена цифрами; пусто — по общему прайсу. */
type Draft = Record<number, string>

const OFF = [5, 10, 15]
const saved = (c: OwnClient): Draft => Object.fromEntries(c.prices.map((p) => [p.priceId, String(p.som)]))

/** «Цены для клиники» (V582 бэкенда): общий прайс, и рядом — своя цена там, где договорились иначе. */
export function LabClientPrices({ client: c }: { client: OwnClient }) {
  const { lang, tr, data, reload, toast } = useLab()
  const t = moneyText(lang)
  const [draft, setDraft] = useKept<Draft>(`prices/${c.id}`)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const rows = data.own.prices
  const values = draft ?? saved(c)
  const body = (d: Draft) => rows.filter((p) => (d[p.id] ?? '') !== '').map((p) => ({ priceId: p.id, som: Number(d[p.id]) }))
  const changed = draft !== undefined && JSON.stringify(body(draft)) !== JSON.stringify(body(saved(c)))
  const others = data.own.clients.filter((x) => x.id !== c.id && x.prices.length > 0)
  const update = (next: Draft | undefined) => {
    setDraft(next)
    setError(null)
  }
  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    const { status, problem } = await sendSite('PUT', `/web/l/own/clients/${c.id}/prices`, { prices: body(values) })
    if (status === 200) {
      await reload()
      update(undefined)
      toast({ text: t('saved') })
    } else setError(status === 0 ? tr('noData') : problem?.errors?.[0]?.message ?? problem?.detail ?? tr('failed'))
    setBusy(false)
  }
  return (
    <LabPage title={t('title')} sub={c.name} back={{ href: ownClinicHref(c.id), label: c.name }}
      actions={rows.length > 0 && <a className="btn" href={pdfHref(lang, c.id)} target="_blank" rel="noopener noreferrer"><LabIcon name="orders" size={18} />{t('pdf')}</a>}>
      {rows.length === 0 ? <LabEmpty icon="prices" title={t('noPrices')}><a className="btn primary" href="#/prices">{t('toPrices')}</a></LabEmpty> : (
        <form className="lab-prices" noValidate onSubmit={(e) => void save(e)}>
          <p className="hint">{t('pageHint')}</p>
          <div className="lab-card lab-priceways">
            <div className="field"><span>{t('off')}</span>
              <div className="lab-flags">
                {/* До десятков: 5 500, а не 5 525 */}
                {OFF.map((n) => <button key={n} type="button" className="btn small lab-chip" onClick={() => update({ ...values, ...Object.fromEntries(rows.filter((p) => p.priceSom).map((p) => [p.id, String(Math.round(p.priceSom! * (100 - n) / 1000) * 10)])) })}>−{n} %</button>)}
                <button type="button" className="btn small lab-chip" onClick={() => update({})}>{t('clear')}</button>
              </div>
            </div>
            {others.length > 0 && (
              <div className="field"><span>{t('copyFrom')}</span>
                <Select aria-label={t('copyFrom')} locale={lang} value="" onChange={(e) => { const from = others.find((x) => x.id === Number(e.target.value)); if (from) update(saved(from)) }}>
                  <option value="">{t('copyPick')}</option>
                  {others.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </Select>
              </div>
            )}
          </div>
          {sectionsOf(rows).map((section, _, all) => (
            <LabCard key={section} title={section || (all.length > 1 ? stageText(lang)('noSection') : tr('prices'))}>
              <ul className="lab-ownprices">
                {rows.filter((p) => (p.section ?? '') === section).map((p) => (
                  <li key={p.id}>
                    <span>{p.name}<small className="hint">{p.priceSom == null ? pageText(lang)('byDeal') : `${somNumber(p.priceSom)} ${pageText(lang)('som')}`} · {stageText(lang)(p.per)}</small></span>
                    <SomInput value={values[p.id] ?? ''} placeholder={p.priceSom == null ? '—' : somNumber(p.priceSom)} aria-label={`${t('title')}: ${p.name}`} onChange={(som) => update({ ...values, [p.id]: som })} />
                  </li>
                ))}
              </ul>
            </LabCard>
          ))}
          {error && <p className="error" role="alert">{error}</p>}
          {changed && <LabSaveBar busy={busy} onUndo={() => update(undefined)} />}
        </form>
      )}
    </LabPage>
  )
}
