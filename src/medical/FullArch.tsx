import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { Select } from '../layout/Select'
import { planSaved } from '../lib/planStatus'
import {
  applyPreset, IMPLANT_AXES, IMPLANT_KINDS, IMPLANT_SITES, IMPLANT_TOPS, implantStepTitle, jawOf, MATERIALS, newSupport, PRESETS,
  PROSTHESIS_KINDS, prosthesisText, siteFor, span, type Implant, type ImplantAxis, type ImplantKind, type ImplantSite, type ImplantTop,
  type Jaw, type Prosthesis, type ProsthesisKind, type SupportDraft,
} from './implants'
import './implants.css'
import { ToothArch, type ArchInfo, type ArchTexts } from './ToothArch'

type Tooth = Schemas['ToothView']
type Step = Schemas['TreatmentStepView']

/** Как отмечать опоры: «Схема» — челюсть без зубов, «Списком» — клетки номеров. Помним до перезагрузки страницы. */
type PickView = 'scheme' | 'list'
let lastPickView: PickView = 'scheme'

const SCHEME_TEXTS: ArchTexts = {
  jaw: 'Челюсть', upper: 'Верхняя', lower: 'Нижняя', both: 'Обе', hint: 'Нажмите место на челюсти', right: 'ПРАВАЯ', left: 'ЛЕВАЯ',
}

/** Коротко об опоре для строки списка: «наклонный · мультиюнит · скуловая кость». Кость — только если не по номеру зуба. */
function supportChips(s: SupportDraft): string[] {
  return [
    s.kind !== 'REGULAR' ? IMPLANT_KINDS[s.kind].toLowerCase() : '',
    IMPLANT_AXES[s.axis].toLowerCase(),
    s.top ? IMPLANT_TOPS[s.top].toLowerCase() : 'без абатмента',
    s.site !== siteFor(s.number, s.kind) ? IMPLANT_SITES[s.site].toLowerCase() : '',
  ].filter(Boolean)
}

function errorText(e: ApiError | null): string | null {
  return e ? Object.values(e.fieldErrors)[0] ?? e.message : null
}

/**
 * Имплант подробно в окне зуба (V442): вид, прямой/наклонный, что сверху и кость. Кость по умолчанию — по номеру зуба
 * («по номеру зуба» в списке); врач меняет, если имплант стоит иначе (скуловой, птеригоидный).
 */
export function ImplantFields({ number, value, onChange }: { number: number; value: Implant; onChange: (v: Implant) => void }) {
  const set = (patch: Partial<Implant>) => onChange({ ...value, ...patch })
  const auto = siteFor(number, value.kind)
  return (
    <fieldset className="implant-fields" aria-label="Имплант подробно">
      <legend>Имплант</legend>
      <div className="segments wrap" role="group" aria-label="Наклон">
        {(Object.keys(IMPLANT_AXES) as ImplantAxis[]).map((k) => (
          <button key={k} type="button" aria-pressed={value.axis === k} onClick={() => set({ axis: value.axis === k ? undefined : k })}>{IMPLANT_AXES[k]}</button>
        ))}
      </div>
      <div className="implant-grid">
        <label className="field"><span>Вид</span>
          <Select aria-label="Вид импланта" value={value.kind ?? ''} onChange={(e) => {
            const kind = (e.target.value || undefined) as ImplantKind | undefined
            // Скуловой и птеригоидный — своя кость: подставим, если врач кость не выбирал или выбрал прежнюю «по номеру»
            set({ kind, site: value.site && value.site !== siteFor(number, value.kind) ? value.site : undefined })
          }}>
            <option value="">Не указан</option>
            {(Object.keys(IMPLANT_KINDS) as ImplantKind[]).map((k) => <option key={k} value={k}>{IMPLANT_KINDS[k]}</option>)}
          </Select>
        </label>
        <label className="field"><span>Сверху</span>
          <Select aria-label="Что на импланте" value={value.top ?? ''} onChange={(e) => set({ top: (e.target.value || undefined) as ImplantTop | undefined })}>
            <option value="">Не указано</option>
            {(Object.keys(IMPLANT_TOPS) as ImplantTop[]).map((k) => <option key={k} value={k}>{IMPLANT_TOPS[k]}</option>)}
          </Select>
        </label>
        <label className="field implant-site"><span>Где стоит (кость)</span>
          <Select aria-label="Кость" value={value.site ?? ''} onChange={(e) => set({ site: (e.target.value || undefined) as ImplantSite | undefined })}>
            <option value="">По номеру зуба: {IMPLANT_SITES[auto].toLowerCase()}</option>
            {(Object.keys(IMPLANT_SITES) as ImplantSite[]).map((k) => <option key={k} value={k}>{IMPLANT_SITES[k]}</option>)}
          </Select>
        </label>
      </div>
    </fieldset>
  )
}

