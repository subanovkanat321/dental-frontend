import { useCallback, useEffect, useState } from 'react'

import type { Schemas } from '../../api/client'
import { formatPhone, somText, todayIn } from '../../lib/time'
import { LabGroup, LabSearch } from './LabList'
import { listText, matches, SEARCH_FROM } from './labListTexts'
import { LabOrder } from './LabOrderPage'
import { LangSwitch } from '../LangSwitch'
import { linkDayText as dayText, translator, type LinkLang } from '../linkPage'
import { getJson, useSiteLang } from '../web'

type Board = Schemas['LabLinkViewsBoard']
type Item = Schemas['LabLinkViewsItem']

const TEXTS = {
  ru: {
    title: 'Наряды для «{lab}»', call: 'Позвонить в клинику', active: 'В работе', done: 'Сдано', empty: 'Работ сейчас нет.',
    due: 'срок {date}', late: 'просрочено', rework: 'Переделка', fresh: 'Новый', ACCEPTED: 'Принят', IN_WORK: 'В работе',
    FITTING_READY: 'Готово к примерке', DONE: 'Готово', SHIPPED: 'Отправлено',
    gone: 'Ссылка устарела — попросите клинику прислать новую.', offline: 'Нет связи с интернетом — попробуйте ещё раз.',
    privacy: 'Данных пациентов здесь нет — только номера нарядов.', keep: 'Сохраните эту ссылку: новые наряды появятся здесь сами.',
    cabinet: 'Работаете с несколькими клиниками? Войдите по номеру — все наряды вместе',
  },
  ky: {
    title: '«{lab}» үчүн наряддар', call: 'Клиникага чалуу', active: 'Иштелүүдө', done: 'Тапшырылды', empty: 'Азыр иш жок.',
    due: 'мөөнөтү {date}', late: 'мөөнөтү өттү', rework: 'Кайра жасоо', fresh: 'Жаңы', ACCEPTED: 'Кабыл алынды', IN_WORK: 'Иштелүүдө',
    FITTING_READY: 'Ченөөгө даяр', DONE: 'Даяр', SHIPPED: 'Жөнөтүлдү',
    gone: 'Шилтеменин мөөнөтү бүттү — клиникадан жаңысын сураныңыз.', offline: 'Интернет жок — кайра аракет кылыңыз.',
    privacy: 'Бул жерде бейтаптардын маалыматы жок — наряддын номери гана.', keep: 'Бул шилтемени сактап коюңуз: жаңы наряддар ушул жерде чыгат.',
    cabinet: 'Бир нече клиника менен иштейсизби? Номер менен кириңиз — бардык наряддар чогуу',
  },
} as const

const t = (lang: LinkLang) => translator<keyof (typeof TEXTS)['ru']>(TEXTS, lang)

/** Строка списка: наряд и, в кабинете нескольких клиник, — чей он. */
export type LabRow = { key: string; order: Item; clinic?: string }

/** «В работе» и «Сдано» — общий вид списка по ссылке одной клиники и кабинета лаборатории. */
export function LabRows<R extends LabRow>({ lang, rows, onOpen }: { lang: LinkLang; rows: R[]; onOpen: (row: R) => void }) {
  const tr = t(lang)
  const [query, setQuery] = useState('')
  const today = todayIn()
  const status = (o: Item) => o.rework && !o.status ? tr('rework') : o.status ? tr(o.status as 'DONE') : tr('fresh')
  const line = (row: R) => {
    const o = row.order
    const late = !o.received && o.dueOn != null && o.dueOn < today
    return (
      <li key={row.key}>
        <button type="button" className="lab-board-row" onClick={() => onOpen(row)}>
          <span className="lab-board-top">
            <strong>№ {o.number}{row.clinic ? ` · ${row.clinic}` : ''}</strong>
            {!o.received && <span className="supplier-badge">{status(o)}</span>}
          </span>
          <span className="lab-board-work">{o.work}{o.shade ? ` · ${o.shade}` : ''}</span>
          <span className="hint">
            {[o.doctorName, o.dueOn && tr('due', { date: dayText(lang, o.dueOn) }), o.priceSom != null && somText(o.priceSom)].filter(Boolean).join(' · ')}
            {late && <span className="error"> · {tr('late')}</span>}
          </span>
          {o.makers && <span className="hint">👤 {o.makers}</span>}
        </button>
      </li>
    )
  }
  const searching = query.trim() !== ''
  const found = searching ? rows.filter((r) => matches(query, r.order.number, r.clinic, r.order.work, r.order.shade, r.order.doctorName, r.order.makers)) : rows
  const active = found.filter((r) => !r.order.received)
  return (
    <>
      {rows.length >= SEARCH_FROM && <LabSearch lang={lang} value={query} onChange={setQuery} />}
      {(searching ? found : active).length === 0 && <p className="supplier-card">{searching ? listText(lang)('nothing') : tr('empty')}</p>}
      <LabGroup lang={lang} label={tr('active')} list={active} row={line} />
      <LabGroup lang={lang} label={tr('done')} list={found.filter((r) => r.order.received).toSorted((a, b) => (b.order.dueOn ?? '').localeCompare(a.order.dueOn ?? ''))} row={line} fold={!searching} />
    </>
  )
}

/**
 * Все наряды лаборатории от клиники по постоянной ссылке /l#all.<секрет> (V546 бэкенда): «В работе» по сроку и «Сдано»; нажали — тот же наряд, что по своей ссылке. Без входа и без пациентов.
 */
export function LabBoard({ token }: { token: string }) {
  const [lang, setLang] = useSiteLang()
  const tr = t(lang)
  const [board, setBoard] = useState<Board | null>(null)
  const [state, setState] = useState<'loading' | 'ok' | 'gone' | 'offline'>('loading')
  const [open, setOpen] = useState<number | null>(null)
  const path = `/web/l/all/${token}`

  const load = useCallback(() => getJson<Board>(path).then(({ status, data }) => {
    if (data) setBoard(data)
    setState(data ? 'ok' : status === 0 ? 'offline' : 'gone')
  }), [path])
  useEffect(() => { void load() }, [load])
  useEffect(() => {
    if (board && open == null) document.title = `${board.clinicName} — ${board.labName}`
  }, [board, open])

  const show = (number: number | null) => {
    setOpen(number)
    window.scrollTo(0, 0)
    if (number == null) void load()
  }
  if (open != null) return <LabOrder key={open} path={`${path}/${open}`} onBack={() => show(null)} />

  return (
    <main className="site-page supplier-order lab-order lab-wide">
      <LangSwitch lang={lang} onChange={setLang} />
      {state === 'loading' && <p className="hint">…</p>}
      {state === 'gone' && <p role="alert">{tr('gone')}</p>}
      {state === 'offline' && <p role="alert">{tr('offline')}</p>}
      {state === 'ok' && board && (
        <>
          <header className="supplier-head">
            <p className="supplier-clinic">{board.clinicName}</p>
            <h1>{tr('title', { lab: board.labName })}</h1>
            {board.clinicPhone && (
              <a className="btn supplier-call" href={`tel:+${board.clinicPhone}`}>📞 {tr('call')} · <span className="num">{formatPhone(board.clinicPhone)}</span></a>
            )}
          </header>
          <LabRows lang={lang} rows={board.orders.map((order) => ({ key: String(order.number), order }))} onOpen={(row) => show(row.order.number)} />
          <p className="hint small">{tr('keep')} {tr('privacy')}</p>
          <p className="small"><a href="/l">{tr('cabinet')}</a></p>
        </>
      )}
    </main>
  )
}
