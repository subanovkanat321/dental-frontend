import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'

import { api, unwrap, type ApiError, type Schemas } from '../../api/client'
import { LineIcon, type LineIconName } from '../../layout/LineIcon'
import { download } from '../../lib/download'
import { dateOf, somText } from '../../lib/time'
import { useBlobUrl } from '../../lib/useBlobUrl'
import type { CT } from '../cabinet/texts'
import { dateYear, type Lang } from '../i18n'
import { useReceipt } from './Receipt'
import { PaAction, PaIcon } from './ui'

/** Документы по одному: оплата с квитанцией, назначения врача, снимок, договор, своё фото на сайте врача. */

type Common = { t: CT; lang: Lang }

/** Общий вид: значок или миниатюра, заголовок, «когда · где · кто», подробности и действия под ними. */
function Paper({ icon, title, facts, children, actions }: { icon: ReactNode; title: ReactNode; facts: (string | false | null | undefined)[]; children?: ReactNode; actions?: ReactNode }) {
  return (
    <li>
      <article className="pa-card pa-paper">
        {icon}
        <div className="pa-paper-body">
          <h3>{title}</h3>
          <p className="pa-hint">{facts.filter(Boolean).join(' · ')}</p>
          {children}
          {actions && <div className="pa-actions">{actions}</div>}
        </div>
      </article>
    </li>
  )
}

export function PaymentItem({ p, t, lang }: { p: Schemas['PatientDocumentsPayment'] } & Common) {
  const receipt = useReceipt(p, t)
  return (
    <Paper icon={<PaIcon icon="receipt" tone="papers" />} title={p.serviceName || t('visit')} facts={[p.startAt && dateYear(lang, dateOf(p.startAt)), p.clinicName, p.doctorName]} actions={receipt.button}>
      <p className="pa-visit-tags">
        <b className="num">{t('docPaid', { sum: somText(p.paidSom) })}</b>
        {p.debtSom > 0 ? <span className="pa-tag is-wait">{t('docDebt', { sum: somText(p.debtSom) })}</span> : <span className="pa-tag is-ok">{t('docPaidFull')}</span>}
      </p>
      {receipt.sheet}
    </Paper>
  )
}

/** Назначения врача после приёма (V369): что принимать, доза, как и сколько дней — как написал врач, только чтение. */
export function PrescriptionItem({ p, t, lang }: { p: Schemas['PatientDocumentsPrescription'] } & Common) {
  return (
    <Paper icon={<PaIcon icon="pill" tone="care" />} title={t('docRx')} facts={[p.startAt && dateYear(lang, dateOf(p.startAt)), p.clinicName, p.doctorName]}>
      <ol className="pa-rx" aria-label={t('docRx')}>
        {(p.items ?? []).map((i, k) => (
          <li key={k}>
            <b>{[i.drug, i.dose].filter(Boolean).join(' ')}</b>
            {(i.how || i.days) && <span className="pa-hint">{[i.how, i.days ? t('docRxDays', { n: i.days }) : null].filter(Boolean).join(' · ')}</span>}
          </li>
        ))}
      </ol>
      <p className="pa-hint">{t('docRxHint')}</p>
    </Paper>
  )
}

export function ContractItem({ c, t, lang }: { c: Schemas['PatientDocumentsContract'] } & Common) {
  const [failed, setFailed] = useState(false)
  const ext = c.scanType === 'application/pdf' ? 'pdf' : c.scanType === 'image/png' ? 'png' : 'jpg'
  const get = () => {
    setFailed(false)
    download(`/api/patient/documents/contracts/${c.id}/scan`, `dogovor.${ext}`).catch(() => setFailed(true))
  }
  return (
    <Paper icon={<PaIcon icon="signDoc" tone="profile" />} title={c.title} facts={[c.clinicName, c.signedOn && t('docSigned', { date: dateYear(lang, c.signedOn) })]}
      actions={c.scanType && <PaAction icon="download" onClick={get}>{t('docDownload')}</PaAction>}>
      {!c.scanType && <p className="pa-hint">{t('docPaper')}</p>}
      {failed && <p className="error" role="alert">{t('docError')}</p>}
    </Paper>
  )
}

