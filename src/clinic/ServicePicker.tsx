import { useState } from 'react'

import type { Schemas } from '../api/client'
import { Select } from '../layout/Select'
import { serviceEmoji } from '../lib/serviceEmoji'
import { countVariants, priceRows, type PriceRow } from '../lib/serviceVariants'
import { somText } from '../lib/time'
import { plural } from '../lib/plural'
import { groupLabel, groupServices } from './services'
import { usePopularServices } from './serviceOptions'

type Service = Schemas['ServiceTypeView']

/** Сколько услуг в «Частых». */
const FREQUENT = 5
/** Меньше услуг — без «Частых» и разделов: список и так виден целиком. */
const PLAIN_UP_TO = 5
/** С этого числа услуг сверху списка — поиск. */
const SEARCH_FROM = 6

type Common = {
  /** Из чего выбирать: уже отобранные (услуги врача, только из прайса). */
  services: Service[]
  /** Цена в строке — только тем, кому видны деньги. */
  prices?: boolean
  'aria-label'?: string
  /** Подсказка в пустом поле. */
  placeholder?: string
  /** Приписка к строке: «не в прайсе» у снятой услуги. */
  note?: (s: Service) => string | null
}

type Single = Common & {
  multiple?: false
  value: number | ''
  /** '' — без услуги. */
  onChange: (id: number | '', service?: Service) => void
  /** Можно снять выбор: пункт «Без услуги». */
  clearable?: boolean
  /** Выбор сразу добавляет строку (value всегда пусто): у услуги с вариантами — сначала кнопки и «Добавить» */
  instant?: boolean
}

type Multiple = Common & {
  multiple: true
  values: number[]
  onChange: (ids: number[]) => void
}

/** «Лечение кариеса · 45 мин · 6 000 сом»: название — главным, остальное серым (Select делит по « · »). */
function rowText(s: Service, prices: boolean, note?: string | null): string {
  return [`${serviceEmoji(s.name)} ${s.name}`, s.durationMinutes ? `${s.durationMinutes} мин` : null,
    prices && s.priceSom ? somText(s.priceSom) : null, note ?? null].filter(Boolean).join(' · ')
}

/** «Лечение каналов · 4 варианта · от 2 000 сом»: услуга с вариантами — одной строкой, вариант — следующим нажатием. */
function familyText(row: PriceRow<Service>, prices: boolean): string {
  const from = row.first.priceSom
  return [`${serviceEmoji(row.base!)} ${row.base}`, `${row.variants.length} ${plural(row.variants.length, 'вариант', 'варианта', 'вариантов')}`,
    prices && from ? `от ${somText(from)}` : null].filter(Boolean).join(' · ')
}

/** Значение пункта «услуга с вариантами» — не id: сразу берём первый вариант (самый простой), поменять — кнопками. */
const FAMILY = 'family:'

/**
 * Вариант выбранной услуги. По количеству («1 канал», «2 канала») — одной строкой «− 1 канал +», места почти не занимает (владелец
 * 2026-12-23); по сложности — кнопками: что такое «плюс» у «простой», не догадаться. Кнопки: «1 канал · 2 000 сом», «2 канала · 4 000 сом»; {@code taken} — уже выбраны рядом.
 */
function VariantChips({ row, prices, value, taken = [], onPick }: {
  row: PriceRow<Service>; prices: boolean; value: number; taken?: number[]; onPick: (s: Service) => void
}) {
  const counted = countVariants(row.variants)
  if (counted) {
    const at = counted.findIndex((s) => s.id === value)
    const free = (s: Service) => !taken.includes(s.id)
    const less = counted.slice(0, Math.max(at, 0)).reverse().find(free)
    const more = counted.slice(at + 1).find(free)
    const now = counted[at]
    return (
      <div className="qty-stepper service-variant-step" role="group" aria-label={`Вариант: ${row.base}`}>
        <button type="button" className="btn small" aria-label="Меньше" disabled={!less} onClick={() => less && onPick(less)}>−</button>
        <output aria-live="polite">{now?.variant}{prices && now?.priceSom ? <span className="hint"> · {somText(now.priceSom)}</span> : null}</output>
        <button type="button" className="btn small" aria-label="Больше" disabled={!more} onClick={() => more && onPick(more)}>+</button>
      </div>
    )
  }
  return (
    <div className="service-variants-pick" role="group" aria-label={`Вариант: ${row.base}`}>
      {row.variants.map((s) => (
        <button key={s.id} type="button" className="chip" aria-pressed={s.id === value} disabled={s.id !== value && taken.includes(s.id)} onClick={() => onPick(s)}>
          {s.variant}{prices && s.priceSom ? <span className="hint"> · {somText(s.priceSom)}</span> : null}
        </button>
      ))}
    </div>
  )
}

/** «🦷 Лечение кариеса · 45 мин» — в поле и в чипе, без цены. */
function ValueLabel({ s }: { s: Service }) {
  return <><span aria-hidden="true">{serviceEmoji(s.name)} </span>{s.name}{s.durationMinutes ? <span className="hint"> · {s.durationMinutes} мин</span> : null}</>
}

/**
 * Выбор услуги одним полем вместо ряда кнопок (2026-11-20, владелец: «экономить место»): в поле — выбранная услуга
 * «🦷 Лечение кариеса · 45 мин», нажали — список (телефон — лист снизу, компьютер — под полем; это общий Select):
 * поиск сверху, «Частые» (топ клиники за 90 дней, нет данных — первые по порядку), потом все услуги по разделам
 * прайса; в строке — длительность и цена (только тем, кто видит деньги). Клавиатура: ↑ ↓ Enter Esc.
 *
 * multiple — несколько услуг на запись (следующий шаг): выбранные — чипами с ✕, поле — «＋ Добавить услугу».
 */
