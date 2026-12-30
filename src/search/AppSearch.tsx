import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import type { Schemas } from '../api/client'
import { Icon } from '../layout/Icon'
import { SUB_ICONS } from '../layout/subIconPaths'
import { SubIcon } from '../layout/subIcons'
import { useBack, whenHistorySettled } from '../lib/back'
import { openHelpChat } from '../lib/helpChat'
import { formatPhone } from '../lib/phone'
import { openMine, type Page } from '../lib/route'
import { usePatientSearch } from '../patients/patientSearch'
import { startTour } from '../tour/state'
import { fireIntent } from './intent'
import { grouped, looksLikePatient, search, type Hit } from './match'
import { popularItems, pushRecent, recentItems } from './recent'
import { buildIndex, payPage, type ActionKey, type IndexContext, type SearchItem, type Target } from './searchIndex'
import { shortcutLabel } from './entry'
import { SearchIcon } from './SearchIcon'
import './appSearch.css'

type Me = Schemas['BookingViewsMe']

// «＋ Расход» — то же окно, что в «Касса → Деньги»: открывается поверх текущего экрана, отдельным кусочком
const ExpenseDialog = lazy(() => import('../cash/ExpenseDialog').then((m) => ({ default: m.ExpenseDialog })))

/** Сколько пациентов показываем в поиске по приложению; остальные — «Все результаты →» в «Пациентах». */
const PATIENTS = 3

const GROUP_TITLES = { screen: 'Разделы и экраны', action: 'Действия', help: 'Справка' } as const

type Option = { id: string; label: string; content: ReactNode; run: () => void }
type OptionGroup = { key: string; title: string; options: Option[] }

/**
 * Поиск по приложению (⌘K / Ctrl+K, «/», кнопка «Поиск» в меню; на телефоне — лупа вверху и «Ещё»): разделы, вкладки,
 * действия, «настройки по смыслу», руководство и пациенты — и сразу туда. Компьютер — окно по центру, телефон — во весь
 * экран. Владелец: «уже столько вкладок и подвкладок, и даже не находим, что где есть».
 *
 * Компонент остаётся в дереве после первого открытия (Shell): «＋ Расход» открывает окно, которое живёт и после
 * закрытия поиска. Запрос не храним: каждый раз пусто; в адрес, консоль и localStorage он не попадает (это может быть
 * имя или номер пациента) — «Недавние» хранят только ключи экранов (recent.ts).
 */
export function AppSearch({ me, open, phone, ctx, onClose, go, goSub, onOpenLink }: {
  me: Me
  open: boolean
  phone: boolean
  /** Разделы и подразделы на виду — от Shell, тем же расчётом, что меню */
  ctx: IndexContext
  onClose: () => void
  go: (page: Page) => void
  goSub: (page: Page, sub: string, tab?: string | null) => void
  /** Ссылка как у кнопки бота (patientCard=12) — карточка пациента */
  onOpenLink?: (link: string) => void
}) {
  // Индекс — один раз на роль и набор экранов: ключ — что видно в меню
  const ctxKey = `${ctx.lean ?? ''}|${ctx.sections.map((s) => `${s.key}:${ctx.subs(s.key).map((x) => x.key).join(',')}`).join(';')}`
  // eslint-disable-next-line react-hooks/exhaustive-deps -- ctx меняется каждую отрисовку Shell, смысл — в ctxKey
  const index = useMemo(() => buildIndex(me, ctx), [me, ctxKey])
  const [expense, setExpense] = useState(false)

  const perform = (target: Target) => {
    switch (target.kind) {
      case 'page': go(target.page); break
      case 'sub': goSub(target.page, target.sub, target.tab); break
      case 'mine': openMine(target.page, target.item); break
      case 'action': runAction(target.action); break
    }
  }
  const runAction = (action: ActionKey) => {
    switch (action) {
      case 'new-appointment': go('schedule'); fireIntent('new-appointment'); break
      case 'new-patient': goSub('patients', 'all'); fireIntent('new-patient'); break
      case 'new-staff': goSub('clinic', 'staff'); fireIntent('new-staff'); break
      case 'new-task': goSub('patients', 'tasks'); fireIntent('new-task'); break
      case 'new-expense': setExpense(true); break
      case 'pay': go(payPage(me)); break
      case 'chat': openHelpChat(); break
      case 'tour': startTour(); break
    }
  }
  /** Закрыть поиск и, когда он снимет свой шаг «назад» из истории, сделать (как колокольчик, lib/back). */
  const closeThen = (fn: () => void) => {
    onClose()
    whenHistorySettled(fn)
  }

  return (
    <>
      {open && (
        <SearchDialog me={me} phone={phone} index={index} onClose={onClose}
          onPick={(item) => {
            pushRecent(item.id)
            closeThen(() => perform(item.target))
          }}
          onPatient={(id) => closeThen(() => onOpenLink?.(`patientCard=${id}`))}
          onAllPatients={(query) => closeThen(() => {
            goSub('patients', 'all')
            fireIntent('patient-query', query)
          })} />
      )}
      {expense && <Suspense fallback={null}><ExpenseDialog me={me} doctorId={null} onClose={() => setExpense(false)} /></Suspense>}
    </>
  )
}

