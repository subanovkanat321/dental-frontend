import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { EmptyState } from '../layout/EmptyState'
import { Loading } from '../layout/Loading'
import { Select } from '../layout/Select'
import { useBlobUrl } from '../lib/useBlobUrl'
import { shortDate, somText } from '../lib/time'
import { OPINIONS_KEY } from './opinionCount'
import './opinions.css'

type Me = Schemas['BookingViewsMe']
type Request = Schemas['OpinionsClinicRequest']
type Kind = NonNullable<Request['kind']>

const KEY = OPINIONS_KEY

const OPINION_KINDS: Record<Kind, string> = {
  IMPLANT: '🔩 Имплант', CROWN: '👑 Коронка', BRACES: '😬 Брекеты', ROOT_CANAL: '🦷 Лечение каналов', EXTRACTION: '🦷 Удаление', OTHER: '💬 Другое',
}

/** null — ответили словами, без цены */
function priceText(o: { priceFromSom?: number | null; priceToSom?: number | null }): string | null {
  if (o.priceFromSom == null) return null
  return o.priceToSom != null && o.priceToSom !== o.priceFromSom ? `${somText(o.priceFromSom)} – ${somText(o.priceToSom)}` : `от ${somText(o.priceFromSom)}`
}

const STATE: Record<string, [string, string]> = {
  OPEN: ['Ждёт ответа', 'tone-wait'],
  CHOSEN_US: ['✅ Пациент выбрал вашу клинику', 'tone-ok'],
  CHOSEN_OTHER: ['Пациент выбрал другую клинику', ''],
  CLOSED: ['Запрос закрыт', ''],
}

/**
 * «Пациенты → Вопросы → Запросы города» (до 2026-12-30 — «Второе мнение»; бэклог 2026-11-30, п. 8, бэкенд — модуль opinion, `/api/clinic/opinions`): пациенты Tish
 * вашего города спрашивают клиники. Видно, что нужно, город и фото — без имени и телефона: их пациент покажет,
 * когда выберет клинику и запишется (запись придёт с каналом «💬 Запрос города»). Ответ — один на запрос:
 * словами или ценой от–до (хотя бы одно, V599), срок и врач — по желанию. Закрыт запрос или выбрана другая клиника — описание и фото больше не видны.
 */
export function OpinionsTab({ me }: { me: Me }) {
  const view = useQuery({ queryKey: KEY, queryFn: () => unwrap(api.GET('/api/clinic/opinions')) })
  const d = view.data
  return (
    <section className="opinions" aria-label="Запросы города">
      <p className="hint">
        Пациенты Tish спрашивают клиники города: что делать, сколько стоит, как долго. Имени и телефона здесь нет. Ответьте
        словами или ценой — пациент сравнит ответы и запишется.
      </p>
      {view.isPending && <Loading />}
      {view.error && <p className="error">{view.error.message}</p>}
      {d && !d.listed && <p className="hint" role="note">Клиника не показана в каталоге Tish — запросов пациентов здесь не будет.</p>}
      {d && d.listed && !d.accepts && <p className="hint" role="note">Приём запросов выключен: «Настройки → Привлечение пациентов → Приём запросов».</p>}
      {d && d.listed && d.accepts && !d.city && <p className="hint" role="note">Укажите город в «Клиника → О клинике» — запросы приходят по городу.</p>}
      {d && (d.requests?.length ?? 0) === 0 && d.listed && d.accepts && d.city && (
        <EmptyState compact title="Запросов пока нет">Новый запрос из города {d.city} придёт руководителю и регистратуре в бот.</EmptyState>
      )}
      {d && (d.requests?.length ?? 0) > 0 && (
        <ul className="opinion-list">
          {d.requests!.map((r) => <li key={r.id}><RequestCard r={r} me={me} canOffer={d.canOffer} /></li>)}
        </ul>
      )}
    </section>
  )
}

