import { useId, useState, type FormEvent } from 'react'

import type { Schemas } from '../../api/client'
import { Select } from '../../layout/Select'
import { SomInput } from '../../layout/SomInput'
import { ask } from '../../lib/confirm'
import { somNumber, somText } from '../../lib/time'
import { sendSite } from '../web'
import { useKept, useLab } from './labContext'
import { LabIcon } from './LabIcon'
import { moneyText } from './labMoneyTexts'
import { LabPriceNorms } from './LabPriceNorms'
import type { PriceRow } from './labPrice'
import { clinicPricesHref } from './labRoute'
import { LabSaveBar } from './LabSaveBar'
import { chainsFor, chainText, MAX_STAGES, priceBody, priceDraft, readyChains, stageDraft, techsCost, type PriceDraft, type Stage, type StageDraft } from './labStages'
import { stageText, type StageText } from './labStageTexts'
import { LabCard, LabPage, LabSwitch } from './LabUi'
import type { Per } from './labUnits'

type Tech = Schemas['LabTeamViewsTech']

const pers = (t: StageText) => (['UNIT', 'WORK', 'JAW'] as const).map((value) => ({ value, label: t(value) }))

/** «Прайс» → работа: цена и за что она, срок, раздел и этапы — кто что делает по очереди (V566 бэкенда). */
export function LabPricePage({ id }: { id: number }) {
  const { lang, data } = useLab()
  const t = stageText(lang)
  const row = data.own.prices.find((p) => p.id === id)
  if (!row) return <LabPage title={t('about')} back={{ href: '#/prices', label: t('backPrices') }}><p className="hint" role="status">{t('gone')}</p></LabPage>
  return <PriceForm row={row} />
}

