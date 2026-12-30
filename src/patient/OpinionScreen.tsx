import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'

import { api, ApiError, unwrap, upload, type Schemas } from '../api/client'
import { Loading } from '../layout/Loading'
import { LineIcon } from '../layout/LineIcon'
import { haptic } from '../lib/telegram'
import { useBlobUrl } from '../lib/useBlobUrl'
import { dateOf } from '../lib/time'
import { resizePhoto } from '../medical/thumb'
import { PaHead } from './app/ui'
import { dateYear, type Lang, type T } from './i18n'
import { PriceChecklist } from '../lib/PriceChecklist'
import { checklistForOpinion } from '../lib/priceChecklistKind'

type Request = Schemas['OpinionsMyRequest']
type Offer = Schemas['OpinionsOffer']
type Kind = NonNullable<Request['kind']>

const KINDS: Kind[] = ['IMPLANT', 'CROWN', 'BRACES', 'ROOT_CANAL', 'EXTRACTION', 'OTHER']

const MAX_PHOTOS = 3

const KEY = ['patient-opinions']

const som = (n: number) => new Intl.NumberFormat('ru-RU').format(n)

export type OpinionActions = {
  /** «Записаться» по предложению: сервер выбирает клинику, дальше — мастер записи к этому врачу */
  choose: (offerId: number) => Promise<void>
  errorText: (e: unknown) => string
}

/** «45 000 – 60 000 сом» или «от 45 000 сом»; null — клиника ответила словами, без цены. */
function offerPrice(t: T, o: { priceFromSom?: number | null; priceToSom?: number | null }): string | null {
  if (o.priceFromSom == null) return null
  return o.priceToSom != null && o.priceToSom !== o.priceFromSom
    ? t('opRange', { from: som(o.priceFromSom), to: som(o.priceToSom) })
    : o.priceToSom === o.priceFromSom ? t('opPrice', { price: som(o.priceFromSom) }) : t('opFrom', { from: som(o.priceFromSom) })
}

/**
 * «Спросить клиники города» (бэклог 2026-11-30, п. 8, бэкенд — модуль opinion): новый запрос — что нужно,
 * подробности, город, до 3 фото (сжимаем здесь до JPEG 1600 px, сервер пересожмёт ещё раз и уберёт EXIF) и явное
 * согласие; ниже — свои запросы с предложениями клиник (дешёвые первыми) и «Записаться». Ничего не хранит в браузере:
 * описание и фото — медданные, только на сервер.
 */
export function OpinionScreen({ t, lang, actions }: { t: T; lang: Lang; actions: OpinionActions }) {
  const view = useQuery({ queryKey: KEY, queryFn: () => unwrap(api.GET('/api/patient/opinions')) })
  const d = view.data
  const requests = d?.requests ?? []
  const open = requests.filter((r) => r.status === 'OPEN').length
  const canCreate = d != null && open < d.maxOpen
  const [creating, setCreating] = useState<boolean | null>(null)
  const [notice, setNotice] = useState('')
  const showForm = canCreate && (creating ?? requests.length === 0)
  return (
    <section className="screen pa-page pa-narrow opinion">
      <PaHead title={t('opTitle')} sub={t('opSub')} />
      {notice && <p className="pa-banner is-ok" role="status"><LineIcon name="check" size={18} /><span>{notice}</span></p>}
      {view.isPending && <Loading text={t('loading')} offlineText={t('offlineWait')} />}
      {view.error && <p className="error" role="alert">{actions.errorText(view.error)}</p>}
      {d && !canCreate && <p className="hint" role="note">{t('opLimit', { n: d.maxOpen })}</p>}
      {d && canCreate && !showForm && (
        <button type="button" className="btn primary" onClick={() => { setCreating(true); setNotice('') }}><LineIcon name="plus" size={18} />{t('opNew')}</button>
      )}
      {d && showForm && <NewRequest t={t} cities={d.cities ?? []} errorText={actions.errorText}
        onCancel={requests.length ? () => setCreating(false) : undefined}
        onSent={() => { setCreating(false); setNotice(t('opSent')) }} />}
      {requests.length > 0 && (
        <>
          <h2>{t('opMine')}</h2>
          <ul className="smile-list">
            {requests.map((r) => <li key={r.id}><RequestCard r={r} t={t} lang={lang} actions={actions} /></li>)}
          </ul>
        </>
      )}
      {d && <p className="pa-hint pa-with-ico"><LineIcon name="shield" size={16} />{t('opPrivate')}</p>}
    </section>
  )
}

