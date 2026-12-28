import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type KeyboardEvent } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { DateInput } from '../layout/DateInput'
import { Sheet } from '../layout/Sheet'
import { ask } from '../lib/confirm'
import { todayIn } from '../lib/time'
import { dateText } from './ortho'
import {
  anteriorRatio, LOWER, mmText, NORMS, overallRatio, parseMm, ratioText, spaceLeft, spaceText, UPPER,
  type OrthoModel, type Ratio, type Widths,
} from './orthoModels'
import './orthoModels.css'

type Models = Schemas['OrthoModelsModels']

/** «Расчёт моделей» в блоке «Брекеты»: итог последнего замера и окно, где вписывают ширину зубов и место в дуге. */
export function OrthoModelsSection({ patientId, readOnly }: { patientId: number; readOnly: boolean }) {
  const q = useQuery<Models>({
    queryKey: ['ortho-models', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/ortho/models', { params: { path: { patientId } } })),
    retry: false,
  })
  const [open, setOpen] = useState<OrthoModel | 'new' | null>(null)
  if (!q.data) return null
  const items = q.data.items
  if (!items.length && readOnly) return null
  return (
    <div className="ortho-models">
      <h4>Расчёт моделей</h4>
      {items.length === 0
        ? <p className="hint">Ширина зубов и место в дуге: соотношение по Болтону и сколько миллиметров не хватает.</p>
        : (
          <ul aria-label="Замеры">
            {items.map((m) => (
              <li key={m.id}>
                <button type="button" className="ortho-model-row" onClick={() => setOpen(m)}>
                  <b>{dateText(m.day)}</b>
                  <span>{summary(m)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      {!readOnly && <button type="button" className="btn" onClick={() => setOpen('new')}>＋ Замер моделей</button>}
      {open && <ModelSheet key={open === 'new' ? 'new' : open.id} patientId={patientId} model={open === 'new' ? null : open} readOnly={readOnly}
        onClose={() => setOpen(null)} />}
    </div>
  )
}

/** Строка замера в списке: только то, что посчиталось. */
function summary(m: OrthoModel): string {
  const anterior = anteriorRatio(m.widths)
  const overall = overallRatio(m.widths)
  const up = spaceLeft(UPPER, m.widths, m.upperSpace)
  const low = spaceLeft(LOWER, m.widths, m.lowerSpace)
  const parts = [
    overall && `Болтон ${mmText(overall.percent)} %: ${ratioText(overall)}`,
    !overall && anterior && `передние ${mmText(anterior.percent)} %: ${ratioText(anterior)}`,
    up != null && `верх: ${spaceText(up)}`,
    low != null && `низ: ${spaceText(low)}`,
  ].filter(Boolean)
  return parts.length ? parts.join(' · ') : 'измерены не все зубы'
}

function ModelSheet({ patientId, model, readOnly, onClose }: {
  patientId: number
  model: OrthoModel | null
  readOnly: boolean
  onClose: () => void
}) {
  const client = useQueryClient()
  const today = todayIn()
  const [day, setDay] = useState(model?.day ?? today)
  const [texts, setTexts] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(model?.widths ?? {}).map(([n, mm]) => [n, mmText(mm)])))
  const [upper, setUpper] = useState(model?.upperSpace == null ? '' : mmText(model.upperSpace))
  const [lower, setLower] = useState(model?.lowerSpace == null ? '' : mmText(model.lowerSpace))
  const [note, setNote] = useState(model?.note ?? '')
  const [dirty, setDirty] = useState(false)
  const done = (fresh: Models) => {
    client.setQueryData(['ortho-models', patientId], fresh)
    onClose()
  }
  const save = useMutation<Models, ApiError, Schemas['OrthoModelsModelRequest']>({
    mutationFn: (body) => unwrap(api.PUT('/api/patients/{patientId}/ortho/models', { params: { path: { patientId } }, body })),
    onSuccess: done,
  })
  const drop = useMutation<Models, ApiError, number>({
    mutationFn: (id) => unwrap(api.DELETE('/api/patients/{patientId}/ortho/models/{id}', { params: { path: { patientId, id } } })),
    onSuccess: done,
  })
  const widths: Widths = Object.fromEntries(Object.entries(texts).map(([n, t]) => [n, parseMm(t)]))
  const measured = Object.fromEntries(Object.entries(widths).filter((e): e is [string, number] => e[1] != null))
  const change = (n: number, t: string) => { setTexts({ ...texts, [n]: t }); setDirty(true) }
  const anterior = anteriorRatio(widths)
  const overall = overallRatio(widths)
  const spaces = [
    { title: 'Верхняя дуга', mm: spaceLeft(UPPER, widths, parseMm(upper)) },
    { title: 'Нижняя дуга', mm: spaceLeft(LOWER, widths, parseMm(lower)) },
  ]
  const left = [...UPPER, ...LOWER].filter((n) => widths[n] == null).length

  return (
    <Sheet label="Расчёт моделей" title="Расчёт моделей" wide dirty={dirty} onClose={onClose}>
      <form className="model-form" onSubmit={(e) => {
        e.preventDefault()
        save.mutate({ day, widths: measured, upperSpace: parseMm(upper), lowerSpace: parseMm(lower), note: note.trim() || undefined })
      }}>
        <p className="hint">Ширина каждого зуба в самом широком месте, мм. «Далее» или Enter — следующий зуб.</p>
        <Teeth title="Верхние зубы" teeth={UPPER} texts={texts} readOnly={readOnly} onChange={change} />
        <Teeth title="Нижние зубы" teeth={LOWER} texts={texts} readOnly={readOnly} onChange={change} />
        <div className="model-spaces">
          <label className="field"><span>Место в верхней дуге, мм</span>
            <input inputMode="decimal" value={upper} readOnly={readOnly} onChange={(e) => { setUpper(e.target.value); setDirty(true) }} /></label>
          <label className="field"><span>Место в нижней дуге, мм</span>
            <input inputMode="decimal" value={lower} readOnly={readOnly} onChange={(e) => { setLower(e.target.value); setDirty(true) }} /></label>
        </div>
        <p className="hint small">Место — длина дуги по контактам от шестёрки до шестёрки, без самих шестёрок.</p>

        <section className="model-result" aria-label="Итог" aria-live="polite">
          <RatioLine title="Передние шесть" r={anterior} norm={NORMS.anterior} />
          <RatioLine title="Все двенадцать" r={overall} norm={NORMS.overall} />
          {spaces.map((s) => (
            <p key={s.title}><span>{s.title}</span>
              <b data-level={s.mm == null ? undefined : s.mm < 0 ? 'small' : 'ok'}>{s.mm == null ? '—' : spaceText(s.mm)}</b></p>
          ))}
          <p className="hint small">
            {left > 0 && `Не измерено зубов: ${left}. `}Норма Болтона: передние 77,2 ± 1,65 %, все 91,3 ± 1,91 %. Это подсказка, решение принимает врач.
          </p>
        </section>

        <div className="model-spaces">
          <label className="field"><span>Дата замера</span>
            <DateInput max={today} value={day} disabled={readOnly || model != null} onChange={(e) => setDay(e.target.value)} /></label>
          <label className="field"><span>Заметка</span>
            <input value={note} maxLength={300} readOnly={readOnly} onChange={(e) => { setNote(e.target.value); setDirty(true) }} /></label>
        </div>
        {(save.error ?? drop.error) && <p className="error" role="alert">{(save.error ?? drop.error)!.message}</p>}
        {!readOnly && (
          <div className="model-actions">
            <button type="submit" className="btn primary" disabled={save.isPending || Object.keys(measured).length === 0}>Сохранить замер</button>
            {model && <button type="button" className="link danger-link" disabled={drop.isPending}
              onClick={() => void ask(`Удалить замер за ${dateText(model.day)}?`, { ok: 'Удалить' }).then((ok) => ok && drop.mutate(model.id))}>Удалить замер</button>}
          </div>
        )}
      </form>
    </Sheet>
  )
}

function RatioLine({ title, r, norm }: { title: string; r: Ratio | null; norm: { mean: number } }) {
  return (
    <p><span>{title}</span>
      <b data-level={r?.level}>{r ? `${mmText(r.percent)} % · ${ratioText(r)}` : `— (норма ${mmText(norm.mean)} %)`}</b></p>
  )
}

function Teeth({ title, teeth, texts, readOnly, onChange }: {
  title: string
  teeth: number[]
  texts: Record<string, string>
  readOnly: boolean
  onChange: (n: number, text: string) => void
}) {
  // Enter ведёт к следующему полю: измеряют штангенциркулем, и рука одна
  const next = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    const all = [...(e.currentTarget.form?.querySelectorAll<HTMLInputElement>('input[inputmode="decimal"]') ?? [])]
    all[all.indexOf(e.currentTarget) + 1]?.focus()
  }
  return (
    <fieldset className="model-teeth">
      <legend>{title}</legend>
      {teeth.map((n) => (
        <label key={n}><span className="num">{n}</span>
          <input inputMode="decimal" enterKeyHint="next" aria-label={`Ширина зуба ${n}, мм`} value={texts[n] ?? ''} readOnly={readOnly}
            onKeyDown={next} onChange={(e) => onChange(n, e.target.value)} /></label>
      ))}
    </fieldset>
  )
}