function PriceForm({ row }: { row: PriceRow }) {
  const { lang, tr, data, reload, toast, go } = useLab()
  const t = stageText(lang)
  const money = moneyText(lang)
  const sections = useId()
  const [kept, setKept] = useKept<PriceDraft>(`price/${row.id}`)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<{ field: string; text: string } | null>(null)
  const saved = priceDraft(row)
  const draft = kept ?? saved
  const changed = kept !== undefined && JSON.stringify(priceBody(kept)) !== JSON.stringify(priceBody(saved))
  const set = (part: Partial<PriceDraft>) => {
    setKept({ ...draft, ...part })
    setProblem(null)
  }
  const bad = (field: string) => problem?.field === field ? <span className="error" role="alert">{problem.text}</span> : null
  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    const { status, problem: failed } = await sendSite('PUT', `/web/l/prices/${row.id}`, priceBody(draft))
    if (status === 200) {
      await reload()
      setKept(undefined)
      toast({ text: t('saved') })
    } else {
      const error = failed?.errors?.[0]
      setProblem({ field: error?.field ?? '', text: status === 0 ? tr('noData') : error?.message ?? failed?.detail ?? tr('failed') })
    }
    setBusy(false)
  }
  const remove = async () => {
    if (!await ask(t('removeAsk', { name: row.name }), { ok: t('removeOk'), danger: true })) return
    setBusy(true)
    const { status, problem: failed } = await sendSite('DELETE', `/web/l/prices/${row.id}`)
    setBusy(false)
    if (status !== 204) return toast({ bad: true, text: status === 0 ? tr('noData') : failed?.detail ?? tr('failed') })
    setKept(undefined)
    await reload()
    go('#/prices', true)
    toast({ text: t('removed') })
  }
  const own = data.own.clients.flatMap((c) => c.prices.filter((p) => p.priceId === row.id).map((p) => ({ client: c, som: p.som })))
  const same = async () => {
    if (!await ask(money('sameAsk', { name: row.name }), { ok: money('sameOk'), cancel: money('cancel') })) return
    setBusy(true)
    const { status, problem: failed } = await sendSite('DELETE', `/web/l/prices/${row.id}/own`)
    if (status === 204) await reload()
    else toast({ bad: true, text: status === 0 ? tr('noData') : failed?.detail ?? tr('failed') })
    setBusy(false)
  }
  const known = [...new Set(data.own.prices.map((p) => p.section).filter((s): s is string => Boolean(s)))]
  const fields = ['name', 'priceSom', 'days', 'section', 'materialSom', 'norms']
  return (
    <LabPage title={row.name} back={{ href: '#/prices', label: t('backPrices') }}>
      <form className="lab-prices" noValidate onSubmit={(e) => void save(e)}>
        <div className="lab-cols is-price">
          <div className="lab-col">
            <Stages draft={draft} problem={problem} own={row.id} onChange={(stages) => set({ stages })} />
          </div>
          <div className="lab-col">
            <LabCard title={t('about')} className="is-first">
              <label className="field"><span>{t('name')}</span>
                <input value={draft.name} maxLength={80} aria-invalid={problem?.field === 'name' || undefined} onChange={(e) => set({ name: e.target.value })} />{bad('name')}
              </label>
              <div className="lab-perprice">
                <label className="field"><span>{t('price')}</span>
                  <SomInput value={draft.price} aria-invalid={problem?.field === 'priceSom' || undefined} onChange={(price) => set({ price })} />{bad('priceSom')}
                </label>
                <LabSwitch label={t('per')} value={draft.per} options={pers(t)} onChange={(per: Per) => set({ per })} />
              </div>
              <label className="field"><span>{money('material')}</span>
                <SomInput value={draft.material} max={7} aria-invalid={problem?.field === 'materialSom' || undefined} onChange={(material) => set({ material })} />{bad('materialSom')}
                <span className="hint small">{money('materialHint')}</span>
              </label>
              <label className="field"><span>{t('days')}</span>
                <input value={draft.days} inputMode="numeric" aria-invalid={problem?.field === 'days' || undefined} onChange={(e) => set({ days: e.target.value.replace(/\D/g, '').slice(0, 2) })} />{bad('days')}
              </label>
              <div className="field"><label htmlFor={`${sections}-s`}><span>{t('section')}</span></label>
                <input id={`${sections}-s`} list={sections} value={draft.section} maxLength={40} placeholder={t('sectionHint')} aria-invalid={problem?.field === 'section' || undefined} onChange={(e) => set({ section: e.target.value })} />{bad('section')}
                <datalist id={sections}>{known.map((s) => <option key={s} value={s} />)}</datalist>
                {known.some((s) => s !== draft.section) && (
                  <div className="lab-flags">{known.filter((s) => s !== draft.section).slice(0, 6).map((s) => <button key={s} type="button" className="btn small lab-chip" onClick={() => set({ section: s })}>{s}</button>)}</div>
                )}
              </div>
            </LabCard>
            {data.own.stockLow != null && <LabPriceNorms norms={draft.norms} per={draft.per} error={problem?.field === 'norms' ? problem.text : undefined} onChange={(norms) => set({ norms })} />}
            {own.length > 0 && (
              <LabCard title={money('ownTitle')} count={own.length}>
                <ul className="lab-lines">{own.map(({ client, som }) => <li key={client.id}><a href={clinicPricesHref(client.id)}><span>{client.name}</span><strong className="num">{somText(som)}</strong></a></li>)}</ul>
                <button type="button" className="btn lab-start-btn" disabled={busy} onClick={() => void same()}>{money('same')}</button>
              </LabCard>
            )}
            <button type="button" className="btn lab-quiet" disabled={busy} onClick={() => void remove()}>{t('remove')}</button>
          </div>
        </div>
        {problem && !fields.includes(problem.field) && !problem.field.startsWith('stages[') && <p className="error" role="alert">{problem.text}</p>}
        {changed && <LabSaveBar busy={busy} onUndo={() => { setKept(undefined); setProblem(null) }} />}
      </form>
    </LabPage>
  )
}

