import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { ask } from '../lib/confirm'
import { todayIn } from '../lib/time'
import { DateInput } from '../layout/DateInput'
import {
  ago, dateText, ELASTIC_SIZES, ELASTICS, FORCES, itemText, JAWS, KINDS, LIGATURE_COLORS, LIGATURES, lastOf, nextSize,
  SIDES, SPRING_MATERIALS, SPRINGS, WIRE_MATERIALS,
  type Force, type Jaw, type Material, type OrthoItem, type OrthoKind, type OrthoLog, type Side, type Variant, type WireSize,
} from './ortho'
import { ElasticMap } from './ElasticMap'
import { hooksText, parseHooks, toggleHook, usualHooks, type Hooks } from './elasticHooks'
import { OrthoCephSection } from './OrthoCeph'
import { OrthoExpanderSection } from './OrthoExpander'
import { OrthoModelsSection } from './OrthoModels'
import { OrthoPlanSection } from './OrthoPlan'
import { OrthoRetentionSection } from './OrthoRetention'
import { PhotoProtocolSection } from './PhotoProtocol'
import './ortho.css'

/**
 * «🦷 Брекеты» под картой зубов (V446): что стоит сейчас — дуга и лигатуры на каждой челюсти, пружины и резинки — и
 * «Добавить» одним-двумя нажатиями: следующая дуга по порядку подсвечена, «Как в прошлый раз» заполняет форму. Ниже — вся
 * история. Просьба ортодонта: «не помню, какую дугу ставил в прошлый раз».
 *
 * Блок раскрыт, когда у пациента уже есть записи или в приёме услуга про брекеты; иначе — маленькая кнопка, и то если
 * клиника ставит брекеты (offered: такая услуга в прайсе).
 */
