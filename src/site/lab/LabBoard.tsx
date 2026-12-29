import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

import type { Schemas } from '../../api/client'
import { TalkBadge } from '../../labtalk/LabTalk'
import { labCalled } from '../../lib/clinicName'
import { formatPhone, somText, todayIn } from '../../lib/time'
import { translator } from '../linkPage'
import { getJson, useSiteLang } from '../web'
import { LabIcon } from './LabIcon'
import { LabCabinetPromo, LabLink, LinkRow, type LinkState } from './LabLink'
import { LabGroup, LabSearch } from './LabList'
import { listText, matches, SEARCH_FROM } from './labListTexts'
import { LabOrder } from './LabOrderPage'
import { ownText, STATUSES } from './labOwnTexts'
import { DueBadge } from './LabStage'
import { LabEmpty, LabPage } from './LabUi'

type Board = Schemas['LabLinkViewsBoard']
type Item = Schemas['LabLinkViewsItem']

const TEXTS = {
  ru: {
    title: 'Наряды от клиники', forLab: 'для лаборатории {lab}', call: 'Позвонить в клинику', active: 'В работе', empty: 'Работ сейчас нет',
    gone: 'Попросите клинику прислать новую.',
    privacy: 'Данных пациентов здесь нет — только номера нарядов.', keep: 'Сохраните эту ссылку: новые наряды появятся здесь сами.',
  },
  ky: {
    title: 'Клиниканын наряддары', forLab: '{lab} лабораториясы үчүн', call: 'Клиникага чалуу', active: 'Иштелүүдө', empty: 'Азыр жумуш жок',
    gone: 'Клиникадан жаңысын сураныңыз.',
    privacy: 'Бул жерде бейтаптардын маалыматы жок — наряддын номери гана.', keep: 'Бул шилтемени сактап коюңуз: жаңы наряддар ушул жерде чыгат.',
  },
} as const

/**
 * Все наряды лаборатории от одной клиники по постоянной ссылке /l#all.<секрет> (V546 бэкенда): «В работе» по сроку и «Отдано»;
 * нажали — тот же наряд, что по своей ссылке. Без входа и без пациентов.
 */
export function LabBoard({ token, number }: { token: string; number: number | null }) {
  const [lang, setLang] = useSiteLang()
  const tr = translator<keyof (typeof TEXTS)['ru']>(TEXTS, lang)
  const [board, setBoard] = useState<Board | null>(null)
  const [state, setState] = useState<LinkState>('loading')
  const [query, setQuery] = useState('')
  const today = todayIn()
  const path = `/web/l/all/${token}`
  const place = useRef(0)

  const load = useCallback(() => getJson<Board>(path).then(({ status, data }) => {
    if (data) setBoard(data)
    setState((was) => data ? 'ok' : status !== 0 ? 'gone' : was === 'ok' ? 'ok' : 'offline')
  }), [path])
  // Вернулись из наряда к списку — там уже могли отметить состояние
  useEffect(() => { if (number == null) void load() }, [load, number])
  // Наряд открываем сверху, список — там, где его оставили
  useLayoutEffect(() => { window.scrollTo(0, number == null ? place.current : 0) }, [number])

  if (number != null) return <LabOrder key={number} path={`${path}/${number}`} listHref={`#all.${token}`} />

  const searching = query.trim() !== ''
  const orders = board?.orders ?? []
  const found = searching ? orders.filter((o) => matches(query, o.number, o.work, o.shade, o.doctorName, o.makers)) : orders
  const active = found.filter((o) => !o.received)
  const done = found.filter((o) => o.received).sort((a, b) => (b.dueOn ?? '').localeCompare(a.dueOn ?? ''))
  const row = (o: Item) => (
    <LinkRow key={o.number} lang={lang} number={o.number} work={[o.work, o.shade].filter(Boolean).join(' · ')} rework={o.rework} href={`#all.${token}/${o.number}`} onOpen={() => { place.current = window.scrollY }}
      stage={o.received ? 'SHIPPED' : STATUSES.find((s) => s === o.status) ?? 'NEW'}>
      <TalkBadge n={o.unread} lang={lang} />
      {!o.received && <DueBadge lang={lang} today={today} dueOn={o.dueOn} dueAt={o.dueAt} />}
      {o.doctorName && <span>{o.doctorName}</span>}
      {o.makers && <span className="li-maker"><LabIcon name="user" size={14} />{o.makers}</span>}
      {o.priceSom != null && <span className="num">{somText(o.priceSom)}</span>}
    </LinkRow>
  )
  const group = (label: string, list: Item[], fold = false) => <LabGroup lang={lang} label={label} list={list} row={row} fold={fold} />
  return (
    <LabLink lang={lang} onLang={setLang} state={state} gone={tr('gone')} home="cabinet" onRetry={() => void load()}>
      {board && (
        <LabPage title={tr('title')} tab={`${board.clinicName} — ${board.labName}`} sub={<><strong>{board.clinicName}</strong> · {tr('forLab', { lab: labCalled(board.labName) })}</>}
          actions={board.clinicPhone && <a className="btn" href={`tel:+${board.clinicPhone}`} title={formatPhone(board.clinicPhone)}><LabIcon name="phone" size={18} />{tr('call')}</a>}>
          <div className="lab-cols">
            <div className="lab-col">
              {orders.length >= SEARCH_FROM && <LabSearch lang={lang} value={query} onChange={setQuery} />}
              {(searching ? found : active).length === 0 && <LabEmpty icon={searching ? 'search' : 'orders'} title={searching ? listText(lang)('nothing') : tr('empty')} />}
              {group(tr('active'), active)}
              {group(ownText(lang)('closed'), done, !searching)}
            </div>
            <div className="lab-col">
              <LabCabinetPromo lang={lang} />
              <p className="hint small">{tr('keep')} {tr('privacy')}</p>
            </div>
          </div>
        </LabPage>
      )}
    </LabLink>
  )
}
