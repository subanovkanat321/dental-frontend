import { keepPreviousData, useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type ApiError, type Schemas } from '../api/client'
import { ask } from '../lib/confirm'
import { EmptyState } from '../layout/EmptyState'
import { Loading, Spinner } from '../layout/Loading'
import { HeadTools, SubHelp } from '../layout/PageHead'
import { Segments } from '../layout/Segments'
import { shortDate } from '../lib/time'
import './works.css'

type Row = Schemas['BeforeAfterModerationRow']
type Page = Schemas['BeforeAfterModerationPage']

/** Быстрые причины — чаще всего: на картинке человека можно узнать или это не работа «до / после». */
const REASONS = ['Видно лицо или приметы пациента', 'Не работа «до / после»', 'Плохое качество фото']

/**
 * «Обратная связь → До и после» (V468 бэкенда): работы «до / после», которые клиники поставили на сайт (страница врача и сайт
 * клиники). Видят владелец платформы и менеджеры Tish. «Скрыть с сайта…» — с причиной: работа пропадает с сайта сразу, клиника
 * видит «Скрыто командой Tish: причина», в её журнал — кто и почему. «Вернуть на сайт» — снова видна. Имени пациента здесь
 * нет — только клиника, врач, дата и миниатюра.
 */
export function WorksTab() {
  const [hidden, setHidden] = useState('shown')
  const list = useInfiniteQuery<Page, ApiError>({
    queryKey: ['platform-works', hidden],
    queryFn: ({ pageParam }) => unwrap(api.GET('/api/platform/before-after/works', {
      params: { query: { hidden: hidden === 'hidden', page: pageParam as number } },
    })),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.more ? pages.length : undefined),
    placeholderData: keepPreviousData,
  })
  const rows = list.data?.pages.flatMap((p) => p.items) ?? []
  return (
    <div className="calm-stack platform-reviews">
      <SubHelp title="До и после на сайтах клиник">Работы «до / после», которые клиники поставили на страницы врачей. Клиника ставит
        работу только с письменным согласием пациента и отметкой «без лица и примет». Если на картинке можно узнать человека или это
        не работа «до / после» — скройте её с причиной: она сразу пропадёт с сайта, клиника увидит причину, в её журнал запишется,
        кто скрыл.</SubHelp>
      <HeadTools>
        <Segments label="Какие" value={hidden} onChange={setHidden}
          options={[{ value: 'shown', label: 'На сайте' }, { value: 'hidden', label: 'Скрытые' }]} />
      </HeadTools>
      {list.error && <p className="error" role="alert">{list.error.message}</p>}
      {list.isPending ? <Loading /> : !rows.length ? (
        <EmptyState fill title={hidden === 'hidden' ? 'Скрытых работ нет' : 'Работ на сайтах клиник пока нет'} />
      ) : (
        <ul className="calm-list" aria-label="Работы до и после">
          {rows.map((r) => <WorkRow key={r.publicId} row={r} />)}
        </ul>
      )}
      {list.hasNextPage && (
        <button type="button" className="btn" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
          {list.isFetchingNextPage ? <><Spinner />Загрузка…</> : 'Показать ещё'}</button>
      )}
    </div>
  )
}

function WorkRow({ row: r }: { row: Row }) {
  const client = useQueryClient()
  const [reason, setReason] = useState('')
  const [hiding, setHiding] = useState(false)
  const change = useMutation<unknown, ApiError, boolean>({
    mutationFn: (hide) => unwrap(api.PUT('/api/platform/before-after/works/{publicId}/hidden', {
      params: { path: { publicId: r.publicId } }, body: { hidden: hide, reason: hide ? reason : undefined },
    })),
    onSuccess: () => {
      setHiding(false)
      void client.invalidateQueries({ queryKey: ['platform-works'] })
    },
  })
  const restore = async () => {
    if (await ask('Вернуть работу на сайт клиники? Она снова появится на странице врача.', { ok: 'Вернуть' })) change.mutate(false)
  }
  return (
    <li className="calm-row platform-work">
      <a href={r.thumbUrl} target="_blank" rel="noopener noreferrer" className="platform-work-thumb">
        <img src={r.thumbUrl} alt={`Работа: ${r.clinicName}, ${r.doctorName}`} loading="lazy" width={96} height={96} />
      </a>
      <span className="calm-main">
        <span className="calm-title"><strong className="calm-name">{r.clinicName}</strong></span>
        <span className="calm-sub">{`врач ${r.doctorName} · на сайте с ${shortDate(r.publishedAt)}`}</span>
      </span>
      <div className="calm-extra review-reply">
        {r.hiddenAt && <p className="tone-bad small">Скрыта {shortDate(r.hiddenAt)}{r.hiddenReason ? ` — ${r.hiddenReason}` : ''}</p>}
        {r.hiddenAt ? (
          <div className="review-tools">
            <button type="button" className="btn small" disabled={change.isPending} onClick={() => void restore()}>Вернуть на сайт</button>
          </div>
        ) : hiding ? (
          <form className="review-reply-form" aria-label="Скрыть с сайта" onSubmit={(e) => { e.preventDefault(); change.mutate(true) }}>
            <label className="field"><span>Почему скрываем (увидит клиника)</span>
              <input value={reason} maxLength={200} required onChange={(e) => setReason(e.target.value)}
                placeholder="Видно лицо, не та картинка…" /></label>
            <div className="day-quick">
              {REASONS.map((q) => <button key={q} type="button" className="chip" onClick={() => setReason(q)}>{q}</button>)}
            </div>
            <div className="actions">
              <button type="submit" className="btn danger" disabled={change.isPending || !reason.trim()}>Скрыть с сайта</button>
              <button type="button" className="btn ghost" onClick={() => setHiding(false)}>Отмена</button>
            </div>
          </form>
        ) : (
          <div className="review-tools">
            <button type="button" className="btn small ghost" onClick={() => setHiding(true)}>Скрыть с сайта…</button>
          </div>
        )}
        {change.error && <p className="error" role="alert">{change.error.fieldErrors.reason ?? change.error.message}</p>}
      </div>
    </li>
  )
}
