import { useState } from 'react'

import { Select } from '../../layout/Select'
import { addDays } from '../../lib/time'
import { useLab } from './labContext'
import { dayTitle, shortDay, stageName, weekday } from './labAppTexts'
import { filterOf, making, narrowed, shows, STAGES, WHEN, whenOf, type Filter, type Stage, type When, type Work } from './labData'
import { LabGroup, LabSearch } from './LabList'
import { LabIcon } from './LabIcon'
import { ownText, type OwnStatus } from './labOwnTexts'
import { ordersHref } from './labRoute'
import { LabScanButton } from './LabScanButton'
import { LabEmpty, LabPage, LabSwitch } from './LabUi'
import { DayCard, WorkCard, WorkRow } from './LabWorks'

type View = 'list' | 'board' | 'week'
const VIEW_KEY = 'tish-lab-view'

/** Каким видом смотрели в прошлый раз — на этом устройстве. */
function savedView(): View {
  try {
    const v = localStorage.getItem(VIEW_KEY)
    return v === 'board' || v === 'week' ? v : 'list'
  } catch {
    return 'list'
  }
}

/** Отданных на доске — последние: столбец не должен расти бесконечно. */
const CLOSED_SHOWN = 10

/** «Заказы»: свои и наряды клиник Tish вместе — списком по срокам, доской по состояниям и на неделю вперёд. */
export function LabOrders({ query }: { query: URLSearchParams }) {
  const { lang, tr, works, data, today, go } = useLab()
  const f = filterOf(query)
  const asked = query.get('view')
  const [saved, setSaved] = useState(savedView)
  // Пришли по числу со сводки («просрочено», «завтра») — это список, каким бы видом ни смотрели раньше
  const view: View = asked === 'board' || asked === 'week' || asked === 'list' ? asked : f.show || f.day ? 'list' : saved
  const [open, setOpen] = useState(Boolean(f.clinic || f.tech))
  const set = (part: Partial<Filter> & { view?: View }) => go(ordersHref({ ...f, view: asked ?? undefined, ...part }), true)
  const pick = (next: View) => {
    setSaved(next)
    try { localStorage.setItem(VIEW_KEY, next) } catch { /* приватный режим */ }
    set({ view: next, ...(next === 'list' ? {} : { show: undefined, day: undefined }) })
  }
  const found = narrowed(works, view === 'list' ? f : { ...f, day: undefined })
  const clinics = [...new Map(works.map((w) => [w.clinicKey, w.clinic]))].sort((a, b) => a[1].localeCompare(b[1], 'ru'))
  if (works.length === 0) {
    return (
      <LabPage title={tr('orders')}>
        <LabEmpty icon="orders" title={tr('empty')} hint={tr('emptyHint')}><a className="btn primary" href="#/orders/new"><LabIcon name="plus" size={18} />{tr('add')}</a></LabEmpty>
      </LabPage>
    )
  }
  const dirty = Boolean(f.clinic || f.tech || f.q || f.day || f.show)
  return (
    <LabPage title={tr('orders')} actions={<a className="btn lab-only-pc" href="#/wall"><LabIcon name="tv" size={18} />{tr('wall')}</a>} fill={view === 'board' && found.length > 0}>
      <div className="lab-tools">
        <div className="lab-searchrow"><LabSearch lang={lang} value={f.q ?? ''} onChange={(q) => set({ q })} /><LabScanButton /></div>
        <LabSwitch label={tr('view')} value={view} onChange={pick} options={[{ value: 'list', label: tr('list'), icon: 'list' }, { value: 'board', label: tr('board'), icon: 'board' }, { value: 'week', label: tr('calendar'), icon: 'week' }]} />
        {(clinics.length > 1 || data.techs.length > 0) && <button type="button" className={f.clinic || f.tech ? 'btn lab-filter is-on' : 'btn lab-filter'} aria-expanded={open} aria-label={tr('filterBy')} onClick={() => setOpen(!open)}><LabIcon name="filter" size={18} /><span>{tr('filterBy')}</span></button>}
      </div>
      {open && (
        <div className="lab-filters">
          {clinics.length > 1 && (
            <div className="field"><span>{tr('clinic')}</span>
              <Select aria-label={tr('clinic')} locale={lang} value={f.clinic ?? ''} onChange={(e) => set({ clinic: e.target.value })}><option value="">{tr('allClinics')}</option>{clinics.map(([key, name]) => <option key={key} value={key}>{name}</option>)}</Select>
            </div>
          )}
          {data.techs.length > 0 && (
            <div className="field"><span>{tr('tech')}</span>
              <Select aria-label={tr('tech')} locale={lang} value={f.tech ?? ''} onChange={(e) => set({ tech: e.target.value })}><option value="">{tr('anyTech')}</option>{data.techs.map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}</Select>
            </div>
          )}
        </div>
      )}
      {view === 'list' && <Chips works={found} show={f.show} onPick={(show) => set({ show, day: undefined })} />}
      {f.day && view === 'list' && <p className="lab-dayline"><strong>{dayTitle(lang, f.day)}</strong></p>}
      {found.length === 0 ? (
        <LabEmpty icon="search" title={tr('emptyFilter')}>{dirty && <button type="button" className="btn" onClick={() => go(ordersHref({ view: asked ?? undefined }), true)}>{tr('reset')}</button>}</LabEmpty>
      ) : view === 'board' ? <Board works={found} />
        : view === 'week' ? <Week works={found} today={today} />
          : <List works={found} show={f.show} searching={Boolean(f.q?.trim())} />}
    </LabPage>
  )
}