export function ServicePicker(props: Single | Multiple) {
  const { services, prices = false, note } = props
  const plain = services.length <= PLAIN_UP_TO
  const byId = (id: number) => services.find((s) => s.id === id)
  const popularIds = usePopularServices(!plain)
  const chosenIds = props.multiple ? props.values : props.value === '' ? [] : [props.value]
  // В мульти-режиме уже выбранные в списке не повторяем
  const offered = props.multiple ? services.filter((s) => !chosenIds.includes(s.id)) : services
  const frequent = plain ? [] : (popularIds.length
    ? popularIds.map((id) => offered.find((s) => s.id === id)).filter((s): s is Service => s != null)
    : offered).slice(0, FREQUENT)
  // Варианты одной услуги — одной строкой; выбрали её — сразу первый вариант, под полем кнопки остальных (владелец 2026-12-23)
  const [draft, setDraft] = useState<Service | null>(null)
  const rows = priceRows(services).filter((r) => r.variants.length > 1)
  const rowOf = (s: Service | undefined) => (s?.variantOf ? rows.find((r) => r.base === s.variantOf) : undefined)
  const option = (s: Service, key = '') => {
    const row = rowOf(s)
    return row ? <option key={key + row.key} value={FAMILY + row.base}>{familyText(row, prices)}</option>
      : <option key={key + s.id} value={s.id}>{rowText(s, prices, note?.(s))}</option>
  }
  /** Список без повторов: из вариантов услуги — только первый. */
  const single = (list: Service[]) => list.filter((s, i) => !rowOf(s) || list.findIndex((x) => x.variantOf === s.variantOf) === i)
  /** Услуга по пункту списка: у услуги с вариантами — первый ещё не выбранный. */
  const picked = (value: string): Service | undefined => (value.startsWith(FAMILY)
    ? rows.find((r) => FAMILY + r.base === value)?.variants.find((v) => offered.some((o) => o.id === v.id))
    : byId(Number(value)))
  const options = plain ? single(offered).map((s) => option(s)) : [
    frequent.length > 0 && <optgroup key="frequent" label="Частые">{single(frequent).map((s) => option(s, 'f'))}</optgroup>,
    // Разделы прайса; раздел один (прайс без разделов) — подпись «Все услуги»
    ...groupServices(offered).map(({ group, items }, _i, all) => (
      <optgroup key={group} label={all.length > 1 ? groupLabel(group) : 'Все услуги'}>{single(items).map((s) => option(s))}</optgroup>
    )),
  ]

  if (props.multiple) {
    const chosen = chosenIds.map(byId).filter((s): s is Service => s != null)
    return (
      <div className="service-picker multiple">
        {chosen.length > 0 && (
          <ul className="service-picked" aria-label="Выбранные услуги">
            {chosen.map((s) => (
              <li key={s.id} className="chip">
                <ValueLabel s={s} />
                <button type="button" className="chip-x" aria-label={`Убрать: ${s.name}`}
                  onClick={() => props.onChange(chosenIds.filter((id) => id !== s.id))}>✕</button>
              </li>
            ))}
          </ul>
        )}
        {chosen.map((s) => {
          const row = rowOf(s)
          return row && <VariantChips key={s.id} row={row} prices={prices} value={s.id} taken={chosenIds}
            onPick={(next) => props.onChange(chosenIds.map((id) => (id === s.id ? next.id : id)))} />
        })}
        {offered.length > 0 && (
          <Select aria-label={props['aria-label'] ?? 'Добавить услугу'} value="" searchFrom={SEARCH_FROM}
            onChange={(e) => {
              const s = e.target.value ? picked(e.target.value) : undefined
              if (s) props.onChange([...chosenIds, s.id])
            }}>
            <option value="">{chosen.length ? '＋ Ещё услуга…' : (props.placeholder ?? 'Выберите услугу…')}</option>
            {options}
          </Select>
        )}
      </div>
    )
  }

  const current = props.value === '' ? undefined : byId(props.value)
  const currentRow = rowOf(current)
  // «Сразу добавляет»: вариант сначала можно поменять, потом «Добавить»
  const draftRow = props.instant && draft ? rowOf(draft) : undefined
  const field = (
    <Select aria-label={props['aria-label']} value={draftRow ? FAMILY + draftRow.base : currentRow ? FAMILY + currentRow.base : props.value} searchFrom={SEARCH_FROM} className="service-picker"
      valueLabel={draftRow ? <ValueLabel s={draft!} /> : current ? <ValueLabel s={current} /> : undefined}
      onChange={(e) => {
        const s = e.target.value ? picked(e.target.value) : undefined
        const wait = props.instant && rowOf(s) != null
        setDraft(wait ? s! : null)
        if (!wait) props.onChange(s ? s.id : '', s)
      }}>
      {/* Пусто — подсказка (не пункт списка); выбрано и можно снять — «Без услуги» */}
      <option value="">{props.value === '' || !props.clearable ? (props.placeholder ?? 'Выберите услугу…') : 'Без услуги'}</option>
      {options}
    </Select>
  )
  if (draftRow) {
    return (
      <div className="service-picker multiple">
        {field}
        <VariantChips row={draftRow} prices={prices} value={draft!.id} onPick={setDraft} />
        <div><button type="button" className="btn small" onClick={() => { setDraft(null); props.onChange(draft!.id, draft!) }}>Добавить: {draft!.variant}</button></div>
      </div>
    )
  }
  if (!currentRow) return field
  return (
    <div className="service-picker multiple">
      {field}
      <VariantChips row={currentRow} prices={prices} value={current!.id} onPick={(s) => props.onChange(s.id, s)} />
    </div>
  )
}
