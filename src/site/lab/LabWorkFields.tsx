import { useEffect, useRef, useState } from 'react'

import { applianceOf } from '../../lab/ortho'
import { SomInput } from '../../layout/SomInput'
import { somText } from '../../lib/time'
import type { LinkLang } from '../linkPage'
import type { Own } from './labData'
import { useMoney } from './labContext'
import { LabIcon } from './LabIcon'
import { aboutPrice, type Counted, type Line } from './labLines'
import { ownText, workSum } from './labOwnTexts'
import { sectionsOf } from './labPrice'
import { LabShade } from './LabShade'
import { chainText } from './labStages'
import { stageText } from './labStageTexts'
import { LabTeeth } from './LabTeeth'
import { shownTeeth } from './labTeethCodes'
import { LabCard } from './LabUi'
import { unitsOf } from './labUnits'

/** Сколько работ прайса — кнопками сразу; остальные — по «Ещё N». */
const CHIPS = 6
/** Чего касаться пальцем, пока нет своего прайса. */
const WORKS = { ru: ['Коронка', 'Мост', 'Винир', 'Вкладка', 'Протез', 'Капа'], ky: ['Коронка', 'Көпүрө', 'Винир', 'Вкладка', 'Протез', 'Капа'] }

const BY = { price: 'byPrice', client: 'byClient', own: 'byOwn' } as const
const USE = { price: 'usePrice', client: 'useClient', own: 'useOwn' } as const

type Shared = { lang: LinkLang; line: Line; counted: Counted }

/**
 * Одна работа заказа: что сделать, зубы, цвет, сколько и почём. Количество и цена подставляются сами — по зубам и прайсу; вписали
 * своё — его не трогаем. fresh — только что добавили: показать её, даже если выше длинная схема зубов.
 */