/**
 * «🦷 Протез на имплантах» — одна операция на ряд зубов (V442): схема (All-on-4, All-on-6, скуловые, съёмный) или свои опоры,
 * вид протеза, балка, материал. «Поставить на карту» — сервер пишет опорам «Имплант» с костью и наклоном, остальным —
 * «Удалён» (понтик), и протез; «В план лечения» — этап на каждый имплант и этап протеза.
 *
 * @param picked выбранные зубы — из них челюсть и ряд (сплошной: от первого до последнего)
 */
export function ProsthesisForm({ patientId, picked, teeth, onDone, onCancel, initialPreset, initialJaw }: {
  patientId: number; picked: readonly number[]; teeth?: readonly Tooth[]; onDone: () => void; onCancel: () => void
  /** Открыли кнопкой под картой из приёма с услугой «All-on-4…» — сразу эта схема (ключ PRESETS) и челюсть. */
  initialPreset?: string | null; initialJaw?: Jaw | null
}) {
  const client = useQueryClient()
  const jaws = [...new Set(picked.filter((n) => n < 50).map(jawOf))]
  const startJaw: Jaw = jaws.length === 1 ? jaws[0]! : initialJaw ?? (initialPreset === 'zygoma' ? 'upper' : 'lower')
  const start = initialPreset && !picked.length ? PRESETS.find((p) => p.key === initialPreset && p.supports[startJaw].length > 0) : undefined
  const [jaw, setJaw] = useState<Jaw>(startJaw)
  const [kind, setKind] = useState<ProsthesisKind>(start?.kind ?? 'FIXED_TEMPORARY')
  const [bar, setBar] = useState(false)
  const [material, setMaterial] = useState('')
  const [preset, setPreset] = useState<string | null>(start?.key ?? null)
  const [row, setRow] = useState<number[]>(() => (start ? applyPreset(start, startJaw).teeth : span(jaw, picked.filter((n) => jawOf(n) === jaw))))
  // Опоры по умолчанию — схема, если открыли с ней; иначе зубы ряда, которые уже имплант на карте
  const [supports, setSupports] = useState<SupportDraft[]>(() => (start ? applyPreset(start, startJaw).supports : row.flatMap((n) => {
    const t = teeth?.find((x) => x.number === n)
    if (t?.state !== 'IMPLANT') return []
    const i = t.implant
    return [{ number: n, kind: i?.kind ?? 'REGULAR', axis: i?.axis ?? 'STRAIGHT', top: i?.top ?? 'MULTI_UNIT', site: i?.site ?? siteFor(n, i?.kind) }]
  })))
  const changeJaw = (j: Jaw) => {
    setJaw(j)
    // Схема выбрана — та же схема на другой челюсти (если там она есть); иначе — ряд из выбранных зубов
    const same = preset ? PRESETS.find((p) => p.key === preset && p.supports[j].length > 0) : undefined
    if (same) {
      const r = applyPreset(same, j)
      setRow(r.teeth)
      setSupports(r.supports)
      return
    }
    setPreset(null)
    setRow(span(j, picked.filter((n) => jawOf(n) === j)))
    setSupports([])
  }
  const pick = (key: string) => {
    const p = PRESETS.find((x) => x.key === key)!
    const r = applyPreset(p, jaw)
    setPreset(key)
    setKind(p.kind)
    setRow(r.teeth)
    setSupports(r.supports)
  }
  const toggle = (n: number) => {
    setPreset(null)
    setSupports(supports.some((s) => s.number === n) ? supports.filter((s) => s.number !== n) : [...supports, newSupport(n, kind)])
  }
  const edit = (n: number, patch: Partial<SupportDraft>) => setSupports(supports.map((s) => (s.number === n ? { ...s, ...patch } : s)))
  const [view, setViewState] = useState<PickView>(lastPickView)
  const setView = (v: PickView) => {
    lastPickView = v
    setViewState(v)
  }
  const [open, setOpen] = useState<number | null>(null)
  /**
   * Схема: место вне ряда — имплант (ряд дотягивается до него, между — понтики); имплант — понтик; понтик в середине — снова
   * имплант, понтик с краю ряда — пусто (ряд короче).
   */
  const tapSlot = (n: number) => {
    setPreset(null)
    if (supports.some((s) => s.number === n)) {
      setSupports(supports.filter((s) => s.number !== n))
      if (open === n) setOpen(null)
      return
    }
    if (!row.includes(n)) {
      setRow(span(jaw, [...row, n]))
      setSupports([...supports, newSupport(n, kind)])
      return
    }
    if (n === row[0] || n === row[row.length - 1]) {
      setRow(row.filter((x) => x !== n))
      return
    }
    setSupports([...supports, newSupport(n, kind)])
  }
  const slotInfo = (n: number): ArchInfo => {
    const s = supports.find((x) => x.number === n)
    const inRow = row.includes(n)
    const prosthesis = inRow ? { id: 0, kind } : null
    if (s) {
      return {
        state: 'IMPLANT', implant: { kind: s.kind, axis: s.axis, top: s.top || undefined, site: s.site }, prosthesis, pressed: true,
        label: `Зуб ${n}: имплант, ${IMPLANT_AXES[s.axis].toLowerCase()}`,
      }
    }
    return { state: 'MISSING', pontic: inRow, prosthesis, pressed: false, label: `Зуб ${n}: ${inRow ? 'понтик' : 'пусто'}` }
  }
  const ordered = row.filter((n) => supports.some((s) => s.number === n)).map((n) => supports.find((s) => s.number === n)!)
  const enough = kind === 'BRIDGE' || ordered.length >= 2

  const place = useMutation<Schemas['ProsthesesPlaced'], ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patients/{patientId}/prostheses', {
      params: { path: { patientId } },
      body: {
        kind, bar, teeth: row, material: material.trim() || undefined,
        implants: ordered.map((s) => ({ number: s.number, implant: { kind: s.kind, axis: s.axis, top: s.top || undefined, site: s.site } })),
      },
    })),
    onSuccess: (fresh) => {
      client.setQueryData(['teeth', patientId], fresh.teeth)
      client.setQueryData(['prostheses', patientId], fresh.prostheses)
      void client.invalidateQueries({ queryKey: ['teeth-history', patientId] })
      onDone()
    },
  })
  // «В план»: каждый имплант — своим этапом на зуб (кость и наклон в названии), затем протез — этапом на всю дугу
  const plan = useMutation<Step[], ApiError>({
    mutationFn: async () => {
      for (const s of ordered) {
        await unwrap(api.POST('/api/patients/{patientId}/plan', { params: { path: { patientId } }, body: { tooth: s.number, title: implantStepTitle(s), stage: 1 } }))
      }
      const what = `${PROSTHESIS_KINDS[kind][1]}${bar ? ' на балке' : ''}${material.trim() ? `, ${material.trim()}` : ''}: ${row[0]}–${row[row.length - 1]}`
      return unwrap(api.POST('/api/patients/{patientId}/plan', { params: { path: { patientId } }, body: { title: what, stage: kind === 'FIXED_TEMPORARY' ? 1 : 2 } }))
    },
    onSuccess: (steps) => {
      planSaved(client, patientId, steps)
      onDone()
    },
  })
  const busy = place.isPending || plan.isPending
  return (
    <section className="prosthesis-form" aria-label="Протез на имплантах">
      <h3>Протез на имплантах</h3>
      {/* Выбор челюсти: зубы с двух челюстей или ни одного (открыли кнопкой под картой) */}
      {jaws.length !== 1 && (
        <div className="segments" role="group" aria-label="Челюсть">
          <button type="button" aria-pressed={jaw === 'upper'} onClick={() => changeJaw('upper')}>Верхняя</button>
          <button type="button" aria-pressed={jaw === 'lower'} onClick={() => changeJaw('lower')}>Нижняя</button>
        </div>
      )}
      <div className="prosthesis-presets" role="group" aria-label="Схема">
        {PRESETS.filter((p) => p.supports[jaw].length > 0).map((p) => (
          <button key={p.key} type="button" className="source-chip" aria-pressed={preset === p.key} onClick={() => pick(p.key)} title={p.hint}>
            {p.title}
          </button>
        ))}
      </div>
      <p className="hint small">
        {preset ? PRESETS.find((p) => p.key === preset)!.hint + '. ' : 'Отметьте импланты на челюсти ниже — или выберите схему. '}
        Схема — подсказка: точную решает хирург по КТ.
      </p>
      <div className="segments wrap" role="group" aria-label="Вид протеза">
        {(Object.keys(PROSTHESIS_KINDS) as ProsthesisKind[]).map((k) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{PROSTHESIS_KINDS[k][0]}</button>
        ))}
      </div>
      <div className="segments" role="group" aria-label="Как отмечать">
        <button type="button" aria-pressed={view === 'scheme'} onClick={() => setView('scheme')}>Схема</button>
        <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')}>Списком</button>
      </div>
      {view === 'scheme' ? (
        <div className="prosthesis-scheme" data-prosthesis={kind}>
          <ToothArch schematic jawLock={jaw} picked={[]} multi={false} onTap={tapSlot} info={slotInfo} texts={SCHEME_TEXTS} swipe={false} />
          <p className="hint small">
            Винт — имплант-опора, пунктир — понтик (зуб будет отмечен удалённым{kind === 'BRIDGE' ? ', коронки остаются опорами' : ''}),
            полоса — протез. Понтик с краю, нажатый ещё раз, — пусто.
          </p>
        </div>
      ) : (
        <>
          <div className="prosthesis-row" role="group" aria-label={`Зубы протеза ${row[0] ?? ''}–${row[row.length - 1] ?? ''}: нажмите опоры`}>
            {row.map((n) => {
              const on = supports.some((s) => s.number === n)
              return (
                <button key={n} type="button" className={`prosthesis-tooth${on ? ' support' : ''}`} aria-pressed={on} onClick={() => toggle(n)}
                  aria-label={`Зуб ${n}: ${on ? 'опора — имплант' : 'промежуточная часть'}`}>
                  <span className="num">{n}</span>
                  <span aria-hidden="true" className="prosthesis-tooth-mark">{on ? '🔩' : 'П'}</span>
                </button>
              )
            })}
          </div>
          {row.length === 0 && <p className="hint small" role="status">Зубов пока нет — выберите схему выше или отметьте на «Схеме».</p>}
          <p className="hint small">🔩 — опора (имплант), П — понтик (промежуточная часть: зуб будет отмечен удалённым{kind === 'BRIDGE' ? ', коронки остаются опорами' : ''}).</p>
        </>
      )}
      {ordered.length > 0 && (
        <div className="support-block">
          {ordered.length > 1 && (
            <label className="support-all"><span>Для всех: сверху</span>
              <Select aria-label="Что на всех имплантах" value={ordered.every((s) => s.top === ordered[0]!.top) ? ordered[0]!.top : 'mixed'}
                onChange={(e) => {
                  if (e.target.value === 'mixed') return
                  const top = e.target.value as ImplantTop | ''
                  setSupports(supports.map((s) => ({ ...s, top })))
                }}>
                <option value="mixed" disabled>Разное</option>
                <option value="">Ничего</option>
                {(Object.keys(IMPLANT_TOPS) as ImplantTop[]).map((k) => <option key={k} value={k}>{IMPLANT_TOPS[k]}</option>)}
              </Select>
            </label>
          )}
          <ul className="support-list" aria-label="Импланты-опоры">
            {ordered.map((s) => {
              const expanded = open === s.number
              return (
                <li key={s.number} className={expanded ? 'open' : undefined}>
                  <button type="button" className="support-head" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : s.number)}
                    aria-label={`Имплант ${s.number}: ${supportChips(s).join(', ')} — ${expanded ? 'свернуть' : 'изменить'}`}>
                    <b className="num">{s.number}</b>
                    <span className="support-chips">{supportChips(s).map((c) => <span key={c} className="support-chip">{c}</span>)}</span>
                    <span className="support-caret" aria-hidden="true">{expanded ? '▾' : '▸'}</span>
                  </button>
                  {expanded && (
                    <div className="support-edit">
                      <div className="segments" role="group" aria-label={`Наклон импланта ${s.number}`}>
                        {(Object.keys(IMPLANT_AXES) as ImplantAxis[]).map((a) => (
                          <button key={a} type="button" aria-pressed={s.axis === a} onClick={() => edit(s.number, { axis: a })}>{IMPLANT_AXES[a]}</button>
                        ))}
                      </div>
                      <label className="field"><span>Вид</span>
                        <Select aria-label={`Вид импланта ${s.number}`} value={s.kind} onChange={(e) => {
                          const k = e.target.value as ImplantKind
                          edit(s.number, { kind: k, site: siteFor(s.number, k) })
                        }}>
                          {(Object.keys(IMPLANT_KINDS) as ImplantKind[]).map((k) => <option key={k} value={k}>{IMPLANT_KINDS[k]}</option>)}
                        </Select>
                      </label>
                      <label className="field"><span>Сверху</span>
                        <Select aria-label={`Что на импланте ${s.number}`} value={s.top} onChange={(e) => edit(s.number, { top: e.target.value as ImplantTop | '' })}>
                          <option value="">Ничего</option>
                          {(Object.keys(IMPLANT_TOPS) as ImplantTop[]).map((k) => <option key={k} value={k}>{IMPLANT_TOPS[k]}</option>)}
                        </Select>
                      </label>
                      <label className="field support-site"><span>Где стоит (кость)</span>
                        <Select aria-label={`Кость импланта ${s.number}`} value={s.site} onChange={(e) => edit(s.number, { site: e.target.value as ImplantSite })}>
                          {(Object.keys(IMPLANT_SITES) as ImplantSite[]).map((k) => <option key={k} value={k}>{IMPLANT_SITES[k]}</option>)}
                        </Select>
                      </label>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}
      <div className="prosthesis-extra">
        <label className="check"><input type="checkbox" checked={bar} onChange={(e) => setBar(e.target.checked)} /> На балке</label>
        <label className="field"><span>Материал</span>
          <input list="prosthesis-materials" maxLength={80} value={material} placeholder="Например, титан + композит" onChange={(e) => setMaterial(e.target.value)} />
          <datalist id="prosthesis-materials">{MATERIALS.map((m) => <option key={m} value={m} />)}</datalist>
        </label>
      </div>
      {!enough && <p className="hint small" role="status">Отметьте хотя бы две опоры-импланта.</p>}
      {(place.error || plan.error) && <p className="error" role="alert">{errorText(place.error ?? plan.error)}</p>}
      <div className="actions">
        <button type="button" className="btn primary" disabled={busy || !enough || row.length < 2} onClick={() => place.mutate()}>Поставить на карту</button>
        <button type="button" className="btn" data-tone="info" disabled={busy || ordered.length === 0} onClick={() => plan.mutate()}>В план лечения</button>
        <button type="button" className="btn ghost" onClick={onCancel}>Отмена</button>
      </div>
    </section>
  )
}

/**
 * Протезы пациента под картой: строка на протез — вид, ряд, опоры; «Изменить» — вид, балка, материал; «Убрать» — только
 * отметку протеза, импланты на карте остаются. Ассистент видит, не правит.
 */
export function ProsthesesList({ patientId, list, readOnly }: { patientId: number; list?: readonly Prosthesis[]; readOnly: boolean }) {
  const client = useQueryClient()
  const [editing, setEditing] = useState<number | null>(null)
  const remove = useMutation<Prosthesis[], ApiError, number>({
    mutationFn: (id) => unwrap(api.DELETE('/api/patients/{patientId}/prostheses/{id}', { params: { path: { patientId, id } } })),
    onSuccess: (fresh) => client.setQueryData(['prostheses', patientId], fresh),
  })
  if (!list?.length) return null
  return (
    <section className="prostheses" aria-label="Протезы">
      <h3>Протезы</h3>
      <ul>
        {list.map((p) => (
          <li key={p.id} data-kind={p.kind}>
            <span className="prosthesis-swatch" aria-hidden="true" />
            <span>{prosthesisText(p)}{p.pontics.length ? <span className="hint"> · понтики {p.pontics.join(', ')}</span> : null}</span>
            {!readOnly && (
              <span className="prosthesis-actions">
                <button type="button" className="btn small" data-tone="warn" onClick={() => setEditing(editing === p.id ? null : p.id)}>Изменить</button>
                <button type="button" className="btn small" data-tone="bad" disabled={remove.isPending} onClick={() => remove.mutate(p.id)}
                  title="Убрать отметку протеза — импланты на карте останутся">Убрать</button>
              </span>
            )}
            {editing === p.id && <ProsthesisEdit patientId={patientId} p={p} onDone={() => setEditing(null)} />}
          </li>
        ))}
      </ul>
      {remove.error && <p className="error" role="alert">{remove.error.message}</p>}
    </section>
  )
}

function ProsthesisEdit({ patientId, p, onDone }: { patientId: number; p: Prosthesis; onDone: () => void }) {
  const client = useQueryClient()
  const [kind, setKind] = useState<ProsthesisKind>(p.kind)
  const [bar, setBar] = useState(p.bar)
  const [material, setMaterial] = useState(p.material ?? '')
  const save = useMutation<Prosthesis[], ApiError>({
    mutationFn: () => unwrap(api.PUT('/api/patients/{patientId}/prostheses/{id}', {
      params: { path: { patientId, id: p.id } }, body: { kind, bar, material: material.trim() || undefined, note: p.note ?? undefined },
    })),
    onSuccess: (fresh) => {
      client.setQueryData(['prostheses', patientId], fresh)
      onDone()
    },
  })
  return (
    <form className="prosthesis-edit" aria-label="Изменить протез" onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
      <div className="segments wrap" role="group" aria-label="Вид протеза">
        {(Object.keys(PROSTHESIS_KINDS) as ProsthesisKind[]).map((k) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{PROSTHESIS_KINDS[k][0]}</button>
        ))}
      </div>
      <label className="check"><input type="checkbox" checked={bar} onChange={(e) => setBar(e.target.checked)} /> На балке</label>
      <label className="field"><span>Материал</span>
        <input list="prosthesis-materials-edit" maxLength={80} value={material} onChange={(e) => setMaterial(e.target.value)} />
        <datalist id="prosthesis-materials-edit">{MATERIALS.map((m) => <option key={m} value={m} />)}</datalist>
      </label>
      {save.error && <p className="error" role="alert">{errorText(save.error)}</p>}
      <div className="actions">
        <button type="submit" className="btn primary" disabled={save.isPending}>Сохранить</button>
        <button type="button" className="btn ghost" onClick={onDone}>Отмена</button>
      </div>
    </form>
  )
}
