import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLayoutEffect, useRef, useState } from 'react'

import { api, unwrap, type ApiError, type Schemas } from '../api/client'
import { EmptyState } from '../layout/EmptyState'
import { Loading, Spinner } from '../layout/Loading'
import { HeadTools, SubHelp } from '../layout/PageHead'
import { OneBanner } from '../layout/TodayTop'
import { Segments } from '../layout/Segments'
import { DoctorFilter } from '../layout/DoctorFilter'
import { doctorOptions } from '../layout/doctorOptions'
import { myDoctorDefault, seesAllMoney } from '../lib/roles'
import { shortDate } from '../lib/time'
import { CalmRow } from './CalmList'
import { doctorPreset } from './doctorPreset'
import { averageText, LONG_COMPLAINT, lowCount } from './ratings'
import { ReviewAsksChip, ReviewAsksDialog } from '../schedule/AskReview'
import { useReviewAsks } from '../schedule/reviewLinks'

type Me = Schemas['BookingViewsMe']
type Page = Schemas['RatingList']

const PERIODS: [string, string][] = [['30', '30 дней'], ['90', '90 дней'], ['365', 'Год']]

/** Подсказка пустого списка «Оценок»: как попросить оценку. */
export function AskForRatings() {
  return <>На следующий день после приёма бот спросит оценку у тех, кто записывался через бота. Пациентов без Telegram —
    «⭐ Попросить оценку» в карточке приёма.</>
}

/**
 * «💬 Попросить отзыв у N пациентов без Telegram ›» над оценками (2026-12-02, владелец: из «Расписания» — сюда; число — у
 * «Оценок» в меню). Кого — решает сервер (сегодня и вчера, без Telegram, врач — только свои). Нажать — список с WhatsApp.
 */
function ReviewAsks({ me, doctorId }: { me: Me; doctorId: number | null }) {
  const count = (useReviewAsks(true).data ?? []).filter((a) => doctorId == null || a.doctorId === doctorId).length
  const [open, setOpen] = useState(false)
  const doctorName = (id: number) => me.doctors?.find((d) => d.id === id)?.fullName ?? ''
  return (
    <>
      <ReviewAsksChip count={count} onOpen={() => setOpen(true)} />
      {open && <ReviewAsksDialog doctorName={doctorName} doctorId={doctorId} onClose={() => setOpen(false)} />}
    </>
  )
}

/**
 * Подсказка руководителю, пока в «О клинике» нет ни ссылки 2ГИС, ни Google: без них пациенту после хорошей оценки некуда
 * нажать «Оставить отзыв». Появляется только после первой оценки 4–5 ★ — в тот момент, когда это уже нужно.
 */
function ReviewLinkHint({ happy }: { happy: boolean }) {
  const clinic = useQuery({ queryKey: ['clinic'], queryFn: () => unwrap(api.GET('/api/clinic')), enabled: happy, retry: false })
  if (!happy || !clinic.data || clinic.data.mapUrl || clinic.data.googleReviewUrl) return null
  return <OneBanner banners={[{ id: 'review-link', icon: '⭐', title: 'Добавьте ссылку 2ГИС',
    text: 'Пациент после хорошей оценки сможет оставить отзыв.', href: '#/clinic/about', cta: 'Добавить' }]} />
}

/**
 * «Пациенты → Оценки»: кто какую оценку поставил после приёма, новые сверху. Сверху — сводка за период (средняя, сколько,
 * сколько 1–3 ★); фильтры — период, врач (руководителю) и «Только 1–3 ★»; по 50 — «Показать ещё». Чьи оценки видно,
 * решает сервер (руководитель и регистратура — всех, ассистент — своих врачей, врач — свои). Строка открывает приём.
 */