/** Новый запрос: тип, подробности, город, фото, согласие. Без согласия кнопка не отправляет — подсказка. */
function NewRequest({ t, cities, errorText, onCancel, onSent }: {
  t: T; cities: string[]; errorText: (e: unknown) => string; onCancel?: () => void; onSent: () => void
}) {
  const client = useQueryClient()
  const [kind, setKind] = useState<Kind | null>(null)
  const [details, setDetails] = useState('')
  const [city, setCity] = useState(cities.length === 1 ? cities[0]! : '')
  const [photos, setPhotos] = useState<File[]>([])
  const [consent, setConsent] = useState(false)
  const [problem, setProblem] = useState('')
  const send = useMutation<Request, ApiError>({
    mutationFn: async () => {
      const form = new FormData()
      form.append('kind', kind!)
      if (details.trim()) form.append('details', details.trim())
      form.append('city', city)
      form.append('consent', 'true')
      for (const p of photos) {
        // Фото с телефона в 12 Мп — ~5 МБ; после сжатия — ~0,3 МБ: быстрее по мобильной сети
        const small = await resizePhoto(p, 1600, 0.85).catch(() => p)
        form.append('photos', small, 'photo.jpg')
      }
      return upload<Request>('/api/patient/opinions', form)
    },
    onSuccess: () => {
      haptic('success')
      void client.invalidateQueries({ queryKey: KEY })
      onSent()
    },
    onError: () => haptic('error'),
  })
  const submit = () => {
    setProblem('')
    if (!kind) return setProblem(t('opKind'))
    if (kind === 'OTHER' && !details.trim()) return setProblem(t('opDetailsNeed'))
    if (!city) return setProblem(t('opCity'))
    if (!consent) return setProblem(t('opNeedConsent'))
    send.mutate()
  }
  const add = (files: FileList | null) => {
    const list = [...photos, ...Array.from(files ?? []).filter((f) => f.type.startsWith('image/'))]
    if (list.length > MAX_PHOTOS) setProblem(t('opPhotosMax'))
    setPhotos(list.slice(0, MAX_PHOTOS))
  }
  const error = problem || (send.error ? Object.values(send.error.fieldErrors)[0] ?? errorText(send.error) : '')
  return (
    <form className="booking-card opinion-form" aria-label={t('opNew')} onSubmit={(e) => { e.preventDefault(); submit() }}>
      <fieldset className="opinion-kinds">
        <legend>{t('opKind')}</legend>
        <div className="city-chips" role="group" aria-label={t('opKind')}>
          {KINDS.map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{t(`opKIND_${k}`)}</button>
          ))}
        </div>
      </fieldset>
      <label className="field">
        <span>{t('opDetails')}</span>
        <textarea rows={3} maxLength={1000} value={details} placeholder={t('opDetailsHint')} onChange={(e) => setDetails(e.target.value)} />
      </label>
      {cities.length > 0 && (
        <fieldset>
          <legend>{t('opCity')}</legend>
          <div className="city-chips" role="group" aria-label={t('opCity')}>
            {cities.map((c) => <button key={c} type="button" aria-pressed={city === c} onClick={() => setCity(c)}>{c}</button>)}
          </div>
        </fieldset>
      )}
      <fieldset>
        <legend>{t('opPhotos')}</legend>
        <div className="opinion-photos">
          {photos.map((p, i) => <PickedPhoto key={`${p.name}-${i}`} file={p} label={t('opPhotoRemove', { n: i + 1 })}
            onRemove={() => setPhotos(photos.filter((_, j) => j !== i))} />)}
          {photos.length < MAX_PHOTOS && (
            <label className="btn opinion-add">
              <LineIcon name="image" size={18} />{t('opPhotosAdd')}
              <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { add(e.target.files); e.target.value = '' }} />
            </label>
          )}
        </div>
      </fieldset>
      <label className="consent">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span><strong>{t('opConsent')}</strong><br /><span className="hint">{t('opConsentHint')}</span></span>
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="submit" className="btn primary" disabled={send.isPending}>{t('opSend')}</button>
      {onCancel && <button type="button" className="btn" onClick={onCancel}>{t('opCancel')}</button>}
    </form>
  )
}

/** Выбранное фото до отправки — превью из файла (в браузере, никуда не сохраняется). */
function PickedPhoto({ file, label, onRemove }: { file: File; label: string; onRemove: () => void }) {
  const url = useMemo(() => URL.createObjectURL(file), [file])
  useEffect(() => () => URL.revokeObjectURL(url), [url])
  return (
    <span className="opinion-photo">
      <img src={url} alt="" width={72} height={72} />
      <button type="button" className="opinion-photo-remove" aria-label={label} onClick={onRemove}>×</button>
    </span>
  )
}

