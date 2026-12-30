import { useQuery } from '@tanstack/react-query'
import { useCallback, useState, type ReactNode } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { HelpHint } from '../help/HelpHint'
import { EmptyState } from '../layout/EmptyState'
import { Loading } from '../layout/Loading'
import { SubHelp } from '../layout/PageHead'
import { LAB_PAGE } from '../lib/brand'
import { CalmRow } from '../patients/CalmList'
import { nameMatches } from './clinicFilter'
import { LabPanel } from './LabPanel'
import { LABS, labLine, labTitle, useEnterLab, type Lab } from './labs'
import { NewLabPanel } from './NewLabPanel'

type Opened = { kind: 'new' } | { kind: 'lab'; phone: string } | null

/**
 * «Лаборатории» команды платформы (владелец, 2026-12-28: «чтобы я мог зайти так же, как к клиникам, и тестировал»): кто
 * пользуется кабинетом, когда заходил и сколько заказов ведёт. Войти, завести и удалить — только владелец: внутри цены,
 * долги клиник и заработок техников. Номер лаборатории — ключ её кабинета, поэтому открытая карточка в адрес не пишется.
 */
export function LabsTab({ me, header, onPanel }: { me: Schemas['BookingViewsMe']; header: ReactNode; onPanel: (open: boolean) => void }) {
  const owner = Boolean(me.owner)
  const list = useQuery({ queryKey: LABS, queryFn: () => unwrap(api.GET('/api/platform/labs')) })
  const enter = useEnterLab()
  const [query, setQuery] = useState('')
  const [opened, setOpenedState] = useState<Opened>(null)
  const setOpened = useCallback((next: Opened) => {
    setOpenedState(next)
    onPanel(next != null)
  }, [onPanel])
  const close = useCallback(() => setOpened(null), [setOpened])
  const open = useCallback((phone: string) => setOpened({ kind: 'lab', phone }), [setOpened])

  const all = list.data ?? []
  const found = all.filter((l) => nameMatches(labTitle(l), query))
  const visited = found.filter((l) => l.visited)
  const invited = found.filter((l) => !l.visited)
  const openedLab = opened?.kind === 'lab' ? all.find((l) => l.phone === opened.phone) : undefined

  const rows = (labs: Lab[], label: string) => (
    <ul className="calm-list" aria-label={label}>
      {labs.map((l) => (
        <CalmRow key={l.phone} open={() => open(l.phone)} active={openedLab?.phone === l.phone} name={labTitle(l)} sub={labLine(l)}
          flags={<>
            {l.test && <span className="chip small">для проверки</span>}
            {l.test && l.shown && <span className="chip small">видят клиники</span>}
            {!l.test && !l.shown && <span className="chip small">скрыта от клиник</span>}
            {l.page?.blocked && <span className="chip small tone-bad">страница скрыта</span>}
          </>}
          action={owner && (
            <button type="button" className="btn" aria-label={`Войти: ${labTitle(l)}`} disabled={enter.isPending}
              onClick={() => enter.mutate({ phone: l.phone })}>Войти</button>
          )} />
      ))}
    </ul>
  )

  return (
    <>
      <section className="schedule-main">
        {header}
        <SubHelp title="Лаборатории">{owner
          ? 'Все лаборатории в Tish. «Войти» открывает кабинет лаборатории — такой же, какой видит она сама. Чтобы всё проверить и ничего не испортить настоящим, создайте лабораторию для проверки.'
          : 'Все лаборатории в Tish: когда заходили и сколько у них работы. Заходит в кабинеты только владелец Tish.'}</SubHelp>
        <section className="card-block wide" aria-label="Лаборатории">
          <div className="block-head">
            <h2>Лаборатории{all.length > 0 && <span className="hint num"> · {all.filter((l) => l.visited).length}</span>}</h2>
            {owner && <button type="button" className="btn primary" aria-pressed={opened?.kind === 'new'} onClick={() => setOpened({ kind: 'new' })}>＋ Создать лабораторию</button>}
          </div>
          {list.error && <p className="error">{list.error.message}</p>}
          {enter.error && <p className="error" role="alert">{enter.error.message}</p>}
          {list.isPending ? <Loading /> : list.error ? null : all.length === 0 ? (
            <EmptyState compact title="Лабораторий пока нет">Они появятся здесь, когда зарегистрируются или когда их добавит клиника.</EmptyState>
          ) : (
            <>
              <div className="service-filter">
                <input type="search" aria-label="Найти лабораторию" placeholder="Найти лабораторию по названию" value={query} onChange={(e) => setQuery(e.target.value)} />
              </div>
              {visited.length > 0 ? rows(visited, 'Лаборатории') : <p className="hint">{query.trim() ? 'С таким названием никто не нашёлся.' : 'Пока никто не заходил в кабинет.'}</p>}
              {invited.length > 0 && (
                <details open={query.trim() !== '' || undefined}>
                  <summary>Добавили клиники, сами ещё не заходили ({invited.length})</summary>
                  {rows(invited, 'Ещё не заходили')}
                </details>
              )}
            </>
          )}
        </section>
        <section className="card-block" aria-label="Страница для лабораторий">
          <h2>Страница для лабораторий<HelpHint title="Страница для лабораторий">Отправьте лаборатории — там рассказано, что умеет кабинет, и есть кнопка регистрации.</HelpHint></h2>
          <a className="invite-link" href={`${window.location.origin}${LAB_PAGE}`} target="_blank" rel="noopener noreferrer">{window.location.origin}{LAB_PAGE}</a>
        </section>
      </section>
      {opened?.kind === 'new' && <NewLabPanel onClose={close} onOpen={open} />}
      {openedLab && <LabPanel key={openedLab.phone} lab={openedLab} owner={owner} onClose={close} />}
    </>
  )
}
