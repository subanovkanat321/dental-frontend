import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { somText } from '../lib/time'
import { codeText, dateText } from '../print/gift'

type Certificate = Schemas['GiftCertificatesCertificate']
type Redeemed = Schemas['GiftCertificatesRedeemed']

/** «km7p 4xqa» → «KM7P4XQA»: как сервер (пробелы и дефисы не важны, регистр тоже). */
function clean(code: string): string {
  return code.replace(/[\s-]/g, '').toUpperCase()
}

/**
 * «🎁 Сертификат» — погасить подарочный сертификат с кодом (V465) в аванс пациента: ввести код → «Проверить» (сумма, от
 * кого, срок) → «Зачесть в аванс». Вся сумма переходит в аванс (в семье — общий), дальше приём оплачивают «С аванса», остаток
 * остаётся. Бесплатный (от клиники, V576) — не деньги: записывается за пациентом и вычитается из счёта, остаток ждёт следующего
 * приёма. Код — только в теле запроса, не в адресе; дважды не погасить — проверяет сервер.
 */
export function GiftRedeemForm({ patientId, onDone, onRedeemed }: {
  patientId: number
  onDone: () => void
  /** приняли код: проданный — сумма на авансе («С аванса»), free — сертификат клиники вычитается из счёта */
  onRedeemed?: (free: boolean) => void
}) {
  const client = useQueryClient()
  const [code, setCode] = useState('')
  const [found, setFound] = useState<Certificate | null>(null)
  const check = useMutation<Certificate, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/gift-certificates/check', { body: { code: clean(code) } })),
    onSuccess: setFound,
  })
  const redeem = useMutation<Redeemed, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patients/{patientId}/gift-certificate', { params: { path: { patientId } }, body: { code: clean(code) } })),
    onSuccess: (data) => {
      if (data.advance) client.setQueryData(['advance', patientId], data.advance)
      for (const k of ['advance', 'gift-certificates', 'family', 'families', 'timeline']) void client.invalidateQueries({ queryKey: [k] })
      onRedeemed?.(data.free)
      onDone()
    },
  })
  const ready = clean(code).length === 8
  const submit = () => {
    if (found?.status === 'ACTIVE') redeem.mutate()
    else check.mutate()
  }
  const error = redeem.error ?? check.error
  return (
    // Не <form>: стоит и внутри формы оплаты приёма (вложенные формы HTML запрещает) — Enter в поле жмёт кнопку сам
    <div className="form sub-form gift-redeem" role="group" aria-label="Погасить сертификат">
      <label className="field"><span>Код с листа сертификата</span>
        <input value={code} autoFocus autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={12} placeholder="KM7P-4XQA"
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            if (ready || found) submit()
          }}
          onChange={(e) => { setCode(e.target.value); setFound(null); check.reset(); redeem.reset() }} /></label>
      {found && (
        <p className={found.status === 'ACTIVE' ? 'tone-ok' : 'tone-bad'} role="status">
          {found.code ? codeText(found.code) : ''}: <b className="num">{somText(found.amountSom)}</b>
          {found.free ? ' · от клиники' : found.from ? ` · от ${found.from}` : ''}
          {found.free && found.status === 'ACTIVE' && found.leftSom != null && found.leftSom < found.amountSom ? ` · осталось ${somText(found.leftSom)}` : ''}
          {found.status === 'ACTIVE' ? (found.expiresOn ? ` · действует до ${dateText(found.expiresOn)}` : '')
            : found.status === 'REDEEMED' ? ' · уже погашен' : found.status === 'EXPIRED' ? ' · срок истёк' : ' · отменён'}
        </p>
      )}
      {found?.free && found.status === 'ACTIVE' && <p className="hint small">Подарок клиники: вычтется из счёта за приём. Что не вошло — останется на следующий.</p>}
      {error && <p className="error" role="alert">{error.fieldErrors.code ?? error.message}</p>}
      <div className="actions">
        {found?.status === 'ACTIVE'
          ? <button type="button" className="btn primary" disabled={redeem.isPending} onClick={submit}>
            {found.free ? (onRedeemed ? 'Вычесть из счёта' : 'Записать за пациентом') : `Зачесть ${somText(found.amountSom)} в аванс`}</button>
          : <button type="button" className="btn primary" disabled={check.isPending || !ready} onClick={submit}>Проверить</button>}
        <button type="button" className="btn ghost" onClick={onDone}>Отмена</button>
      </div>
    </div>
  )
}