export function OrthoBlock({ patientId, readOnly, hint, appointmentId, offered = true }: {
  patientId: number
  readOnly: boolean
  /** В приёме услуга про брекеты: блок сразу открыт */
  hint: boolean
  appointmentId?: number
  /** В прайсе клиники есть брекеты/ортодонтия (или прайс пуст) — показать кнопку «Брекеты» */
  offered?: boolean
}) {
  const log = useQuery({
    queryKey: ['ortho', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/ortho', { params: { path: { patientId } } })),
    retry: false,
  })
  const [opened, setOpened] = useState(false)
  const [adding, setAdding] = useState<OrthoKind | null>(null)
  const items = log.data?.items ?? []
  if (!log.data) return null
  if (!items.length && !hint && !opened) {
    if (readOnly || !offered) return null
    return (
      <button type="button" className="btn ortho-open" onClick={() => setOpened(true)}>🦷 Брекеты: дуги, лигатуры, резинки</button>
    )
  }
  return (
    <section className="ortho" aria-label="Брекеты">
      <h3>🦷 Брекеты</h3>
      <OrthoNow log={log.data} patientId={patientId} readOnly={readOnly} />
      {!readOnly && (adding ? (
        <OrthoForm key={adding} kind={adding} patientId={patientId} items={items} appointmentId={appointmentId}
          onKind={setAdding} onDone={() => setAdding(null)} />
      ) : (
        <div className="ortho-add" role="group" aria-label="Добавить">
          {(Object.keys(KINDS) as OrthoKind[]).map((k) => (
            <button key={k} type="button" className={k === 'WIRE' ? 'btn primary' : 'btn'} onClick={() => setAdding(k)}>
              ＋ {KINDS[k].title}
            </button>
          ))}
        </div>
      ))}
      <OrthoPlanSection patientId={patientId} readOnly={readOnly} />
      <div className="ortho-calc">
        <OrthoExpanderSection patientId={patientId} readOnly={readOnly} />
        <PhotoProtocolSection patientId={patientId} readOnly={readOnly} />
        <OrthoModelsSection patientId={patientId} readOnly={readOnly} />
        <OrthoCephSection patientId={patientId} readOnly={readOnly} />
        <OrthoRetentionSection patientId={patientId} readOnly={readOnly} />
      </div>
      <OrthoHistory items={items} patientId={patientId} readOnly={readOnly} />
    </section>
  )
}

function useRemove(patientId: number) {
  const client = useQueryClient()
  return useMutation<OrthoLog, ApiError, number>({
    mutationFn: (id) => unwrap(api.POST('/api/patients/{patientId}/ortho/items/{id}/remove', { params: { path: { patientId, id } } })),
    onSuccess: (fresh) => client.setQueryData(['ortho', patientId], fresh),
  })
}

/** «Сейчас»: по строке на дугу и лигатуры каждой челюсти, пружины и резинки списком. Каждую можно «Снять». */
function OrthoNow({ log, patientId, readOnly }: { log: OrthoLog; patientId: number; readOnly: boolean }) {
  const remove = useRemove(patientId)
  const today = todayIn()
  const rows: { key: string; title: string; item?: OrthoItem }[] = []
  for (const kind of ['WIRE', 'LIGATURE'] as const) {
    for (const jaw of ['UPPER', 'LOWER'] as const) {
      const item = log.active.find((i) => i.kind === kind && i.jaw === jaw)
      // Лигатуры показываем, только если их ставили: без них строка «нет» только мешает
      if (kind === 'LIGATURE' && !item) continue
      rows.push({ key: `${kind}-${jaw}`, title: `${KINDS[kind].title} · ${JAWS[jaw].toLowerCase()}`, item })
    }
  }
  for (const item of log.active.filter((i) => i.kind === 'SPRING' || i.kind === 'ELASTIC')) {
    rows.push({ key: String(item.id), title: item.jaw ? `${KINDS[item.kind].title} · ${JAWS[item.jaw].toLowerCase()}` : KINDS[item.kind].title, item })
  }
  if (!log.active.length) {
    return <p className="hint ortho-empty">Пока ничего не стоит.{readOnly ? '' : ' Начните с «＋ Дуга» — размер подскажем.'}</p>
  }
  return (
    <div className="ortho-now" aria-label="Сейчас стоит">
      <ul>
        {rows.map(({ key, title, item }) => (
          <li key={key} data-kind={item?.kind ?? 'WIRE'} className={item ? undefined : 'empty'}>
            <span className="ortho-icon" aria-hidden="true">{KINDS[item?.kind ?? 'WIRE'].icon}</span>
            <span className="ortho-now-text">
              <span className="hint small">{title}</span>
              {item ? (
                <span><b>{itemText(item)}</b> <span className="hint">с {dateText(item.placedOn)}, {ago(item.placedOn, today)}</span></span>
              ) : <span className="hint">нет</span>}
            </span>
            {item && !readOnly && (
              <button type="button" className="btn small ghost" disabled={remove.isPending}
                onClick={() => void ask(`Снять: ${itemText(item)}?`).then((ok) => ok && remove.mutate(item.id))}>Снять</button>
            )}
          </li>
        ))}
      </ul>
      {remove.error && <p className="error" role="alert">{remove.error.message}</p>}
    </div>
  )
}

type JawPick = Jaw | 'BOTH'

const jawsOf = (j: JawPick): Jaw[] => (j === 'BOTH' ? ['UPPER', 'LOWER'] : [j])

function OrthoForm({ kind, patientId, items, appointmentId, onKind, onDone }: {
  kind: OrthoKind
  patientId: number
  items: OrthoItem[]
  appointmentId?: number
  onKind: (k: OrthoKind) => void
  onDone: () => void
}) {
  const client = useQueryClient()
  const sizes = useQuery({
    queryKey: ['ortho-wire-sizes'],
    queryFn: () => unwrap(api.GET('/api/ortho/wire-sizes')),
    enabled: kind === 'WIRE',
    staleTime: 5 * 60_000,
  })
  const last = lastOf(items, kind)
  // Дуга и лигатуры: челюсть — как в прошлый раз ставили на обе (две записи в один день) или одну
  const lastBoth = last?.jaw != null && items.some((i) => i.kind === kind && i.placedOn === last.placedOn && i.jaw !== last.jaw)
  // Пружину ставят между конкретными зубами одной челюсти — «Обе» ей не нужна
  const [jaw, setJaw] = useState<JawPick>(kind === 'SPRING' ? last?.jaw ?? 'UPPER' : last?.jaw ? (lastBoth ? 'BOTH' : last.jaw) : 'BOTH')
  const lastWire = (j: JawPick) => lastOf(items, 'WIRE', j === 'BOTH' ? undefined : j)
  const [size, setSize] = useState<string>(kind === 'ELASTIC' ? last?.size ?? '' : '')
  const [shape, setShape] = useState<'ROUND' | 'RECT' | null>(null)
  const [material, setMaterial] = useState<Material | ''>(kind === 'WIRE' || kind === 'SPRING' ? last?.material ?? '' : '')
  // Лигатуры чаще всего эластичные — выбраны сразу; у резинок сторона по умолчанию — обе
  const [variant, setVariant] = useState<Variant | ''>(last?.variant ?? (kind === 'LIGATURE' ? 'ELASTIC' : ''))
  const [detail, setDetail] = useState(kind === 'LIGATURE' ? last?.detail ?? '' : '')
  const [force, setForce] = useState<Force | ''>(last?.force ?? '')
  const [side, setSide] = useState<Side | ''>(last?.side ?? (kind === 'ELASTIC' ? 'BOTH' : ''))
  // Свои зацепы врача; null — обычная схема выбранной тяги
  const [ownHooks, setOwnHooks] = useState<Hooks | null>(null)
  const hooks = ownHooks ?? usualHooks(variant, side)
  const [note, setNote] = useState('')
  const [placedOn, setPlacedOn] = useState(todayIn())

  const list = sizes.data ?? []
  const prev = kind === 'WIRE' ? lastWire(jaw) : undefined
  const suggested = kind === 'WIRE' ? nextSize(list, prev?.size) : undefined
  const wireSize = size || suggested?.size || ''
  const shown = shape ?? list.find((s) => s.size === wireSize)?.shape ?? 'ROUND'

  const save = useMutation<OrthoLog, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patients/{patientId}/ortho/items', {
      params: { path: { patientId } },
      body: {
        kind, placedOn, appointmentId,
        jaws: kind === 'ELASTIC' ? undefined : jawsOf(jaw),
        size: kind === 'WIRE' ? wireSize : kind === 'ELASTIC' ? size || undefined : undefined,
        material: material || undefined,
        variant: kind === 'WIRE' ? undefined : variant || undefined,
        detail: detail.trim() || undefined,
        force: force || undefined, side: side || undefined,
        note: note.trim() || undefined,
        hooks: kind === 'ELASTIC' ? hooksText(hooks) || undefined : undefined,
      },
    })),
    onSuccess: (fresh) => {
      client.setQueryData(['ortho', patientId], fresh)
      void client.invalidateQueries({ queryKey: ['ortho-wire-sizes'] })
      onDone()
    },
  })
  // «Как в прошлый раз»: всё как в последней записи этого вида (у дуги — та же дуга, не следующая)
  const repeat = () => {
    if (!last) return
    if (kind === 'WIRE') setSize(prev?.size ?? last.size ?? '')
    if (kind === 'ELASTIC') setSize(last.size ?? '')
    setMaterial(last.material ?? '')
    setVariant(last.variant ?? '')
    setDetail(last.detail ?? '')
    setForce(last.force ?? '')
    setSide(last.side ?? '')
    setOwnHooks(last.hooks ? parseHooks(last.hooks) : null)
  }
  const error = save.error ? Object.values(save.error.fieldErrors)[0] ?? save.error.message : null
  /** Группа кнопок-вариантов с подписью сверху («Размер», «Сила»…): без подписи «1/8″» и «Средние» непонятно, к чему. */
  const chips = <T extends string>(label: string, options: [T, string][], value: T | '', set: (v: T | '') => void, optional = true,
    caption = label) => (
    <div className="ortho-group">
      <span className="ortho-caption" aria-hidden="true">{caption}</span>
      <div className="ortho-chips" role="group" aria-label={label}>
        {options.map(([k, text]) => (
          <button key={k} type="button" className="source-chip" aria-pressed={value === k} onClick={() => set(optional && value === k ? '' : k)}>{text}</button>
        ))}
      </div>
    </div>
  )
  return (
    <form className="ortho-form" aria-label={`Поставить: ${KINDS[kind].title.toLowerCase()}`} onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
      <div className="segments tabs ortho-kinds" role="group" aria-label="Что ставим">
        {(Object.keys(KINDS) as OrthoKind[]).map((k) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => onKind(k)}>{KINDS[k].title}</button>
        ))}
      </div>
      {last && (
        <button type="button" className="btn small ghost ortho-repeat" onClick={repeat}>
          ↻ Как в прошлый раз: {itemText(kind === 'WIRE' ? prev ?? last : last)}
        </button>
      )}
      {kind !== 'ELASTIC' && (
        <div className="segments" role="group" aria-label="Челюсть">
          {(kind === 'SPRING' ? ['UPPER', 'LOWER'] as const : ['UPPER', 'LOWER', 'BOTH'] as const).map((j) => (
            <button key={j} type="button" aria-pressed={jaw === j} onClick={() => setJaw(j)}>{j === 'BOTH' ? 'Обе' : j === 'UPPER' ? 'Верхняя' : 'Нижняя'}</button>
          ))}
        </div>
      )}
      {kind === 'WIRE' && (
        <>
          {prev && <p className="hint small">Сейчас: {itemText(prev)} — с {dateText(prev.placedOn)}</p>}
          <div className="segments" role="group" aria-label="Сечение">
            <button type="button" aria-pressed={shown === 'ROUND'} onClick={() => setShape('ROUND')}>Круглая</button>
            <button type="button" aria-pressed={shown === 'RECT'} onClick={() => setShape('RECT')}>Прямоугольная</button>
          </div>
          <div className="ortho-group">
          <span className="ortho-caption" aria-hidden="true">Размер</span>
          <div className="ortho-chips ortho-sizes" role="group" aria-label="Размер дуги">
            {list.filter((s) => s.shape === shown).map((s: WireSize) => (
              <button key={s.size} type="button" className="source-chip" aria-pressed={wireSize === s.size} onClick={() => setSize(s.size)}
                data-next={s.size === suggested?.size || undefined} title={s.size}
                aria-label={s.size === suggested?.size ? `${s.label} — следующая` : undefined}>
                {s.label}{s.size === suggested?.size && <span className="ortho-next" aria-hidden="true"> · следующая</span>}
              </button>
            ))}
          </div>
          </div>
          {chips('Материал дуги', WIRE_MATERIALS, material, setMaterial, true, 'Материал')}
        </>
      )}
      {kind === 'LIGATURE' && (
        <>
          {chips('Лигатуры', LIGATURES, variant, setVariant, false, 'Какие')}
          {variant === 'ELASTIC' && (
            <label className="field"><span>Цвет</span>
              <input list="ortho-colors" maxLength={60} value={detail} onChange={(e) => setDetail(e.target.value)} placeholder="Например, синие" />
              <datalist id="ortho-colors">{LIGATURE_COLORS.map((c) => <option key={c} value={c} />)}</datalist>
            </label>
          )}
        </>
      )}
      {kind === 'SPRING' && (
        <>
          {chips('Пружина', SPRINGS, variant, setVariant, false, 'Какая')}
          {chips('Материал пружины', SPRING_MATERIALS, material, setMaterial, true, 'Материал')}
          <label className="field"><span>Между зубами</span>
            <input maxLength={60} value={detail} onChange={(e) => setDetail(e.target.value)} placeholder="Например, 13–15" />
          </label>
        </>
      )}
      {kind === 'ELASTIC' && (
        <>
          {chips('Резинки', ELASTICS, variant, (v) => { setVariant(v); setOwnHooks(null) }, false, 'Тяга')}
          {chips('Размер резинок', ELASTIC_SIZES.map((s) => [s, `${s}″`] as [string, string]), size, setSize, true, 'Размер')}
          {chips('Сила', FORCES, force, setForce)}
          {chips('Сторона', SIDES, side, (v) => { setSide(v); setOwnHooks(null) })}
          {variant && side && (
            <div className="ortho-group">
              <span className="ortho-caption">За какие зубы цеплять. Нажмите на зуб, чтобы поменять: пациент увидит эту схему</span>
              <ElasticMap hooks={hooks} onToggle={(tooth) => setOwnHooks(toggleHook(hooks, tooth))} />
            </div>
          )}
          <label className="field"><span>Как носить</span>
            <input list="ortho-wearing" maxLength={60} value={detail} onChange={(e) => setDetail(e.target.value)} placeholder="Например, круглосуточно" />
            <datalist id="ortho-wearing">{['круглосуточно', 'только ночью', 'вечером и ночью', 'снимать во время еды'].map((c) => <option key={c} value={c} />)}</datalist>
          </label>
        </>
      )}
      <div className="ortho-form-row">
        <label className="field"><span>Дата</span>
          <DateInput value={placedOn} max={todayIn()} onChange={(e) => setPlacedOn(e.target.value || todayIn())} />
        </label>
        <label className="field"><span>Заметка</span>
          <input maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button type="submit" className="btn primary" disabled={save.isPending || (kind === 'WIRE' && !wireSize) || (kind !== 'WIRE' && !variant)}>
          Сохранить
        </button>
        {kind !== 'WIRE' && !variant && <span className="hint small">{kind === 'ELASTIC' ? 'Выберите тягу' : 'Выберите, какая'}</span>}
        <button type="button" className="btn ghost" onClick={onDone}>Отмена</button>
      </div>
    </form>
  )
}