export function RatingsTab({ me, onOpenAppointment, onOpenPatient }: {
  me: Me
  onOpenAppointment?: (appointmentId: number) => void
  onOpenPatient: (patientId: number) => void
}) {
  const [days, setDays] = useState('90')
  const [low, setLow] = useState(false)
  // Выбор врача — у руководителя, который видит всех врачей (остальным сервер и так отдаёт только их приёмы)
  const doctors = seesAllMoney(me) ? (me.doctors ?? []).filter((d) => d.active !== false) : []
  // Открыли карточкой «можно попросить оценку» при выбранном враче — с ним (doctorPreset)
  const [doctorId, setDoctorId] = useState<number | null>(() => {
    const preset = doctorPreset()
    return preset != null && doctors.some((d) => d.id === preset) ? preset : myDoctorDefault(me, doctors.map((d) => d.id))
  })
  const list = useInfiniteQuery<Page, ApiError>({
    queryKey: ['ratings', 'list', days, doctorId, low],
    queryFn: ({ pageParam }) => unwrap(api.GET('/api/appointments/ratings/list', {
      params: { query: { days: Number(days), doctorId: doctorId ?? undefined, low, page: pageParam as number } },
    })),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.more ? pages.length : undefined),
    // Сменили фильтр — прежний список на экране, пока грузится новый
    placeholderData: keepPreviousData,
  })
  const summary = list.data?.pages[0]?.summary
  const rows = list.data?.pages.flatMap((p) => p.items ?? []) ?? []
  const open = (r: Schemas['RatingRow']) => (onOpenAppointment ? onOpenAppointment(r.appointmentId) : onOpenPatient(r.patientId))

  return (
    <div className="calm-stack ratings">
      {me.admin && <ReviewLinkHint happy={rows.some((r) => r.rating >= 4)} />}
      <SubHelp title="Оценки">Оценки пациентов после приёма: из бота и по ссылке из WhatsApp. «Только 1–3 ★» — жалобы, на которые стоит
        ответить: позвоните пациенту. Нажмите на строку — откроется приём. Отзыв словами пациент может разрешить показать на странице
        клиники в Tish («🌐 На сайте») — ответьте на него: ответ виден под отзывом. Удалить отзыв клиника не может — если в нём мат или
        неправда, напишите в поддержку Tish.</SubHelp>
      <ReviewAsks me={me} doctorId={doctorId} />
      <HeadTools>
        <Segments label="Период" value={days} onChange={setDays} options={PERIODS.map(([value, label]) => ({ value, label }))} />
        {doctors.length > 1 && (
          <DoctorFilter label="Врач" value={doctorId} onChange={setDoctorId} options={doctorOptions(doctors, { me })} />
        )}
        <label className="check"><input type="checkbox" checked={low} onChange={(e) => setLow(e.target.checked)} /> Только 1–3 ★</label>
      </HeadTools>
      {list.error && <p className="error" role="alert">{list.error.message}</p>}
      {list.isPending ? <Loading /> : summary && !summary.count ? (
        <EmptyState fill title="Оценок пока нет"><AskForRatings /></EmptyState>
      ) : (
        <>
          {summary && (
            <section className="card-block rating-summary" aria-label="Сводка оценок">
              <p className="total"><span aria-label="Средняя оценка">{averageText(summary)}</span><span className="hint small"> из 5</span></p>
              <p className="rating-counts">
                <span>Оценок: <b className="num">{summary.count}</b></span>
                <span className={lowCount(summary) ? 'tone-bad' : undefined}>С жалобой (1–3 ★): <b className="num">{lowCount(summary)}</b></span>
                {summary.fromPage > 0 && <span className="hint">по ссылке: <span className="num">{summary.fromPage}</span></span>}
              </p>
            </section>
          )}
          {!rows.length ? <EmptyState title="Жалоб за этот период нет">Все оценки — 4 и 5 ★.</EmptyState> : (
            <ul className="calm-list" aria-label="Оценки пациентов">
              {rows.map((r) => (
                <CalmRow key={r.appointmentId} open={() => open(r)} name={r.patientName}
                  sub={[r.startAt ? shortDate(r.startAt) : null, r.doctorName, r.via === 'PAGE' ? 'по ссылке' : 'в боте'].filter(Boolean).join(' · ')}
                  meta={<Stars rating={r.rating} />}>
                  {r.comment && <Complaint text={r.comment} good={r.rating >= 4} />}
                  {r.comment && <ReviewReply row={r} />}
                </CalmRow>
              ))}
            </ul>
          )}
          {list.hasNextPage && (
            <button type="button" className="btn" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
              {list.isFetchingNextPage ? <><Spinner />Загрузка…</> : 'Показать ещё'}</button>
          )}
        </>
      )}
    </div>
  )
}

