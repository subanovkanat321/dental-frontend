import { useState, type FormEvent, type KeyboardEvent } from 'react'

import { isOrtho } from '../../lab/ortho'
import { SomInput } from '../../layout/SomInput'
import { sendSite } from '../web'
import { useKept, useLab } from './labContext'
import type { Own } from './labData'
import { LabAboutPage } from './LabAboutPage'
import { LabIcon } from './LabIcon'
import { moneyText, pdfHref } from './labMoneyTexts'
import { orthoWorks } from './labOrtho'
import { pageText, workList } from './labPageTexts'
import { same, sectionsOf } from './labPrice'
import { chainText, type Stage } from './labStages'
import { stagesCount, stageText } from './labStageTexts'
import { priceHref } from './labRoute'
import { LabSaveBar } from './LabSaveBar'
import { LabEmpty, LabFold } from './LabUi'
import type { Per } from './labUnits'

/** Больше сервер не примет (LabPrices.MAX). */
const MAX = 100
/** Длиннее — разделы, кроме первого, свёрнуты: на телефоне работа занимает три строки, и прайс на 14 работ не пролистать. */
const SHORT = 8

/** id — с сервера: по нему этапы остаются при работе, даже если её переименовали. У новой строки он отрицательный, а этапы — из готового списка. */
type Row = { id: number; name: string; price: string; days: string; per: Per; section: string; stages?: Stage[] }

const text = (n?: number) => n == null ? '' : String(n)
const saved = (own: Own): Row[] => own.prices.map((p) => ({ id: p.id, name: p.name, price: text(p.priceSom), days: text(p.days), per: p.per, section: p.section ?? '' }))
const number = (s: string) => s === '' ? undefined : Number(s)
const inOrder = (rows: Row[]) => sectionsOf(rows).flatMap((s) => rows.filter((r) => r.section === s))
/** То, что уйдёт на сервер: пустые строки не считаются. */
const filled = (rows: Row[]) => inOrder(rows).filter((r) => r.name.trim() !== '' || r.price !== '' || r.days !== '')
const body = (rows: Row[]) => filled(rows).map((r) => ({ id: r.id > 0 ? r.id : undefined, name: r.name.trim(), priceSom: number(r.price), per: r.per, section: r.section || undefined, days: number(r.days), stages: r.stages }))

/**
 * «Прайс» (V563 бэкенда): весь список сразу, как в тетради, — работа, цена, срок; по разделам, если они есть. Enter ведёт на следующую
 * строку, в последней — добавляет новую. Порядок важен: первые работы — кнопками в новом заказе. Этапы, раздел и «за что цена» — на
 * странице работы (LabPricePage).
 */
