import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../../api/client'
import { download } from '../../lib/download'
import { useBlobUrl } from '../../lib/useBlobUrl'
import { dateOf, somText } from '../../lib/time'
import { dateYear, type Lang } from '../i18n'
import type { CT } from './texts'

type Payment = Schemas['PatientDocumentsPayment']
type Contract = Schemas['PatientDocumentsContract']
type Prescription = Schemas['PatientDocumentsPrescription']
type Work = Schemas['PatientDocumentsWork']
type Img = Schemas['PatientDocumentsImage']

/**
 * «Оплаты и документы» в кабинете: оплаченные приёмы с квитанцией, подписанный договор и назначения врача (с согласием на лечение) — только
 * свои карточки пациента, во всех клиниках (сервер сам отбирает их по Telegram; id из ответа он только сверяет). Квитанция —
 * текстом, как её присылает клиника; скан договора — файлом, через тот же вход, что весь кабинет (в Telegram — подпись Mini
 * App, в браузере — cookie). Пусто — раздела нет.
 */
export function Documents({ t, lang }: { t: CT; lang: Lang }) {
  const docs = useQuery({ queryKey: ['patient-documents'], queryFn: () => unwrap(api.GET('/api/patient/documents')) })
  const payments = docs.data?.payments ?? []
  const contracts = docs.data?.contracts ?? []
  const prescriptions = docs.data?.prescriptions ?? []
  const works = docs.data?.works ?? []
  const images = docs.data?.images ?? []
  const [done, setDone] = useState(false)
  if (!payments.length && !contracts.length && !prescriptions.length && !works.length && !images.length && !done) return null
  return (
    <section className="cab-band" id="documents" aria-labelledby="cab-documents">
      <p className="cab-eyebrow">{t('docsEyebrow')}</p>
      <h2 id="cab-documents">{t('docsTitle')}</h2>
      <div className="cab-docs">
        {done && <p className="cab-small" role="status">{t('docWorkDone')}</p>}
        {works.map((w) => <WorkItem key={w.id} w={w} t={t} lang={lang} onDone={() => setDone(true)} />)}
        {images.map((f) => <ImageItem key={`img-${f.id}`} f={f} t={t} lang={lang} />)}
        {prescriptions.map((p) => <PrescriptionItem key={`rx-${p.appointmentId}`} p={p} t={t} lang={lang} />)}
        {contracts.map((c) => <ContractItem key={c.id} c={c} t={t} lang={lang} />)}
        {payments.map((p) => <PaymentItem key={p.appointmentId} p={p} t={t} lang={lang} />)}
      </div>
    </section>
  )
}

/**
 * Своё фото «до и после» на странице врача (V441 бэкенда) — сверху: пациент должен знать, что оно на сайте, и снять его
 * одной кнопкой. Снятое пропадает с сайта сразу, и клиника не может поставить его снова. Без подтверждения: снять — не
 * опасно, вернуть можно новым согласием в клинике.
 */
function WorkItem({ w, t, lang, onDone }: { w: Work; t: CT; lang: Lang; onDone: () => void }) {
  const client = useQueryClient()
  const off = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patient/documents/works/{id}/withdraw', { params: { path: { id: w.id! } } })),
    onSuccess: () => { onDone(); void client.invalidateQueries({ queryKey: ['patient-documents'] }) },
    // Уже снято (404) — тоже «снято»: обновим список
    onError: (e) => { if (e.status === 404) { onDone(); void client.invalidateQueries({ queryKey: ['patient-documents'] }) } },
  })
  return (
    <article className="cab-glass cab-doc cab-work">
      {w.thumbUrl ? <img className="cab-work-img" src={w.thumbUrl} alt="" loading="lazy" /> : <span className="cab-card-icon" aria-hidden="true">🦷</span>}
      <div className="cab-doc-body">
        <h3>{t('docWork')}</h3>
        <p className="cab-muted">{[w.publishedAt && dateYear(lang, dateOf(w.publishedAt)), w.clinicName].filter(Boolean).join(' · ')}</p>
        <p className="cab-small">{t('docWorkHint', { doctor: w.doctorName ?? '' })}</p>
        {off.isError && off.error.status !== 404 && <p className="cab-small" role="alert">{t('docError')}</p>}
      </div>
      <button type="button" className="cab-btn small" disabled={off.isPending} onClick={() => off.mutate()}>{t('docWorkOff')}</button>
    </article>
  )
}

/** Назначения врача после приёма (V369): что принимать, доза, как и сколько дней — как написал врач, только чтение. */
function PrescriptionItem({ p, t, lang }: { p: Prescription; t: CT; lang: Lang }) {
  return (
    <article className="cab-glass cab-doc">
      <span className="cab-card-icon" aria-hidden="true">💊</span>
      <div className="cab-doc-body">
        <h3>{t('docRx')}</h3>
        <p className="cab-muted">{[p.startAt && dateYear(lang, dateOf(p.startAt)), p.clinicName, p.doctorName].filter(Boolean).join(' · ')}</p>
        <ol className="cab-rx" aria-label={t('docRx')}>
          {(p.items ?? []).map((i, k) => (
            <li key={k}>
              <b>{[i.drug, i.dose].filter(Boolean).join(' ')}</b>
              {(i.how || i.days) && <span className="cab-small">{[i.how, i.days ? t('docRxDays', { n: i.days }) : null].filter(Boolean).join(' · ')}</span>}
            </li>
          ))}
        </ol>
        <p className="cab-small">{t('docRxHint')}</p>
      </div>
    </article>
  )
}