function Stars({ rating }: { rating: number }) {
  return (
    <span className={`rating-stars${rating <= 3 ? ' low' : ''}`} aria-label={`Оценка ${rating} из 5`}>
      {'★'.repeat(rating)}<span className="rating-off">{'★'.repeat(5 - rating)}</span>
    </span>
  )
}

/**
 * Что пациент написал после 1–3 ★: не помещается в две строки — свёрнуто, нажатие раскрывает (и сворачивает).
 * Помещается ли — меряем в браузере (на широком экране длинный текст бывает в одну строку — тогда без «полностью»);
 * где мерить нечем (тесты, jsdom) — по длине текста.
 */
function Complaint({ text, good = false }: { text: string; good?: boolean }) {
  const [open, setOpen] = useState(false)
  const [long, setLong] = useState(text.length > LONG_COMPLAINT)
  const box = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const el = box.current
    if (open || !el || !el.clientHeight) return
    const measure = () => setLong(el.scrollHeight > el.clientHeight + 1)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [open, text, long])
  const body = <span ref={box} className="rating-complaint-text">{text}</span>
  const tone = good ? ' good' : ''
  if (!long && !open) return <p className={`rating-complaint${tone}`}>{body}</p>
  return (
    <button type="button" className={`rating-complaint${tone} long${open ? ' open' : ''}`} aria-expanded={open}
      title={open ? 'Свернуть' : 'Показать полностью'} onClick={() => setOpen(!open)}>
      {body}
      <span className="link">{open ? 'свернуть' : 'полностью'}</span>
    </button>
  )
}

/**
 * Под отзывом словами: где он виден (на странице клиники в Tish — если пациент разрешил; скрыт платформой) и ответ
 * клиники — «Ответить» / «Изменить ответ». Ответ публичный: виден под отзывом на сайте, если отзыв опубликован.
 */
function ReviewReply({ row }: { row: Schemas['RatingRow'] }) {
  const client = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(row.reply ?? '')
  const save = useMutation<unknown, ApiError, string>({
    mutationFn: (value) => unwrap(api.PUT('/api/appointments/{id}/review-reply', {
      params: { path: { id: row.appointmentId } }, body: { text: value },
    })),
    onSuccess: () => {
      setEditing(false)
      void client.invalidateQueries({ queryKey: ['ratings', 'list'] })
    },
  })
  const where = row.hidden ? <span className="tone-bad">Скрыт платформой Tish — на сайте не виден</span>
    : row.published ? <span className="tone-ok">🌐 На сайте — на странице клиники в Tish</span>
      : <span className="hint">🔒 Только клинике — пациент не разрешил показывать</span>
  return (
    <div className="review-reply" data-row-skip>
      <p className="small">{where}</p>
      {row.reply && !editing && (
        <div className="review-reply-text">
          <p className="hint small">Ответ клиники{row.repliedAt ? ` · ${shortDate(row.repliedAt)}` : ''}</p>
          <p>{row.reply}</p>
        </div>
      )}
      {editing ? (
        <form className="review-reply-form" onSubmit={(e) => { e.preventDefault(); save.mutate(text) }}>
          <label className="field"><span>Ответ клиники{row.published ? ' — виден на сайте под отзывом' : ''}</span>
            <textarea rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)}
              placeholder="Спасибо за отзыв! Будем рады видеть вас снова." /></label>
          <div className="actions">
            <button type="submit" className="btn primary" disabled={save.isPending || (!text.trim() && !row.reply)}>
              {save.isPending ? <><Spinner />Сохраняем…</> : 'Сохранить ответ'}</button>
            <button type="button" className="btn ghost" onClick={() => { setEditing(false); setText(row.reply ?? '') }}>Отмена</button>
            {row.reply && <button type="button" className="btn ghost tone-bad" disabled={save.isPending} onClick={() => save.mutate('')}>Убрать ответ</button>}
          </div>
          {save.error && <p className="error" role="alert">{save.error.message}</p>}
        </form>
      ) : (
        <button type="button" className="btn small" onClick={() => setEditing(true)}>{row.reply ? 'Изменить ответ' : 'Ответить'}</button>
      )}
    </div>
  )
}