export function LabPrices() {
  const { lang, tr, data, reload, toast } = useLab()
  const t = pageText(lang)
  const st = stageText(lang)
  const [draft, setDraft] = useKept<Row[]>('prices')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<{ id?: number; text: string } | null>(null)
  // Новая строка сразу ждёт название
  const [added, setAdded] = useState<number | null>(null)
  const rows = inOrder(draft ?? saved(data.own))
  const sections = sectionsOf(rows)
  const changed = draft !== undefined && JSON.stringify(body(draft)) !== JSON.stringify(body(saved(data.own)))
  const update = (next: Row[] | undefined) => {
    setDraft(next)
    setProblem(null)
  }
  const change = (id: number, part: Partial<Row>) => update(rows.map((r) => r.id === id ? { ...r, ...part } : r))
  const add = (section = '') => {
    if (rows.length >= MAX) return
    const id = Math.min(0, ...rows.map((r) => r.id)) - 1
    update([...rows, { id, name: '', price: '', days: '', per: 'UNIT', section }])
    setAdded(id)
  }
  const up = (i: number) => update(rows.map((r, n) => n === i - 1 ? rows[i]! : n === i ? rows[i - 1]! : r))
  const sectionUp = (i: number) => update(sections.map((s, n) => n === i - 1 ? sections[i]! : n === i ? sections[i - 1]! : s).flatMap((s) => rows.filter((r) => r.section === s)))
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
    if (i + 1 >= rows.length) return add(rows[i]!.section)
    e.currentTarget.querySelector<HTMLInputElement>(`[data-cell="${i + 1}-${column}"]`)?.focus()
  }
  const ready = (list: ReturnType<typeof workList>) => {
    const last = Math.min(0, ...rows.map((r) => r.id))
    update([...rows, ...list.map((w, i) => ({ id: last - 1 - i, name: w.name, price: '', days: '', per: w.per, section: w.section, stages: w.stages }))])
  }
  // Прайс уже есть, а работ ортодонта в нём нет — добавить их одной кнопкой; раздел — только если прайс по разделам
  const ortho = rows.some((r) => isOrtho(r.name)) ? [] : orthoWorks(lang).filter((w) => !rows.some((r) => same(r.name, w.name)))
    .map((w) => sections.some(Boolean) ? w : { ...w, section: '' })
  const line = (r: Row, first: boolean) => {
    const i = rows.indexOf(r)
    const name = r.name.trim() || t('row', { n: i + 1 })
    const bad = problem?.id === r.id ? true : undefined
    const stages = r.stages ?? data.own.prices.find((p) => p.id === r.id)?.stages ?? []
    return (
      <li key={r.id} className="lab-price-row">
        <input className="lab-price-name" data-cell={`${i}-0`} value={r.name} maxLength={80} placeholder={t('newWork')} aria-label={`${t('work')} ${i + 1}`} aria-invalid={bad} autoFocus={r.id === added} onChange={(e) => change(r.id, { name: e.target.value })} />
        <span className="lab-unit"><SomInput data-cell={`${i}-1`} value={r.price} placeholder={t('byDeal')} aria-label={`${t('price')}: ${name}`} onChange={(price) => change(r.id, { price })} />{r.price && <span aria-hidden="true">{t('som')}</span>}</span>
        <span className="lab-unit"><input data-cell={`${i}-2`} value={r.days} inputMode="numeric" placeholder="—" aria-label={`${t('days')}: ${name}`} onChange={(e) => change(r.id, { days: e.target.value.replace(/\D/g, '').slice(0, 2) })} />{r.days && <span aria-hidden="true">{t('dayShort')}</span>}</span>
        {/* Этапы и «за что цена» — на странице работы; новую строку сначала сохраняют */}
        {r.id > 0 ? (
          <a className={stages.length > 0 ? 'lab-price-stages' : 'lab-price-stages is-none'} href={priceHref(r.id)} aria-label={st('stagesOf', { name })} title={chainText(stages) || undefined}>
            <LabIcon name={stages.length > 0 ? 'layers' : 'plus'} size={17} />
            <span>{stages.length > 0 ? stagesCount(lang, stages.length) : st('addStages')}{r.per !== 'UNIT' && <small> · {st(r.per)}</small>}</span>
          </a>
        ) : <span className="lab-price-stages is-new" title={chainText(stages) || undefined}>{[stages.length > 0 && stagesCount(lang, stages.length), r.per !== 'UNIT' && st(r.per)].filter(Boolean).join(' · ')}</span>}
        <button type="button" className="lab-iconbtn" aria-label={t('up', { name })} title={t('up', { name })} disabled={first} onClick={() => up(i)}><LabIcon name="up" /></button>
        <button type="button" className="lab-iconbtn" aria-label={t('remove', { name })} title={t('remove', { name })} onClick={() => update(rows.filter((x) => x.id !== r.id))}><LabIcon name="trash" /></button>
        {bad && <p className="error" role="alert">{problem!.text}</p>}
      </li>
    )
  }
  return (
    <LabAboutPage at="prices" sub={t(rows.length === 0 ? 'pricesSub' : data.own.prices.some((p) => p.priceSom != null) ? 'priceHint' : 'taken')}
      actions={data.own.prices.length > 0 && <a className="btn" href={pdfHref(lang)} target="_blank" rel="noopener noreferrer"><LabIcon name="orders" size={18} />{moneyText(lang)('pdf')}</a>}>
      <form className="lab-prices" onSubmit={(e) => void save(e)} onKeyDown={enter} noValidate>
        {rows.length === 0 ? (
          <LabEmpty icon="prices" title={t('pricesEmpty')} hint={t('pricesEmptyHint')}>
            <button type="button" className="btn primary" onClick={() => ready(workList(lang))}>{t('takeList')}</button>
            <button type="button" className="btn" onClick={() => add()}>{t('byHand')}</button>
          </LabEmpty>
        ) : (
          <>
            {sections.map((section, n) => {
              const list = rows.filter((r) => r.section === section)
              const title = section || st('noSection')
              const inside = (
                <>
                  {n === 0 && <div className="lab-price-row is-head" aria-hidden="true"><span>{t('work')}</span><span>{t('price')}</span><span>{t('days')}</span></div>}
                  <ol className="lab-price-list">{list.map((r, i) => line(r, i === 0))}</ol>
                  <div className="lab-task-actions">
                    {rows.length < MAX && <button type="button" className="btn" aria-label={section ? st('addTo', { name: section }) : undefined} onClick={() => add(section)}><LabIcon name="plus" size={18} />{t('addRow')}</button>}
                    {n > 0 && section && <button type="button" className="btn" aria-label={st('sectionUp', { name: section })} onClick={() => sectionUp(n)}><LabIcon name="up" size={18} />{st('higher')}</button>}
                  </div>
                </>
              )
              if (sections.length === 1 && !section) return <section key={section} className="lab-card lab-price-group" aria-label={title}>{inside}</section>
              return (
                <LabFold key={section} id={`prices-${section}`} title={title} count={list.length} brief={list.map((r) => r.name.trim()).filter(Boolean).join(', ')} className="lab-price-group"
                  open={n === 0 || rows.length <= SHORT} must={list.some((r) => r.id < 0 || r.id === problem?.id)}>{inside}</LabFold>
              )
            })}
            {ortho.length > 0 && rows.length + ortho.length <= MAX && (
              <button type="button" className="lab-card lab-more-works" onClick={() => ready(ortho)}>
                <LabIcon name="plus" /><span><strong>{t('addOrtho')}</strong><small>{t('orthoHint')}</small></span>
              </button>
            )}
          </>
        )}
        {problem && problem.id === undefined && <p className="error" role="alert">{problem.text}</p>}
        {changed && <LabSaveBar busy={busy} onUndo={() => update(undefined)} />}
      </form>
    </LabAboutPage>
  )
}