function SearchDialog({ me, phone, index, onClose, onPick, onPatient, onAllPatients }: {
  me: Me
  phone: boolean
  index: SearchItem[]
  onClose: () => void
  onPick: (item: SearchItem, query: string) => void
  onPatient: (id: number) => void
  onAllPatients: (query: string) => void
}) {
  const uid = useId()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  useBack(onClose)
  // Фокус — в поле; закрыли — обратно, откуда открыли (кнопка, поле)
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null
    input.current?.focus()
    return () => {
      if (back?.isConnected && !phone) back.focus?.({ preventScroll: true })
    }
  }, [phone])

  const q = query.trim()
  const hits = useMemo(() => search(index, q), [index, q])
  // Пациенты — только тем, кому виден раздел «Пациенты»; запрос уходит телом POST (не в адрес), в памяти — кэш React Query
  const canPatients = index.some((i) => i.id === 's:patients/all')
  const patientQuery = canPatients && looksLikePatient(q, hits[0]?.score ?? 0)
  const { search: asked, found } = usePatientSearch(q, patientQuery)
  const patients = patientQuery && asked === q ? (found.data ?? []).slice(0, PATIENTS) : []
  const patientsLoading = patientQuery && (asked !== q || found.isFetching)

  const groups: OptionGroup[] = []
  const toOption = (item: SearchItem, via?: string): Option => ({
    id: item.id,
    label: [...item.crumbs, item.title].join(' → '),
    content: <ItemRow item={item} via={via} />,
    run: () => onPick(item, q),
  })
  if (!q) {
    const recent = recentItems(index)
    if (recent.length) groups.push({ key: 'recent', title: 'Недавние', options: recent.map((i) => toOption(i)) })
    groups.push({ key: 'popular', title: 'Часто нужно', options: popularItems(me, index, recent.map((r) => r.id), recent.length ? 4 : 6).map((i) => toOption(i)) })
  } else {
    for (const g of grouped(hits)) groups.push({ key: g.group, title: GROUP_TITLES[g.group], options: g.hits.map((h) => toOption(h.item, h.via)) })
    if (patients.length) {
      // Похоже на имя и экранов по нему нет (нашлась только справка по тексту) — пациенты первыми
      const first = (hits[0]?.score ?? 0) < 50
      groups[first ? 'unshift' : 'push']({
        key: 'patients', title: 'Пациенты', options: [
          ...patients.map((p) => ({
            id: `patient-${p.id}`, label: p.fullName,
            content: <Row icon={<Icon name="me" />} title={p.fullName} hint={p.phone ? formatPhone(p.phone) : undefined} />,
            run: () => onPatient(p.id),
          })),
          { id: 'patients-all', label: 'Все результаты в «Пациентах»', content: <Row icon={<Icon name="patients" />} title="Все результаты →" hint="Поиск в «Пациенты → Все»" />, run: () => onAllPatients(q) },
        ],
      })
    }
  }
  const options = groups.flatMap((g) => g.options)
  const current = options.length ? Math.min(active, options.length - 1) : -1
  const optionId = (i: number) => `${uid}-o${i}`
  useEffect(() => {
    if (current < 0) return
    const el = document.getElementById(optionId(current))
    el?.scrollIntoView?.({ block: 'nearest' })
  })
  const empty = q !== '' && options.length === 0 && !patientsLoading

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onClose()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!options.length) return
      e.preventDefault()
      const step = e.key === 'ArrowDown' ? 1 : -1
      setActive((current + step + options.length) % options.length)
    } else if (e.key === 'Enter' && e.target === input.current) {
      if (current < 0) return
      e.preventDefault()
      options[current]!.run()
    }
  }

  let n = -1
  return createPortal(
    <div className={phone ? 'app-search-backdrop phone' : 'app-search-backdrop'} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="app-search" role="dialog" aria-modal="true" aria-label="Поиск по Tish" onKeyDown={onKeyDown}>
        <div className="app-search-head">
          <SearchIcon />
          <input ref={input} type="search" className="app-search-input" role="combobox" aria-expanded={options.length > 0}
            aria-controls={`${uid}-list`} aria-autocomplete="list" aria-activedescendant={current >= 0 ? optionId(current) : undefined}
            aria-label="Найти в Tish" placeholder="Раздел, настройка, пациент…" autoComplete="off" autoCorrect="off" spellCheck={false}
            enterKeyHint="go" value={query} onChange={(e) => { setQuery(e.target.value); setActive(0) }} />
          {phone
            ? <button type="button" className="btn ghost app-search-cancel" onClick={onClose}>Отмена</button>
            : <kbd className="app-search-esc" aria-hidden="true">Esc</kbd>}
        </div>
        <div ref={list} id={`${uid}-list`} role="listbox" aria-label="Что нашлось" className="app-search-list">
          {groups.map((g) => (
            <div key={g.key} role="group" aria-labelledby={`${uid}-${g.key}`} className="app-search-group">
              <p id={`${uid}-${g.key}`} className="app-search-group-title" role="presentation">{g.title}</p>
              {g.options.map((o) => {
                const i = ++n
                return (
                  <div key={o.id} id={optionId(i)} role="option" aria-selected={i === current} aria-label={o.label}
                    className={i === current ? 'app-search-option active' : 'app-search-option'}
                    onMouseMove={() => { if (i !== current) setActive(i) }} onClick={o.run}>
                    {o.content}
                  </div>
                )
              })}
            </div>
          ))}
          {patientsLoading && !patients.length && <p className="app-search-note hint">Ищем пациентов…</p>}
        </div>
        {empty && (
          <div className="app-search-empty" role="status">
            <p><strong>Ничего не нашли</strong></p>
            <p className="hint">Попробуйте другое слово — или спросите нас:</p>
            <div className="app-search-empty-links">
              <button type="button" className="btn small" onClick={() => onPick(helpItem(index, 'm:help/guide'), q)} hidden={!index.some((i) => i.id === 'm:help/guide')}>Руководство</button>
              <button type="button" className="btn small" onClick={() => onPick(helpItem(index, 'a:chat'), q)} hidden={!index.some((i) => i.id === 'a:chat')}>Спросить помощника</button>
              <button type="button" className="btn small" onClick={() => onPick(helpItem(index, 'm:help/support'), q)} hidden={!index.some((i) => i.id === 'm:help/support')}>Написать в поддержку</button>
            </div>
          </div>
        )}
        {!phone && (
          <p className="app-search-foot hint" aria-hidden="true">
            <span><kbd>↑</kbd><kbd>↓</kbd> выбрать</span><span><kbd>Enter</kbd> открыть</span><span><kbd>{shortcutLabel()}</kbd> поиск отовсюду</span>
          </p>
        )}
      </div>
    </div>,
    document.body,
  )
}