function RequestCard({ r, me, canOffer }: { r: Request; me: Me; canOffer: boolean }) {
  const [state, tone] = r.state === 'OPEN' && r.myOffer ? ['Вы ответили', ''] : STATE[r.state ?? 'OPEN'] ?? STATE.OPEN!
  const [answering, setAnswering] = useState(false)
  return (
    <article className="opinion-card" aria-label={`Запрос: ${OPINION_KINDS[r.kind!]}`}>
      <header className="opinion-card-head">
        <strong>{OPINION_KINDS[r.kind!]}</strong>
        <span className="hint">{r.city} · {r.createdAt ? shortDate(r.createdAt, true) : ''}</span>
        <span className={`status ${tone}`}>{state}</span>
      </header>
      {r.details && <p className="opinion-text">{r.details}</p>}
      {(r.photoIds?.length ?? 0) > 0 && (
        <div className="opinion-photos">{r.photoIds!.map((p, i) => <Photo key={p} requestId={r.id} photoId={p} n={i + 1} />)}</div>
      )}
      <p className="hint small">{r.offers ? `Ответили клиник: ${r.offers}` : 'Пока никто не ответил'}{r.state === 'OPEN' && r.expiresAt ? ` · открыт до ${shortDate(r.expiresAt)}` : ''}</p>
      {r.myOffer && (
        <div className="opinion-mine" aria-label="Ваш ответ">
          <strong>{['Ваш ответ', priceText(r.myOffer)].filter(Boolean).join(': ')}</strong>
          {(r.myOffer.duration || r.myOffer.doctorName) && (
            <span>{[r.myOffer.duration && `⏱ ${r.myOffer.duration}`, r.myOffer.doctorName && `🧑‍⚕️ ${r.myOffer.doctorName}`].filter(Boolean).join(' · ')}</span>
          )}
          {r.myOffer.comment && <span className="hint">{r.myOffer.comment}</span>}
        </div>
      )}
      {r.state === 'OPEN' && !r.myOffer && canOffer && (answering
        ? <OfferForm r={r} me={me} onDone={() => setAnswering(false)} />
        : <button type="button" className="btn primary" onClick={() => setAnswering(true)}>💬 Ответить</button>)}
    </article>
  )
}

/** Фото запроса — с сервера с правами клиники; нажатие — открыть крупно в новой вкладке. */
function Photo({ requestId, photoId, n }: { requestId: number; photoId: number; n: number }) {
  const blob = useBlobUrl(`/api/clinic/opinions/${requestId}/photos/${photoId}`)
  if (blob === 'error') return <span className="opinion-photo">⚠️</span>
  return (
    <a className="opinion-photo" href={blob?.url} target="_blank" rel="noreferrer" aria-label={`Фото ${n} — открыть крупно`}>
      {blob ? <img src={blob.url} alt={`Фото ${n}`} /> : '📷'}
    </a>
  )
}

function OfferForm({ r, me, onDone }: { r: Request; me: Me; onDone: () => void }) {
  const client = useQueryClient()
  const doctors = (me.doctors ?? []).filter((d) => d.active !== false)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [duration, setDuration] = useState('')
  const [doctorId, setDoctorId] = useState<number | null>(me.doctorId ?? null)
  const [comment, setComment] = useState('')
  const send = useMutation<Schemas['OpinionsClinicView'], ApiError>({
    mutationFn: () => unwrap(api.POST('/api/clinic/opinions/{id}/offer', {
      params: { path: { id: r.id } },
      body: { priceFromSom: Number(from) || undefined, priceToSom: to ? Number(to) : undefined, duration: duration.trim() || undefined, comment: comment.trim() || undefined,
        doctorId: doctorId ?? undefined },
    })),
    onSuccess: (now) => {
      client.setQueryData(KEY, now)
      void client.invalidateQueries({ queryKey: [...KEY, 'count'] })
      onDone()
    },
  })
  const empty = !comment.trim() && !from
  const error = send.error ? Object.values(send.error.fieldErrors)[0] ?? send.error.message : null
  return (
    <form className="opinion-form" aria-label="Ответ пациенту" onSubmit={(e) => { e.preventDefault(); send.mutate() }}>
      <label className="field"><span>Ответ пациенту</span><textarea rows={3} maxLength={1000} value={comment} placeholder="Что предлагаете, что входит, когда можно прийти"
        onChange={(e) => setComment(e.target.value)} /></label>
      <div className="opinion-prices">
        <label className="field"><span>Цена от, сом</span><input inputMode="numeric" value={from} placeholder="необязательно" onChange={(e) => setFrom(e.target.value.replace(/\D/g, ''))} /></label>
        <label className="field"><span>до, сом</span><input inputMode="numeric" value={to} placeholder="необязательно" onChange={(e) => setTo(e.target.value.replace(/\D/g, ''))} /></label>
      </div>
      <label className="field"><span>Срок лечения</span><input value={duration} maxLength={100} placeholder="необязательно: 2 визита, 3 месяца" onChange={(e) => setDuration(e.target.value)} /></label>
      {doctors.length > 0 && (
        <label className="field"><span>Врач</span>
          <Select aria-label="Врач" value={doctorId ?? ''} onChange={(e) => setDoctorId(e.target.value ? Number(e.target.value) : null)}>
            <option value="">Любой врач клиники</option>
            {doctors.map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
          </Select>
        </label>
      )}
      <p className="hint small">Напишите ответ или укажите цену. Ответ — один на запрос, изменить его потом нельзя. Пациенту придёт сообщение в бот.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="opinion-actions">
        <button type="submit" className="btn primary" disabled={send.isPending || empty}>Отправить ответ</button>
        <button type="button" className="btn" onClick={onDone}>Отмена</button>
      </div>
    </form>
  )
}