/** Миниатюра снимка; картинки нет или она не открылась — значок, а не пустая рамка. */
function Thumb({ src, icon }: { src?: string | null; icon: LineIconName }) {
  const [broken, setBroken] = useState<string | null>(null)
  if (!src || broken === src) return <PaIcon icon={icon} tone="clinics" />
  return <img className="pa-thumb" src={src} alt="" loading="lazy" width={72} height={72} onError={() => setBroken(src)} />
}

/**
 * Снимок или документ, который врач показал пациенту (V501 бэкенда): миниатюра (у PDF — значок), подпись, дата, клиника и
 * «Открыть». Файл — через тот же вход, что всё приложение; в списке только то, что врач отметил «Показать пациенту».
 */
export function ImageItem({ f, t, lang }: { f: Schemas['PatientDocumentsImage'] } & Common) {
  const [failed, setFailed] = useState(false)
  const thumb = useBlobUrl(f.pdf ? null : `/api/patient/documents/images/${f.id}?thumb=true`)
  const open = () => {
    setFailed(false)
    download(`/api/patient/documents/images/${f.id}`, f.pdf ? 'document.pdf' : 'image.jpg').catch(() => setFailed(true))
  }
  return (
    <Paper icon={<Thumb src={thumb && thumb !== 'error' ? thumb.url : null} icon={f.pdf ? 'doc' : 'image'} />}
      title={f.caption || t(`docImage${f.kind === 'XRAY' || f.kind === 'PHOTO' ? f.kind : 'OTHER'}`)} facts={[f.clinicName, f.takenOn && dateYear(lang, f.takenOn)]}
      actions={<PaAction icon="external" onClick={open}>{t('docOpen')}</PaAction>}>
      <p className="pa-hint">{t('docImageHint')}</p>
      {failed && <p className="error" role="alert">{t('docError')}</p>}
    </Paper>
  )
}

/**
 * Своё фото «до и после» на странице врача (V441 бэкенда) — пациент должен знать, что оно на сайте, и снять его одной кнопкой.
 * Снятое пропадает с сайта сразу, и клиника не может поставить его снова. Без подтверждения: снять — не опасно, вернуть можно
 * новым согласием в клинике.
 */
export function WorkItem({ w, t, lang }: { w: Schemas['PatientDocumentsWork'] } & Common) {
  const client = useQueryClient()
  const off = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patient/documents/works/{id}/withdraw', { params: { path: { id: w.id! } } })),
  })
  // Уже снято (404) — тоже «снято»
  const done = off.isSuccess || off.error?.status === 404
  if (done) {
    return (
      <li>
        <article className="pa-card pa-paper">
          <PaIcon icon="check" tone="papers" />
          <div className="pa-paper-body">
            <p role="status"><strong>{t('docWorkDone')}</strong></p>
            <div className="pa-actions"><button type="button" className="link" onClick={() => void client.invalidateQueries({ queryKey: ['patient-documents'] })}>{t('docHide')}</button></div>
          </div>
        </article>
      </li>
    )
  }
  return (
    <Paper icon={<Thumb src={w.thumbUrl} icon="image" />}
      title={t('docWork')} facts={[w.publishedAt && dateYear(lang, dateOf(w.publishedAt)), w.clinicName]}
      actions={<button type="button" className="pa-action" disabled={off.isPending} onClick={() => off.mutate()}><LineIcon name="close" size={18} /><span>{t('docWorkOff')}</span></button>}>
      <p className="pa-hint">{t('docWorkHint', { doctor: w.doctorName ?? '' })}</p>
      {off.isError && <p className="error" role="alert">{t('docError')}</p>}
    </Paper>
  )
}