function helpItem(index: SearchItem[], id: string): SearchItem {
  return index.find((i) => i.id === id)!
}

function ItemRow({ item, via }: { item: SearchItem; via?: Hit['via'] }) {
  return <Row icon={<ItemIcon item={item} />} title={item.title} crumbs={item.crumbs} hint={via ?? item.hint} via={Boolean(via)} />
}

/** Значок строки: у подраздела — его иконка из меню (layout/subIcons), у раздела — иконка раздела, у действия — «＋». */
function ItemIcon({ item }: { item: SearchItem }) {
  if (item.group === 'action') return <PlusIcon />
  const t = item.target
  if (t.kind === 'sub' && !t.tab && SUB_ICONS[t.page]?.[t.sub]) return <SubIcon page={t.page} sub={t.sub} />
  const page = item.icon
  return page === 'action' || page === 'guide' ? <Icon name="learn" /> : <Icon name={page} />
}

function PlusIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round">
      <circle cx="12" cy="12" r="9" /><path d="M12 8v8M8 12h8" />
    </svg>
  )
}

function Row({ icon, title, crumbs, hint, via }: { icon: ReactNode; title: string; crumbs?: string[]; hint?: string; via?: boolean }) {
  return (
    <>
      <span className="app-search-ico" aria-hidden="true">{icon}</span>
      <span className="app-search-text">
        <span className="app-search-title">
          {crumbs?.map((c) => <span key={c} className="app-search-crumb">{c} → </span>)}
          <strong>{title}</strong>
        </span>
        {hint && <span className={via ? 'app-search-hint via' : 'app-search-hint'}>{hint}</span>}
      </span>
    </>
  )
}