/** Этапы по порядку: строка — что, кто и почём; нажали — правка на месте. Пусто — готовые цепочки или этапы другой работы. */
function Stages({ draft, own, problem, onChange }: { draft: PriceDraft; own: number; problem: { field: string; text: string } | null; onChange: (stages: StageDraft[]) => void }) {
  const { lang, data } = useLab()
  const t = stageText(lang)
  const names = useId()
  const [open, setOpen] = useState<number | null>(null)
  const { stages, per } = draft
  const others = data.own.prices.filter((p) => p.id !== own && p.stages.length > 0)
  const nextKey = Math.max(-1, ...stages.map((s) => s.key)) + 1
  const take = (list: readonly Stage[]) => {
    onChange(list.map((s, i) => stageDraft(nextKey + i, s)))
    setOpen(null)
  }
  const add = (s: { name: string; kind?: Stage['kind'] }) => {
    onChange([...stages, stageDraft(nextKey, s, per)])
    setOpen(s.kind === 'FITTING' ? null : nextKey)
  }
  const change = (key: number, part: Partial<StageDraft>) => onChange(stages.map((s) => s.key === key ? { ...s, ...part } : s))
  const swap = (i: number, to: number) => onChange(stages.map((s, n) => n === i ? stages[to]! : n === to ? stages[i]! : s))
  const cost = techsCost(stages)
  const wrong = /^stages\[(\d+)\]/.exec(problem?.field ?? '')?.[1]
  // Подсказки названий — из своих этапов других работ и готовых цепочек: «Каркас» везде пишется одинаково
  const known = [...new Set([...data.own.prices.flatMap((p) => p.stages), ...readyChains(lang).flatMap((c) => c.stages)].filter((s) => s.kind === 'WORK').map((s) => s.name))]
  if (stages.length === 0) {
    return (
      <LabCard title={t('stages')} className="lab-stages is-empty">
        <p className="lab-stages-lead">{t('none')}</p>
        <p className="hint">{t('noneHint')}</p>
        <div className="lab-chains" role="group" aria-label={t('take')}>
          {chainsFor(lang, draft.name).map((c) => (
            <button key={c.label} type="button" className="lab-chain" onClick={() => take(c.stages)}><strong>{c.label}</strong><span>{chainText(c.stages)}</span></button>
          ))}
        </div>
        {others.length > 0 && (
          <div className="field"><span>{t('copyFrom')}</span>
            <Select aria-label={t('copyFrom')} locale={lang} value="" onChange={(e) => { const from = others.find((p) => p.id === Number(e.target.value)); if (from) take(from.stages) }}>
              <option value="">{t('copyPick')}</option>
              {others.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </div>
        )}
        <div className="lab-task-actions"><button type="button" className="btn" onClick={() => add({ name: '' })}><LabIcon name="plus" size={18} />{t('addStage')}</button></div>
      </LabCard>
    )
  }
  return (
    <LabCard title={t('stages')} count={stages.length} hint={t('stagesHint')} className="lab-stages">
      <datalist id={names}>{known.map((n) => <option key={n} value={n} />)}</datalist>
      <ol className="lab-stage-list">
        {stages.map((s, i) => (
          <StageRow key={s.key} n={i} last={i === stages.length - 1} stage={s} per={per} techs={data.techs.filter((t) => t.role !== 'COURIER')} names={names} open={open === s.key} error={Number(wrong) === i ? problem!.text : null}
            onOpen={() => setOpen(open === s.key ? null : s.key)} onChange={(part) => change(s.key, part)} onMove={(by) => swap(i, i + by)}
            onRemove={() => { onChange(stages.filter((x) => x.key !== s.key)); setOpen(null) }} />
        ))}
      </ol>
      {stages.length < MAX_STAGES && (
        <div className="lab-task-actions">
          <button type="button" className="btn" onClick={() => add({ name: '' })}><LabIcon name="plus" size={18} />{t('addStage')}</button>
          <button type="button" className="btn" onClick={() => add({ name: t('fitting'), kind: 'FITTING' })}><LabIcon name="plus" size={18} />{t('addFitting')}</button>
        </div>
      )}
      <p className="lab-stages-cost" role="status">
        {cost == null ? <span className="hint">{t('noRates')}</span> : (
          <><strong>{t(`cost${per}`, { som: somText(cost) })}</strong>{draft.price !== '' && <span className="hint"> · {t(draft.material === '' ? 'left' : 'leftAll', { som: somText(Number(draft.price) - cost - Number(draft.material)) })}</span>}</>
        )}
      </p>
    </LabCard>
  )
}

function StageRow({ n, last, stage: s, per, techs, names, open, error, onOpen, onChange, onMove, onRemove }: {
  n: number; last: boolean; stage: StageDraft; per: Per; techs: Tech[]; names: string; open: boolean; error: string | null
  onOpen: () => void; onChange: (part: Partial<StageDraft>) => void; onMove: (by: -1 | 1) => void; onRemove: () => void
}) {
  const { lang } = useLab()
  const t = stageText(lang)
  const id = useId()
  const [ownRates, setOwnRates] = useState(s.techs.some((x) => x.rate !== ''))
  const fitting = s.kind === 'FITTING'
  const chosen = techs.filter((x) => s.techs.some((y) => y.techId === x.id))
  const title = s.name.trim() || t('stageN', { n: n + 1 })
  // Ставка «за зуб» при цене «за зуб» — без пояснения; считают по-разному — говорим, за что она
  const rate = s.rate === '' ? t('noRate') : s.per === per ? somText(Number(s.rate)) : `${somText(Number(s.rate))} ${t(s.per)}`
  const toggle = (techId: number) => onChange({ techs: s.techs.some((x) => x.techId === techId) ? s.techs.filter((x) => x.techId !== techId) : [...s.techs, { techId, rate: '' }] })
  const shown = open || error != null
  return (
    <li className={fitting ? 'lab-stage-row is-fitting' : 'lab-stage-row'}>
      <button type="button" className="lab-stage-head" aria-expanded={shown} aria-controls={id} onClick={onOpen}>
        <span className="lab-step-dot" aria-hidden="true">{n + 1}</span>
        <span className="lab-stage-text">
          <strong>{title}</strong>
          <small>{fitting ? t('atClinic') : [n > 0 && s.together && t('togetherTag'), chosen.length > 0 ? chosen.map((x) => x.name).join(', ') : t('anyone')].filter(Boolean).join(' · ')}</small>
        </span>
        {!fitting && <span className={s.rate === '' ? 'lab-stage-rate hint' : 'lab-stage-rate num'}>{rate}</span>}
        <LabIcon name={shown ? 'up' : 'edit'} size={18} />
      </button>
      {shown && (
        <div id={id} className="lab-stage-edit">
          <label className="field"><span>{t('stage')}</span>
            <input value={s.name} maxLength={60} list={fitting ? undefined : names} placeholder={t('stagePh')} autoFocus={s.name === ''} aria-invalid={error != null && s.name.trim() === '' || undefined} onChange={(e) => onChange({ name: e.target.value })} />
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          {fitting ? <p className="hint">{t('fittingHint')}</p> : (
            <>
              <div className="lab-perprice">
                <label className="field"><span>{t('rate')}</span><SomInput value={s.rate} max={7} onChange={(rate) => onChange({ rate })} /></label>
                <LabSwitch label={t('ratePer')} value={s.per} options={pers(t)} onChange={(p: Per) => onChange({ per: p })} />
              </div>
              <div className="field"><span>{t('who')}</span>
                {techs.length === 0 ? <p className="hint">{t('noTechs')} <a className="lab-textlink" href="#/team">{t('addTechs')}</a></p> : (
                  <>
                    <div className="lab-flags" role="group" aria-label={t('who')}>
                      {techs.map((x) => <button key={x.id} type="button" className="btn small lab-chip" aria-pressed={chosen.includes(x)} onClick={() => toggle(x.id)}>{x.name}</button>)}
                    </div>
                    <span className="hint small">{t('whoHint')}</span>
                  </>
                )}
              </div>
              {chosen.length > 0 && (ownRates ? (
                <div className="lab-ownrates">
                  {chosen.map((x) => (
                    <label key={x.id} className="field"><span>{t('rateOf', { name: x.name })}</span>
                      <SomInput value={s.techs.find((y) => y.techId === x.id)?.rate ?? ''} max={7} placeholder={s.rate ? somNumber(Number(s.rate)) : undefined}
                        onChange={(rate) => onChange({ techs: s.techs.map((y) => y.techId === x.id ? { ...y, rate } : y) })} />
                    </label>
                  ))}
                </div>
              ) : <button type="button" className="lab-more" onClick={() => setOwnRates(true)}>{t('ownRates')}</button>)}
              {n > 0 && <label className="lab-urgent"><input type="checkbox" checked={s.together} onChange={(e) => onChange({ together: e.target.checked })} /> <span>{t('together')}</span></label>}
            </>
          )}
          <div className="lab-stage-tools">
            <button type="button" className="btn small" disabled={n === 0} onClick={() => onMove(-1)}>{t('up')}</button>
            <button type="button" className="btn small" disabled={last} onClick={() => onMove(1)}>{t('down')}</button>
            <button type="button" className="btn small lab-quiet" onClick={onRemove}><LabIcon name="trash" size={17} />{t('drop')}</button>
          </div>
        </div>
      )}
    </li>
  )
}