function ContractItem({ c, t, lang }: { c: Contract; t: CT; lang: Lang }) {
  const [failed, setFailed] = useState(false)
  const ext = c.scanType === 'application/pdf' ? 'pdf' : c.scanType === 'image/png' ? 'png' : 'jpg'
  return (
    <article className="cab-glass cab-doc">
      <span className="cab-card-icon" aria-hidden="true">📄</span>
      <div className="cab-doc-body">
        <h3>{c.title}</h3>
        <p className="cab-muted">{[c.clinicName, c.signedOn && t('docSigned', { date: dateYear(lang, c.signedOn) })].filter(Boolean).join(' · ')}</p>
        {!c.scanType && <p className="cab-small">{t('docPaper')}</p>}
        {failed && <p className="cab-small" role="alert">{t('docError')}</p>}
      </div>
      {c.scanType && (
        <button type="button" className="cab-btn small"
          onClick={() => { setFailed(false); download(`/api/patient/documents/contracts/${c.id}/scan`, `dogovor.${ext}`).catch(() => setFailed(true)) }}>
          {t('docDownload')}
        </button>
      )}
    </article>
  )
}

function PaymentItem({ p, t, lang }: { p: Payment; t: CT; lang: Lang }) {
  const [open, setOpen] = useState(false)
  const receipt = useQuery({
    queryKey: ['patient-receipt', p.appointmentId],
    queryFn: () => unwrap(api.GET('/api/patient/documents/receipts/{appointmentId}', { params: { path: { appointmentId: p.appointmentId } } })),
    enabled: open,
  })
  const saveText = (text: string) => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `kvitanciya-${p.receiptNumber ?? p.appointmentId}.txt`
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
  return (
    <article className="cab-glass cab-doc">
      <span className="cab-card-icon" aria-hidden="true">🧾</span>
      <div className="cab-doc-body">
        <h3>{p.serviceName || t('visit')}</h3>
        <p className="cab-muted">{[p.startAt && dateYear(lang, dateOf(p.startAt)), p.clinicName, p.doctorName].filter(Boolean).join(' · ')}</p>
        <p className="cab-doc-sum">
          <b>{t('docPaid', { sum: somText(p.paidSom) })}</b>
          {p.debtSom > 0 ? <span className="cab-doc-debt">{t('docDebt', { sum: somText(p.debtSom) })}</span> : <span className="cab-small">{t('docPaidFull')}</span>}
        </p>
        {open && (
          <div className="cab-receipt">
            {receipt.isPending ? <p className="cab-muted">{t('loading')}</p>
              : receipt.isError ? <p className="cab-small" role="alert">{t('docError')}</p>
                : <>
                  <pre className="cab-receipt-text" aria-label={t('docReceipt')}>{receipt.data.text}</pre>
                  <button type="button" className="cab-link" onClick={() => saveText(receipt.data.text ?? '')}>{t('docSave')}</button>
                </>}
          </div>
        )}
      </div>
      <button type="button" className="cab-btn small" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {open ? t('docHide') : p.receiptNumber ? t('docReceiptN', { n: String(p.receiptNumber).padStart(6, '0') }) : t('docReceipt')}
      </button>
    </article>
  )
}

/**
 * Снимок или документ, который врач показал в кабинете (V501 бэкенда): миниатюра (у PDF — значок), подпись, дата, клиника и
 * «Открыть». Файл — через тот же вход, что весь кабинет; в списке только то, что врач отметил «Показать пациенту».
 */
function ImageItem({ f, t, lang }: { f: Img; t: CT; lang: Lang }) {
  const [failed, setFailed] = useState(false)
  const thumb = useBlobUrl(f.pdf ? null : `/api/patient/documents/images/${f.id}?thumb=true`)
  const name = f.caption || t(`docImage${f.kind === 'XRAY' || f.kind === 'PHOTO' ? f.kind : 'OTHER'}`)
  const open = async () => {
    setFailed(false)
    try {
      await download(`/api/patient/documents/images/${f.id}`, f.pdf ? 'document.pdf' : 'image.jpg')
    }
    catch {
      setFailed(true)
    }
  }
  return (
    <article className="cab-glass cab-doc">
      {thumb && thumb !== 'error' ? <img className="cab-doc-thumb" src={thumb.url} alt="" width={56} height={56} />
        : <span className="cab-card-icon" aria-hidden="true">{f.pdf ? '📄' : '🩻'}</span>}
      <div className="cab-doc-body">
        <h3>{name}</h3>
        <p className="cab-muted">{[f.clinicName, f.takenOn && dateYear(lang, f.takenOn)].filter(Boolean).join(' · ')}</p>
        <p className="cab-small">{t('docImageHint')}</p>
        {failed && <p className="cab-small" role="alert">{t('docError')}</p>}
      </div>
      <button type="button" className="cab-btn small" onClick={() => void open()}>{t('docOpen')}</button>
    </article>
  )
}
