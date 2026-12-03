import { keepPreviousData, useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type ApiError, type Schemas } from '../api/client'
import { ask } from '../lib/confirm'
import { EmptyState } from '../layout/EmptyState'
import { Loading, Spinner } from '../layout/Loading'
import { HeadTools, SubHelp } from '../layout/PageHead'
import { Segments } from '../layout/Segments'
import { shortDate } from '../lib/time'
import { RatingTools } from './RatingEdit'

type Row = Schemas['PublicReviewQueryPlatformRow']
type Page = Schemas['PublicReviewControllerPlatformList']

/**
 * «Обратная связь → Отзывы пациентов» (владелец платформы): отзывы, которые пациенты разрешили показать на страницах
 * клиник в Tish (V281 бэкенда). Скрыть может только владелец — по жалобе клиники, за мат или личные данные в тексте;
 * клиника скрыть не может (только ответить). Скрытый не виден на сайте и не входит в среднюю оценку; «Вернуть» — снова
 * виден. Подпись — как на сайте («Айгуль Т.»): полного имени и телефона здесь нет.
 */
export function ReviewsTab() {
  const [hidden, setHidden] = useState('shown')
  // «Все оценки» — и без текста: так находят и скрывают тестовые и ошибочные оценки (2026-12-03)
  const [scope, setScope] = useState('texts')
  const list = useInfiniteQuery<Page, ApiError>({
    queryKey: ['platform-reviews', hidden, scope],
    queryFn: ({ pageParam }) => unwrap(api.GET('/api/platform/reviews', {
      params: { query: { hidden: hidden === 'hidden', all: scope === 'all', page: pageParam as number } },
    })),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.more ? pages.length : undefined),
    placeholderData: keepPreviousData,
  })
  const rows = list.data?.pages.flatMap((p) => p.items) ?? []
  return (
    <div className="calm-stack platform-reviews">
      <SubHelp title="Отзывы пациентов">Отзывы, которые пациенты разрешили показать на странице клиники в Tish. Отзыв оставляет только тот,
        кто был на приёме. Скрыть — за мат, личные данные в тексте или по обоснованной жалобе клиники: отзыв пропадёт с сайта и из
        средней оценки. Клиника скрыть отзыв не может — только ответить. «Все оценки» — и оценки без текста: тестовые или ошибочные
        тоже можно скрыть, изменить или сбросить (с причиной — она уходит в журнал клиники).</SubHelp>
      <HeadTools>
        <Segments label="Какие" value={hidden} onChange={setHidden}
          options={[{ value: 'shown', label: 'На сайте' }, { value: 'hidden', label: 'Скрытые' }]} />
        <Segments label="Что показать" value={scope} onChange={setScope}
          options={[{ value: 'texts', label: 'Отзывы словами' }, { value: 'all', label: 'Все оценки' }]} />
      </HeadTools>
      {list.error && <p className="error" role="alert">{list.error.message}</p>}
      {list.isPending ? <Loading /> : !rows.length ? (
        <EmptyState fill title={hidden === 'hidden' ? 'Скрытых отзывов нет' : scope === 'all' ? 'Оценок пока нет' : 'Опубликованных отзывов пока нет'} />
      ) : (
        <ul className="calm-list" aria-label="Отзывы пациентов">
          {rows.map((r) => <ReviewRow key={r.appointmentId} row={r} rateTools={scope === 'all'} />)}
        </ul>
      )}
      {list.hasNextPage && (
        <button type="button" className="btn" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
          {list.isFetchingNextPage ? <><Spinner />Загрузка…</> : 'Показать ещё'}</button>
      )}
    </div>
  )
}

/** @param rateTools «Все оценки»: рядом со «Скрыть оценку…» — «Изменить оценку…» и «Сбросить оценку…» (V316 бэкенда) */
function ReviewRow({ row: r, rateTools }: { row: Row; rateTools: boolean }) {
  const client = useQueryClient()
  const [reason, setReason] = useState('')
  const [hiding, setHiding] = useState(false)
  const change = useMutation<unknown, ApiError, boolean>({
    mutationFn: (hide) => unwrap(api.PUT('/api/platform/reviews/{id}/hidden', {
      params: { path: { id: r.appointmentId } }, body: { hidden: hide, reason: hide ? reason : undefined },
    })),
    onSuccess: () => {
      setHiding(false)
      refresh()
    },
  })
  function refresh() {
    void client.invalidateQueries({ queryKey: ['platform-reviews'] })
  }
  const restore = async () => {
    if (await ask('Вернуть оценку? Она снова войдёт в среднюю оценку клиники и врача.', { ok: 'Вернуть' })) change.mutate(false)
  }
  return (
    <li className="calm-row platform-review">
      <span className="calm-main">
        <span className="calm-title"><strong className="calm-name">{r.clinicName}</strong>
          <span className={`rating-stars${r.rating <= 3 ? ' low' : ''}`} aria-label={`Оценка ${r.rating} из 5`}>
            {'★'.repeat(r.rating)}<span className="rating-off">{'★'.repeat(5 - r.rating)}</span></span></span>
        {r.ratingChangedAt && <span className="hint rating-mark">изменено владельцем платформы {shortDate(r.ratingChangedAt)}</span>}
        <span className="calm-sub">{[r.author, r.doctorName ? `врач ${r.doctorName}` : null, r.startAt ? shortDate(r.startAt) : null].filter(Boolean).join(' · ')}</span>
      </span>
      <div className="calm-extra review-reply">
        {r.text ? <p className={`rating-complaint${r.rating >= 4 ? ' good' : ''}`}>{r.text}</p>
          : <p className="hint small">Оценка без текста на сайте</p>}
        {r.reply && <p className="hint small">Ответ клиники: {r.reply}</p>}
        {r.hiddenAt && <p className="tone-bad small">Скрыт {shortDate(r.hiddenAt)}{r.hiddenReason ? ` — ${r.hiddenReason}` : ''}</p>}
        {r.hiddenAt ? (
          <div className="review-tools">
            <button type="button" className="btn small" disabled={change.isPending} onClick={() => void restore()}>Вернуть на сайт</button>
            {rateTools && <RatingTools appointmentId={r.appointmentId} rating={r.rating} onDone={refresh} />}
          </div>
        ) : hiding ? (
          <form className="review-reply-form" onSubmit={(e) => { e.preventDefault(); change.mutate(true) }}>
            <label className="field"><span>Почему скрываем (видно только команде Tish)</span>
              <input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="Тестовая оценка, мат, личные данные, жалоба клиники…" /></label>
            <div className="day-quick">
              {['Тестовая оценка', 'Поставлена по ошибке'].map((q) => (
                <button key={q} type="button" className="chip" onClick={() => setReason(q)}>{q}</button>
              ))}
            </div>
            <div className="actions">
              <button type="submit" className="btn danger" disabled={change.isPending}>{r.text ? 'Скрыть отзыв' : 'Скрыть оценку'}</button>
              <button type="button" className="btn ghost" onClick={() => setHiding(false)}>Отмена</button>
            </div>
          </form>
        ) : (
          <div className="review-tools">
            <button type="button" className="btn small ghost" onClick={() => setHiding(true)}>{r.text ? 'Скрыть…' : 'Скрыть оценку…'}</button>
            {rateTools && <RatingTools appointmentId={r.appointmentId} rating={r.rating} onDone={refresh} />}
          </div>
        )}
        {change.error && <p className="error" role="alert">{change.error.message}</p>}
      </div>
    </li>
  )
}