function OrthoHistory({ items, patientId, readOnly }: { items: OrthoItem[]; patientId: number; readOnly: boolean }) {
  const client = useQueryClient()
  const [all, setAll] = useState(false)
  const remove = useMutation<Schemas['OrthoItemsLog'], ApiError, number>({
    mutationFn: (id) => unwrap(api.DELETE('/api/patients/{patientId}/ortho/items/{id}', { params: { path: { patientId, id } } })),
    onSuccess: (fresh) => client.setQueryData(['ortho', patientId], fresh),
  })
  if (!items.length) return null
  const shown = all ? items : items.slice(0, 6)
  return (
    <div className="ortho-history">
      <h4>История</h4>
      <ul aria-label="История брекетов">
        {shown.map((i) => (
          <li key={i.id} data-kind={i.kind} className={i.removedAt ? 'removed' : undefined}>
            <span className="ortho-icon" aria-hidden="true">{KINDS[i.kind].icon}</span>
            <span className="ortho-date">{dateText(i.placedOn)}</span>
            <span>
              {i.jaw ? `${JAWS[i.jaw]}: ` : ''}{itemText(i)}
              {i.note && <span className="hint"> — {i.note}</span>}
              {i.doctorName && <span className="hint small"> · {i.doctorName}</span>}
            </span>
            {!readOnly && (
              <button type="button" className="btn small ghost" aria-label={`Удалить запись ${dateText(i.placedOn)}`} disabled={remove.isPending}
                onClick={() => void ask('Удалить запись? Если её поставили по ошибке — прежняя снова будет стоять.').then((ok) => ok && remove.mutate(i.id))}>✕</button>
            )}
          </li>
        ))}
      </ul>
      {items.length > 6 && (
        <button type="button" className="btn small ghost" onClick={() => setAll(!all)}>{all ? 'Свернуть' : `Вся история (${items.length})`}</button>
      )}
      {remove.error && <p className="error" role="alert">{remove.error.message}</p>}
    </div>
  )
}
