import { useState, type FormEvent, type KeyboardEvent } from 'react'

import { sendSite } from '../web'
import { useKept, useLab } from './labContext'
import type { Own } from './labData'
import { LabIcon } from './LabIcon'
import { pageText, WORK_LIST } from './labPageTexts'
import { LabSaveBar } from './LabSaveBar'
import { LabEmpty, LabPage } from './LabUi'

/** Больше сервер не примет (LabPrices.MAX). */
const MAX = 100

type Row = { id: number; name: string; price: string; days: string }

const text = (n?: number) => n == null ? '' : String(n)
const saved = (own: Own): Row[] => own.prices.map((p, i) => ({ id: i, name: p.name, price: text(p.priceSom), days: text(p.days) }))
const number = (s: string) => s === '' ? undefined : Number(s)
/** То, что уйдёт на сервер: пустые строки не считаются. */
const filled = (rows: Row[]) => rows.filter((r) => r.name.trim() !== '' || r.price !== '' || r.days !== '')
const body = (rows: Row[]) => filled(rows).map((r) => ({ name: r.name.trim(), priceSom: number(r.price), days: number(r.days) }))

/**
 * «Прайс» (V563 бэкенда): весь список сразу, как в тетради, — работа, цена единицы, срок. Enter ведёт на следующую строку, в последней —
 * добавляет новую. Порядок важен: первые работы — кнопками в новом заказе.
 */
export function LabPrices() {
  const { lang, tr, data, reload, toast } = useLab()
  const t = pageText(lang)
  const [draft, setDraft] = useKept<Row[]>('prices')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<{ id?: number; text: string } | null>(null)
  // Новая строка сразу ждёт название
  const [added, setAdded] = useState<number | null>(null)
  const rows = draft ?? saved(data.own)
  const changed = draft !== undefined && JSON.stringify(body(draft)) !== JSON.stringify(body(saved(data.own)))
  const update = (next: Row[] | undefined) => {
    setDraft(next)
    setProblem(null)
  }
  const change = (id: number, part: Partial<Row>) => update(rows.map((r) => r.id === id ? { ...r, ...part } : r))
  const add = () => {
    if (rows.length >= MAX) return
    const id = Math.max(-1, ...rows.map((r) => r.id)) + 1
    update([...rows, { id, name: '', price: '', days: '' }])
    setAdded(id)
  }
  const up = (i: number) => update(rows.map((r, n) => n === i - 1 ? rows[i]! : n === i ? rows[i - 1]! : r))
  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    const { status, problem: bad } = await sendSite('PUT', '/web/l/prices', { prices: body(rows) })
    if (status === 200) {
      await reload()
      update(undefined)
      toast({ text: t('pricesSaved') })
    } else {
      const error = bad?.errors?.[0]
      const at = /^prices\[(\d+)\]/.exec(error?.field ?? '')
      setProblem({ id: at ? filled(rows)[Number(at[1])]?.id : undefined, text: status === 0 ? tr('noData') : error?.message ?? bad?.detail ?? tr('failed') })
    }
    setBusy(false)
  }
  const enter = (e: KeyboardEvent<HTMLFormElement>) => {
    const cell = (e.target as HTMLElement).dataset.cell
    if (e.key !== 'Enter' || !cell) return
    e.preventDefault()
    const [i = 0, column] = cell.split('-').map(Number)
    if (i + 1 >= rows.length) return add()
    e.currentTarget.querySelector<HTMLInputElement>(`[data-cell="${i + 1}-${column}"]`)?.focus()
  }
  const start = (names: readonly string[]) => update(names.map((name, id) => ({ id, name, price: '', days: '' })))
  const digits = (s: string, max: number) => s.replace(/\D/g, '').slice(0, max)
  return (
    <LabPage title={tr('prices')} sub={t('pricesSub')}>
      <form className="lab-prices" onSubmit={(e) => void save(e)} onKeyDown={enter} noValidate>
        {rows.length === 0 ? (
          <LabEmpty icon="prices" title={t('pricesEmpty')} hint={t('pricesEmptyHint')}>
            <button type="button" className="btn primary" onClick={() => start(WORK_LIST[lang])}>{t('takeList')}</button>
            <button type="button" className="btn" onClick={add}>{t('byHand')}</button>
          </LabEmpty>
        ) : (
          <div className="lab-card">
            <p className="hint">{t(data.own.prices.length === 0 ? 'taken' : 'priceHint')}</p>
            <div className="lab-price-row is-head" aria-hidden="true"><span>{t('work')}</span><span>{t('price')}</span><span>{t('days')}</span></div>
            <ol className="lab-price-list">
              {rows.map((r, i) => {
                const name = r.name.trim() || t('row', { n: i + 1 })
                const bad = problem?.id === r.id ? true : undefined
                return (
                  <li key={r.id} className="lab-price-row">
                    <input className="lab-price-name" data-cell={`${i}-0`} value={r.name} maxLength={80} placeholder={t('newWork')} aria-label={`${t('work')} ${i + 1}`} aria-invalid={bad} autoFocus={r.id === added} onChange={(e) => change(r.id, { name: e.target.value })} />
                    <span className="lab-unit"><input data-cell={`${i}-1`} value={r.price} inputMode="numeric" placeholder={t('byDeal')} aria-label={`${t('price')}: ${name}`} onChange={(e) => change(r.id, { price: digits(e.target.value, 8) })} />{r.price && <span aria-hidden="true">{t('som')}</span>}</span>
                    <span className="lab-unit"><input data-cell={`${i}-2`} value={r.days} inputMode="numeric" placeholder="—" aria-label={`${t('days')}: ${name}`} onChange={(e) => change(r.id, { days: digits(e.target.value, 2) })} />{r.days && <span aria-hidden="true">{t('dayShort')}</span>}</span>
                    <button type="button" className="lab-iconbtn" aria-label={t('up', { name })} title={t('up', { name })} disabled={i === 0} onClick={() => up(i)}><LabIcon name="up" /></button>
                    <button type="button" className="lab-iconbtn" aria-label={t('remove', { name })} title={t('remove', { name })} onClick={() => update(rows.filter((x) => x.id !== r.id))}><LabIcon name="trash" /></button>
                    {bad && <p className="error" role="alert">{problem!.text}</p>}
                  </li>
                )
              })}
            </ol>
            {rows.length < MAX && <button type="button" className="btn lab-start-btn" onClick={add}><LabIcon name="plus" size={18} />{t('addRow')}</button>}
          </div>
        )}
        {problem && problem.id === undefined && <p className="error" role="alert">{problem.text}</p>}
        {changed && <LabSaveBar busy={busy} onUndo={() => update(undefined)} />}
      </form>
    </LabPage>
  )
}