export function LabWorkFields({ lang, line: l, counted: c, own, clientId, title, fresh, error, onChange, onRemove }: Shared & {
  own: Own; clientId: number | null; title: string; fresh: boolean
  error: (field: 'work' | 'teeth' | 'shade' | 'units' | 'unitSom') => string | undefined
  onChange: (part: Partial<Line>) => void; onRemove?: () => void
}) {
  const tr = ownText(lang)
  const st = stageText(lang)
  const card = useRef<HTMLDivElement>(null)
  const money = useMoney()
  useEffect(() => { if (fresh) card.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' }) }, [fresh])
  const errorLine = (field: Parameters<typeof error>[0]) => error(field) && <span className="error" role="alert">{error(field)}</span>
  const bad = (field: Parameters<typeof error>[0]) => error(field) ? true : undefined
  const appliance = applianceOf(l.work)
  const other = c.prices.filter((p) => Math.round(p.each) !== c.each)
  return (
    <div ref={card} className="lab-workcard">
      <LabCard title={title}>
        <label className="field"><span>{tr('work')}</span>
          <input value={l.work} maxLength={80} placeholder={tr('workPlace')} aria-invalid={bad('work')} autoComplete="off" onChange={(e) => onChange({ work: e.target.value })} />
          {errorLine('work')}
        </label>
        <WorkPick lang={lang} own={own} line={l} onPick={(work) => onChange({ work })} />
        {l.line == null && c.row && c.row.stages.length > 0 && <p className="lab-chainline"><LabIcon name="layers" size={17} /><span>{st('chain', { list: chainText(c.row.stages) })}</span></p>}
        <label className="field"><span className="lab-label">{tr('teeth')}{shownTeeth(l.teeth).length > 0 && <b>{tr('units', { n: unitsOf({ teeth: l.teeth }) })}</b>}</span>
          <input value={l.teeth} maxLength={160} placeholder={tr('teethHint')} aria-invalid={bad('teeth')} onChange={(e) => onChange({ teeth: e.target.value })} />
          {errorLine('teeth')}
        </label>
        <LabTeeth lang={lang} value={l.teeth} onChange={(teeth) => onChange({ teeth })} />
        {/* У аппарата цвет — пластмассы, у проволоки и прозрачной капы его нет вовсе */}
        {(!appliance || appliance.plastic || l.shade) && <LabShade lang={lang} label={appliance ? tr('plastics') : tr('shadeScale')} plastic={appliance != null} value={l.shade} onChange={(shade) => onChange({ shade })}>
          <label className="field"><span>{appliance ? tr('plastic') : tr('shade')}</span>
            <input value={l.shade} maxLength={20} placeholder={appliance ? undefined : 'A2'} autoCapitalize={appliance ? 'none' : 'characters'} autoComplete="off" aria-invalid={bad('shade')} onChange={(e) => onChange({ shade: e.target.value })} />
            {errorLine('shade')}
          </label>
        </LabShade>}
        <div className="lab-sum">
          <div className="lab-task-pair">
            <label className="field"><span>{tr('qty')}</span>
              <input type="number" inputMode="numeric" min={1} max={99} value={l.units ?? String(c.units)} aria-invalid={bad('units')} onChange={(e) => onChange({ units: e.target.value })} onBlur={() => { if (!Number(l.units)) onChange({ units: null }) }} />
            </label>
            {money && <label className="field"><span>{c.row ? tr('eachPer', { per: st(c.per) }) : tr('each')}</span>
              <SomInput value={l.som ?? (c.each == null ? '' : String(c.each))} placeholder={tr('optional')} aria-invalid={bad('unitSom')} onChange={(som) => onChange({ som })} />
            </label>}
          </div>
          {errorLine('units')}
          {errorLine('unitSom')}
          {money && (c.som != null || (l.som == null && c.chosen)) && (
            <p className="lab-sumline"><span className="hint small">{l.som == null && c.chosen && tr(BY[c.chosen.from])}</span>{c.som != null && c.units > 1 && <strong className="num">= {somText(c.som)}</strong>}</p>
          )}
          {/* Другая известная цена — одним нажатием: прайс, когда подставили прошлую, и наоборот */}
          {money && other.length > 0 && (
            <div className="lab-flags">
              {other.map((p) => (
                <button key={p.from} type="button" className="btn small lab-chip" onClick={() => onChange({ som: null, second: p === c.prices[0] ? undefined : aboutPrice(clientId, l.work) })}>{tr(USE[p.from], { som: somText(Math.round(p.each)) })}</button>
              ))}
            </div>
          )}
        </div>
        {onRemove && <button type="button" className="btn lab-quiet" onClick={onRemove}>{tr('dropWork')}</button>}
      </LabCard>
    </div>
  )
}

/** Прайс — кнопками: по разделам, если они есть; начали печатать — подходящие отовсюду, и из прошлых заказов тоже. */
function WorkPick({ lang, own, line: l, onPick }: { lang: LinkLang; own: Own; line: Line; onPick: (work: string) => void }) {
  const tr = ownText(lang)
  const [all, setAll] = useState(false)
  const sections = sectionsOf(own.prices)
  const [picked, setPicked] = useState(sections[0] ?? '')
  const typing = l.work.trim().toLowerCase()
  const listed = own.prices.length > 0 ? own.prices.map((p) => p.name) : WORKS[lang]
  // Работа выбрана или правят записанное — подсказывать нечего
  if (l.line != null || listed.some((w) => w.toLowerCase() === typing)) return null
  const bySection = typing === '' && sections.length > 1
  const known = typing === '' ? listed : [...new Set([...listed, ...own.orders.flatMap((o) => o.works.map((w) => w.work))])]
  const fitting = bySection ? own.prices.filter((p) => (p.section ?? '') === picked).map((p) => p.name) : known.filter((w) => w.toLowerCase().includes(typing))
  const shown = all ? fitting : fitting.slice(0, CHIPS)
  if (shown.length === 0) return null
  return (
    <>
      {bySection && (
        <div className="lab-sections" role="group" aria-label={tr('sections')}>
          {sections.map((s) => <button key={s} type="button" aria-pressed={s === picked} onClick={() => { setPicked(s); setAll(false) }}>{s || stageText(lang)('noSection')}</button>)}
        </div>
      )}
      <div className="lab-flags">
        {shown.map((w) => <button key={w} type="button" className="btn small lab-chip" onClick={() => onPick(w)}>{w}</button>)}
        {fitting.length > shown.length && <button type="button" className="btn small lab-chip is-more" onClick={() => setAll(true)}>{tr('moreWorks', { n: fitting.length - shown.length })}</button>}
      </div>
    </>
  )
}

/** Записанная работа одной строкой: нажали — открылась для правки. */
export function LabWorkLine({ lang, line: l, counted: c, n, onOpen }: Shared & { n: number; onOpen: () => void }) {
  const tr = ownText(lang)
  const name = l.work.trim() || tr('noName')
  const about = [l.teeth.trim(), l.shade.trim()].filter(Boolean).join(' · ')
  return (
    <button type="button" className="lab-card lab-workline" aria-label={tr('editWork', { work: name })} onClick={onOpen}>
      <span className="lab-step-dot" aria-hidden="true">{n}</span>
      <strong>{name}</strong>
      <span className="lab-workline-foot"><span className="hint">{about}</span>{c.som != null && <span className="num">{workSum({ work: name, units: c.units, unitSom: c.each! })}</span>}</span>
      <LabIcon name="edit" size={18} />
    </button>
  )
}