/** Кнопки состояний с числами: пустые не показываем, кроме выбранной. */
function Chips({ works, show, onPick }: { works: Work[]; show?: string; onPick: (show?: string) => void }) {
  const { lang, tr, today } = useLab()
  const all = [['open', tr('open')], ['late', tr('late')], ...(show === 'making' ? [['making', tr('tileWorking')]] : []), ...STAGES.map((s) => [s, stageName(lang, s, true)])] as [string, string][]
  const now = show ?? 'open'
  return (
    <div className="lab-chips" role="group" aria-label={tr('filter')}>
      {all.map(([key, label]) => {
        const n = works.filter((w) => shows(w, key, today)).length
        if (n === 0 && key !== now && key !== 'open') return null
        return <button key={key} type="button" className={`lab-chipbtn is-${key}`} aria-pressed={key === now} onClick={() => onPick(key === 'open' ? undefined : key)}>{label}<b className="num">{n}</b></button>
      })}
    </div>
  )
}

/** Список: что делаем — по срокам, ниже — готовое, что пора отдать, и отданное. */
function List({ works, show, searching }: { works: Work[]; show?: string; searching: boolean }) {
  const { lang, tr, today, go } = useLab()
  // Ищут заказ — показываем и отданные: старую работу находят по номеру
  const list = works.filter((w) => searching && !show ? true : shows(w, show, today))
  const own = ownText(lang)
  const row = (w: Work) => <WorkRow key={w.key} work={w} />
  const closed = works.filter((w) => w.stage === 'SHIPPED')
  const group = (label: string, items: Work[], fold = false, tone = '') => <LabGroup key={label} lang={lang} label={label} list={items} row={row} fold={fold} tone={tone} />
  if (list.length === 0) return <LabEmpty icon="search" title={tr('emptyFilter')}><button type="button" className="btn" onClick={() => go('#/orders', true)}>{tr('reset')}</button></LabEmpty>
  return (
    <>
      {WHEN.map((when: When) => group(tr(when), list.filter((w) => making(w) && whenOf(w.dueOn, today) === when), false, `is-${when}`))}
      {group(own('ready'), list.filter((w) => w.stage === 'DONE'), false, 'is-ready')}
      {group(own('closed'), newest(list.filter((w) => w.stage === 'SHIPPED')), !show && !searching)}
      {!show && !searching && closed.length > 0 && <button type="button" className="btn lab-showclosed" onClick={() => go(ordersHref({ show: 'SHIPPED' }), true)}>{tr('closedAll')} · {closed.length}</button>}
    </>
  )
}

const newest = (works: Work[]) => [...works].sort((a, b) => (b.dueOn ?? '').localeCompare(a.dueOn ?? '') || b.number - a.number)

