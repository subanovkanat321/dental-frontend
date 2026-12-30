import { useCallback, useEffect, useState, type FormEvent } from 'react'

import { ask } from '../../lib/confirm'
import { timeOf } from '../../lib/time'
import { getJson, sendSite } from '../web'
import { useLab } from './labContext'
import { LabIcon } from './LabIcon'
import { asWritten, fireMinutes, needed, numberOf, numeric, shortNumber, toolText, type Recipe, type RecipeDraft, type RecipeKind } from './labToolTexts'
import { LabCard, LabPage } from './LabUi'

type Save = (method: 'POST' | 'PUT' | 'DELETE', path: string, body?: RecipeDraft) => Promise<boolean>

const KINDS: RecipeKind[] = ['MIX', 'METAL', 'FIRE']
const HINT = { MIX: 'mixHint', METAL: 'metalHint', FIRE: 'fireHint' } as const

/** «Инструменты»: сколько жидкости на порошок, сколько металла по воску, программы печи. Цифры вписывает лаборатория, техник видит их у себя. */
export function LabTools() {
  const { lang, tr, toast } = useLab()
  const t = toolText(lang)
  const [recipes, setRecipes] = useState<Recipe[] | null>(null)
  const [failed, setFailed] = useState(false)
  const load = useCallback(() => getJson<{ recipes: Recipe[] }>('/web/l/recipes').then((r) => {
    setFailed(!r.data)
    if (r.data) setRecipes(r.data.recipes)
  }), [])
  useEffect(() => { void load() }, [load])
  const save: Save = async (method, path, body) => {
    const { status, data, problem } = await sendSite<{ recipes: Recipe[] }>(method, `/web/l/recipes${path}`, body)
    if (data) setRecipes(data.recipes)
    else toast({ bad: true, text: status === 0 ? tr('noData') : problem?.errors?.[0]?.message ?? problem?.detail ?? tr('failed') })
    return data != null
  }
  return (
    <LabPage title={t('title')} sub={t('sub')}>
      {!recipes ? failed ? <p className="error" role="alert">{tr('noData')} <button type="button" className="btn small" onClick={() => void load()}>↻</button></p> : <p className="hint">{tr('loading')}</p> : (
        <div className="lab-tools">{KINDS.map((kind) => <Tools key={kind} kind={kind} recipes={recipes.filter((r) => r.kind === kind)} save={save} />)}</div>
      )}
    </LabPage>
  )
}

function Tools({ kind, recipes, save }: { kind: RecipeKind; recipes: Recipe[]; save: Save }) {
  const { lang } = useLab()
  const t = toolText(lang)
  const [form, setForm] = useState<number | 'new' | null>(null)
  const close = () => setForm(null)
  return (
    <LabCard title={t(kind)} hint={recipes.length === 0 || form === 'new' ? t(HINT[kind]) : undefined} className={kind === 'FIRE' ? 'is-fire' : undefined}>
      {recipes.length > 0 && <ul className="lab-recipes">{recipes.map((r) => (
        <li key={r.id}>{form === r.id ? <RecipeForm kind={kind} was={r} save={save} onDone={close} /> : <Row r={r} onEdit={() => setForm(r.id)} />}</li>
      ))}</ul>}
      {form === 'new' ? <RecipeForm kind={kind} save={save} onDone={close} />
        : <button type="button" className="btn" aria-label={`${t('add')}: ${t(kind)}`} onClick={() => setForm('new')}><LabIcon name="plus" size={18} />{t('add')}</button>}
    </LabCard>
  )
}

function Row({ r, onEdit }: { r: Recipe; onEdit: () => void }) {
  const { lang } = useLab()
  const t = toolText(lang)
  const [amount, setAmount] = useState('')
  const n = numberOf(amount)
  const about = r.kind === 'FIRE' ? r.note : [t(r.kind === 'MIX' ? 'per_MIX' : 'per_METAL', { n: asWritten(r.ratio) }), r.spareG && t('plus', { n: asWritten(r.spareG) })].filter(Boolean).join(' ')
  return (
    <div className="lab-recipe">
      <div className="lab-recipe-top">
        <span><strong>{r.name}</strong>{about && <small className="hint">{about}</small>}{r.kind !== 'FIRE' && r.note && <small className="hint">{r.note}</small>}
          {r.lab != null && <small className="hint">{r.lab ? t('from', { lab: r.lab }) : t('fromLab')}</small>}</span>
        {r.lab == null && <button type="button" className="lab-recipe-edit" aria-label={t('editName', { name: r.name })} onClick={onEdit}><LabIcon name="edit" size={18} /></button>}
      </div>
      {r.kind === 'FIRE' ? <Firing r={r} /> : (
        <div className="lab-recipe-count">
          <div className="field"><input inputMode="decimal" autoComplete="off" value={amount} aria-label={t(r.kind === 'MIX' ? 'gramsOf' : 'waxOf', { name: r.name })} placeholder={t(r.kind === 'MIX' ? 'grams' : 'wax')} onChange={(e) => setAmount(numeric(e.target.value))} /></div>
          <LabIcon name="next" size={18} />
          <output className="num">{n ? t(r.kind === 'MIX' ? 'ml' : 'g', { n: shortNumber(needed(r, n)) }) : '—'}</output>
        </div>
      )}
    </div>
  )
}

