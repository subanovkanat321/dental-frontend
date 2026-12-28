import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, upload, type ApiError } from '../../api/client'
import { LineIcon } from '../../layout/LineIcon'
import { haptic } from '../../lib/telegram'
import { somNumber } from '../../lib/time'
import { useBlobUrl } from '../../lib/useBlobUrl'
import { errorText, patchBooking, type Booking, type Ctx, type Me } from './model'
import { PaCard } from './ui'

/** Предоплата, которую просит клиника: сумма, QR и «как перевести», «Я оплатил(а)» с чеком по желанию. */
export function Deposit({ ctx, b }: { ctx: Ctx; b: Booking }) {
  const { t } = ctx
  const client = useQueryClient()
  const sum = somNumber(b.depositSom ?? 0)
  const asked = b.depositStatus !== 'RECEIVED' && b.depositStatus !== 'REPORTED'
  const info = useQuery({
    queryKey: ['patient-deposit', b.id],
    queryFn: () => unwrap(api.GET('/api/patient/deposit', { params: { query: { appointmentId: b.id } } })),
    enabled: asked,
  })
  const qr = useBlobUrl(asked && info.data?.hasQr ? '/api/patient/deposit/qr' : null)
  const [file, setFile] = useState<File | null>(null)
  const paid = useMutation<unknown, ApiError>({
    mutationFn: () => {
      const body = new FormData()
      if (file) body.append('file', file)
      return upload(`/api/patient/deposit/report?appointmentId=${b.id}`, body)
    },
    onSuccess: () => {
      haptic('success')
      client.setQueryData<Me>(['me'], (old) => (old ? patchBooking(old, b.id, (x) => ({ ...x, depositStatus: 'REPORTED' })) : old))
    },
  })
  if (b.depositStatus === 'RECEIVED') return <p className="pa-banner is-ok"><LineIcon name="check" size={18} />{t('depositReceived', { sum })}</p>
  if (b.depositStatus === 'REPORTED') return <p className="pa-banner is-wait"><LineIcon name="hourglass" size={18} />{t('depositReported', { sum })}</p>
  return (
    <PaCard title={t('depositAsk', { sum })} icon="card" tone="wait" hint={t('depositWhy')} className="pa-deposit">
      {info.data?.details && <p className="deposit-details">{info.data.details}</p>}
      {qr && qr !== 'error' && <img className="pay-qr" src={qr.url} alt="QR" />}
      <label className="btn pa-file"><LineIcon name="image" size={18} />{file ? file.name : t('depositReceipt')}
        <input type="file" className="sr-only" accept="application/pdf,image/jpeg,image/png" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
      {paid.error && <p className="error" role="alert">{errorText(t, paid.error, ctx.me.clinicContact)}</p>}
      <button type="button" className="btn primary" disabled={paid.isPending} onClick={() => paid.mutate()}><LineIcon name="check" size={18} />{t('depositPaid')}</button>
    </PaCard>
  )
}