/** Доска: столбец — состояние. На компьютере карточку перетаскивают, на телефоне столбцы листают вбок, а двигает кнопка карточки. */
function Board({ works }: { works: Work[] }) {
  const { lang, tr, move, data } = useLab()
  const [drag, setDrag] = useState<Work | null>(null)
  const [over, setOver] = useState<Stage | null>(null)
  const stages = STAGES.filter((s) => s !== 'NEW' || data.cabinet.clinics.length > 0)
  const drop = (stage: Stage) => {
    if (drag && stage !== 'NEW' && drag.stage !== stage) void move(drag, stage as OwnStatus)
    setDrag(null)
    setOver(null)
  }
  return (
    <>
      <p className="hint small lab-only-pc">{tr('boardHint')}</p>
      <div className="lab-kanban">
        {stages.map((stage) => {
          const all = works.filter((w) => w.stage === stage)
          const shown = stage === 'SHIPPED' ? newest(all).slice(0, CLOSED_SHOWN) : all
          const label = stageName(lang, stage, true)
          // В «Новый» вернуть нельзя: клиника уже видит, что наряд приняли
          const can = drag != null && stage !== 'NEW' && drag.stage !== stage
          return (
            <section key={stage} className={`lab-kcol is-${stage}${shown.length === 0 ? ' is-empty' : ''}${can && over === stage ? ' is-over' : ''}${can ? ' is-target' : ''}`} aria-label={label}
              onDragOver={(e) => { if (can) { e.preventDefault(); if (over !== stage) setOver(stage) } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null) }} onDrop={(e) => { e.preventDefault(); drop(stage) }}>
              <h2>{label}<span className="lab-count">{all.length}</span></h2>
              {shown.length === 0 ? <p className="hint small">{tr('columnEmpty')}</p> : <ul>{shown.map((w) => <WorkCard key={w.key} work={w} dragged={drag?.key === w.key} onDrag={setDrag} />)}</ul>}
              {stage === 'SHIPPED' && all.length > 0 && <a className="lab-more" href={ordersHref({ show: 'SHIPPED', view: 'list' })}>{tr('closedAll')}<LabIcon name="next" size={16} /></a>}
            </section>
          )
        })}
      </div>
    </>
  )
}

/** Неделя: что сдавать в какой день; просроченное — отдельно сверху. Стрелками — следующая неделя. */
function Week({ works, today }: { works: Work[]; today: string }) {
  const { lang, tr } = useLab()
  const [shift, setShift] = useState(0)
  const from = addDays(today, shift * 7)
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i))
  const active = works.filter(making)
  const late = active.filter((w) => whenOf(w.dueOn, today) === 'late')
  return (
    <>
      <div className="lab-weeknav">
        <button type="button" className="btn" aria-label={tr('weekBack')} disabled={shift === 0} onClick={() => setShift(shift - 1)}><LabIcon name="back" size={18} /></button>
        <strong>{shortDay(lang, days[0]!)} — {shortDay(lang, days[6]!)}</strong>
        <button type="button" className="btn" aria-label={tr('weekNext')} onClick={() => setShift(shift + 1)}><LabIcon name="next" size={18} /></button>
      </div>
      {shift === 0 && late.length > 0 && (
        <section className="lab-card lab-group is-late" aria-label={tr('late')}><h2>{tr('late')}<span className="lab-count">{late.length}</span></h2><ul className="lab-latecards">{late.map((w) => <DayCard key={w.key} work={w} />)}</ul></section>
      )}
      <div className="lab-week">
        {days.map((day) => {
          const list = active.filter((w) => w.dueOn === day)
          const d = weekday(lang, day)
          return (
            <section key={day} className={`lab-day${day === today ? ' is-today' : ''}${d.weekend ? ' is-weekend' : ''}${list.length === 0 ? ' is-empty' : ''}`} aria-label={dayTitle(lang, day)}>
              <h2><span>{d.name}</span><b className="num">{d.day}</b>{list.length > 0 && <span className="lab-count">{list.length}</span>}</h2>
              {list.length > 0 && <ul>{list.map((w) => <DayCard key={w.key} work={w} />)}</ul>}
            </section>
          )
        })}
      </div>
    </>
  )
}