/** Режим — шагами по порядку, как его набирают на печи. */
function Firing({ r }: { r: Recipe }) {
  const { lang } = useLab()
  const t = toolText(lang)
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000)
    return () => clearInterval(timer)
  }, [])
  const steps = [`${r.startC}°`, r.dryMin && t('drying', { n: asWritten(r.dryMin) }), t('rising', { n: r.rateC! }), r.vacuum && t('vac'), `${r.endC}°`, r.holdMin && t('holding', { n: asWritten(r.holdMin) })].filter(Boolean)
  const min = fireMinutes(r)
  const time = timeOf(new Date(now.getTime() + min * 60_000).toISOString())
  return (
    <>
      <ol className="lab-firing">{steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
      <p className="hint small">{min < 60 ? t('takes', { n: min, time }) : t('takesLong', { h: Math.floor(min / 60), n: min % 60, time })}</p>
    </>
  )
}

type Field = 'ratio' | 'spareG' | 'startC' | 'dryMin' | 'rateC' | 'endC' | 'holdMin'

function RecipeForm({ kind, was, save, onDone }: { kind: RecipeKind; was?: Recipe; save: Save; onDone: () => void }) {
  const { lang } = useLab()
  const t = toolText(lang)
  const [name, setName] = useState(was?.name ?? '')
  const [note, setNote] = useState(was?.note ?? '')
  const [vacuum, setVacuum] = useState(was?.vacuum ?? false)
  const [numbers, setNumbers] = useState<Record<Field, string>>(() => ({
    ratio: asWritten(was?.ratio), spareG: asWritten(was?.spareG), startC: asWritten(was?.startC), dryMin: asWritten(was?.dryMin), rateC: asWritten(was?.rateC), endC: asWritten(was?.endC), holdMin: asWritten(was?.holdMin),
  }))
  const [busy, setBusy] = useState(false)
  const n = (f: Field) => numberOf(numbers[f]) ?? undefined
  const ready = name.trim() !== '' && (kind === 'FIRE' ? n('startC') != null && Boolean(n('rateC')) && Boolean(n('endC')) : Boolean(n('ratio')))
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy || !ready) return
    setBusy(true)
    const body: RecipeDraft = kind === 'FIRE'
      ? { kind, name: name.trim(), startC: n('startC'), dryMin: n('dryMin'), rateC: n('rateC'), endC: n('endC'), holdMin: n('holdMin'), vacuum, note: note.trim() || undefined }
      : { kind, name: name.trim(), ratio: n('ratio'), spareG: kind === 'METAL' ? n('spareG') : undefined, note: note.trim() || undefined }
    if (await save(was ? 'PUT' : 'POST', was ? `/${was.id}` : '', body)) onDone()
    else setBusy(false)
  }
  const remove = async () => {
    if (!await ask(t('removeAsk', { name: was!.name }), { ok: t('remove'), cancel: t('cancel'), danger: true })) return
    setBusy(true)
    if (!await save('DELETE', `/${was!.id}`)) setBusy(false)
  }
  const number = (f: Field, label: string, whole = false, hint?: string) => (
    <label className="field"><span>{label}</span>
      <input inputMode={whole ? 'numeric' : 'decimal'} autoComplete="off" value={numbers[f]} placeholder={hint} onChange={(e) => setNumbers({ ...numbers, [f]: whole ? e.target.value.replace(/\D/g, '').slice(0, 4) : numeric(e.target.value) })} />
    </label>
  )
  return (
    <form className="lab-task-form" noValidate onSubmit={(e) => void submit(e)}>
      <label className="field"><span>{t('name')}</span><input autoFocus value={name} maxLength={60} placeholder={t(`namePh_${kind}`)} onChange={(e) => setName(e.target.value)} /></label>
      {kind === 'FIRE' ? (
        <>
          <div className="lab-recipe-fields">{number('startC', t('start'), true)}{number('dryMin', t('dry'))}{number('rateC', t('rate'), true)}{number('endC', t('end'), true)}{number('holdMin', t('hold'))}</div>
          <button type="button" className="btn small lab-chip" aria-pressed={vacuum} onClick={() => setVacuum(!vacuum)}>{t('vacuum')}</button>
        </>
      ) : <div className="lab-recipe-fields">{number('ratio', t(`ratio_${kind}`))}{kind === 'METAL' && number('spareG', t('spare'), false, t('spareHint'))}</div>}
      <label className="field"><span>{t('note')}</span><input value={note} maxLength={200} placeholder={kind === 'FIRE' ? t('notePh') : ''} onChange={(e) => setNote(e.target.value)} /></label>
      <div className="lab-task-actions">
        <button type="submit" className="btn primary" disabled={busy || !ready}>{t('save')}</button>
        <button type="button" className="btn" onClick={onDone}>{t('cancel')}</button>
        {was && <button type="button" className="btn danger" disabled={busy} onClick={() => void remove()}>{t('remove')}</button>}
      </div>
    </form>
  )
}