/** Фото отправленного запроса — с сервера, с подписью initData. */
function SentPhoto({ requestId, photoId, alt }: { requestId: number; photoId: number; alt: string }) {
  const blob = useBlobUrl(`/api/patient/opinions/${requestId}/photos/${photoId}`)
  return (
    <span className="opinion-photo">
      {blob && blob !== 'error' ? <img src={blob.url} alt={alt} width={72} height={72} /> : <span className="opinion-photo-empty" aria-hidden="true"><LineIcon name="image" size={22} /></span>}
    </span>
  )
}

function statusText(t: T, lang: Lang, r: Request): string {
  if (r.status === 'OPEN') return r.expiresAt ? t('opOpenUntil', { date: dateYear(lang, dateOf(r.expiresAt)) }) : ''
  if (r.status === 'CHOSEN') return t('opChoseState')
  return r.status === 'EXPIRED' ? t('opExpired') : t('opClosed')
}

/** Свой запрос: что нужно, фото, предложения клиник и «Записаться»; открытый можно закрыть. */
function RequestCard({ r, t, lang, actions }: { r: Request; t: T; lang: Lang; actions: OpinionActions }) {
  const client = useQueryClient()
  const close = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patient/opinions/{id}/close', { params: { path: { id: r.id } } })),
    onSuccess: () => void client.invalidateQueries({ queryKey: KEY }),
  })
  // «Точно закрыть?» — второе нажатие в течение 5 секунд, как отмена записи
  const [sure, setSure] = useState(false)
  useEffect(() => {
    if (!sure) return
    const timer = setTimeout(() => setSure(false), 5000)
    return () => clearTimeout(timer)
  }, [sure])
  const choose = useMutation<void, unknown, number>({ mutationFn: (id) => actions.choose(id), onError: () => haptic('error') })
  const offers = r.offers ?? []
  const open = r.status === 'OPEN'
  return (
    <div className="booking-card opinion-request">
      <p className="big">{t(`opKIND_${r.kind}`)} · {r.city}</p>
      <span className={open ? 'status tone-wait' : r.status === 'CHOSEN' ? 'status tone-ok' : 'hint'}>{statusText(t, lang, r)}</span>
      {r.details && <p className="opinion-details">{r.details}</p>}
      {(r.photoIds?.length ?? 0) > 0 && (
        <div className="opinion-photos">
          {r.photoIds!.map((p, i) => <SentPhoto key={p} requestId={r.id} photoId={p} alt={t('opPhoto', { n: i + 1 })} />)}
        </div>
      )}
      {offers.length === 0 && open && <p className="hint">{t('opWaiting')}</p>}
      {offers.length > 0 && (
        <>
          <h3>{t('opOffers')}</h3>
          <ul className="opinion-offers">
            {offers.map((o) => <OfferCard key={o.id} o={o} t={t} canBook={open || o.chosen} busy={choose.isPending}
              onBook={() => choose.mutate(o.id)} />)}
          </ul>
          {/* Что уточнить у клиник, прежде чем сравнивать цены предложений (olio.kg, п. 3) */}
          <PriceChecklist kind={checklistForOpinion(r.kind ?? 'OTHER')} lang={lang} className="opinion-checklist" />
        </>
      )}
      {choose.error != null && <p className="error" role="alert">{actions.errorText(choose.error)}</p>}
      {close.error && <p className="error" role="alert">{actions.errorText(close.error)}</p>}
      {open && (
        <button type="button" className={sure ? 'btn danger' : 'btn'} disabled={close.isPending}
          onClick={() => (sure ? close.mutate() : setSure(true))}>{sure ? t('opCloseAsk') : t('opClose')}</button>
      )}
    </div>
  )
}

function OfferCard({ o, t, canBook, busy, onBook }: { o: Offer; t: T; canBook: boolean; busy: boolean; onBook: () => void }) {
  return (
    <li className={o.chosen ? 'opinion-offer chosen' : 'opinion-offer'}>
      <p className="opinion-offer-head"><strong>{o.clinicName}</strong> <strong className="num">{offerPrice(t, o)}</strong></p>
      {o.duration && <p className="hint">{t('opDuration', { d: o.duration })}</p>}
      {o.doctorName && <p className="hint">{t('opDoctor', { name: o.doctorName })}</p>}
      {o.address && <p className="hint">{o.address}</p>}
      {o.comment && <p className="opinion-details">{o.comment}</p>}
      {o.chosen && <p className="pa-status is-ok"><LineIcon name="check" size={14} />{t('opChosen')}</p>}
      {canBook && (
        <button type="button" className={o.chosen ? 'btn' : 'btn primary'} disabled={busy}
          aria-label={`${t('opBook')}: ${o.clinicName}`} onClick={onBook}><LineIcon name="calendar" size={18} />{t('opBook')}</button>
      )}
    </li>
  )
}
