import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type Schemas } from '../../api/client'
import type { CT } from '../cabinet/texts'
import { PaAction } from './ui'

type Payment = Schemas['PatientDocumentsPayment']

/** «Квитанция № 000123» — номером, как на бумажной; номера ещё нет — просто «Квитанция». */
const nameOf = (p: Payment, ct: CT) => (p.receiptNumber ? ct('docReceiptN', { n: String(p.receiptNumber).padStart(6, '0') }) : ct('docReceipt'))

function saveText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** Квитанция по приёму: кнопка и, раскрыта, — текст, как её присылает клиника. Состояние — у хозяина: кнопка стоит в ряду других. */
export function useReceipt(p: Payment | undefined, ct: CT) {
  const [open, setOpen] = useState(false)
  const receipt = useQuery({
    queryKey: ['patient-receipt', p?.appointmentId],
    queryFn: () => unwrap(api.GET('/api/patient/documents/receipts/{appointmentId}', { params: { path: { appointmentId: p!.appointmentId } } })),
    enabled: open && p != null,
  })
  if (!p) return { button: null, sheet: null }
  return {
    button: <PaAction icon="receipt" expanded={open} onClick={() => setOpen((o) => !o)}>{open ? ct('docHide') : nameOf(p, ct)}</PaAction>,
    sheet: open && (
      <div className="pa-receipt">
        {receipt.isPending ? <p className="pa-hint">{ct('loading')}</p>
          : receipt.isError ? <p className="error" role="alert">{ct('docError')}</p>
            : <>
              <pre className="pa-receipt-text" aria-label={ct('docReceipt')}>{receipt.data.text}</pre>
              <button type="button" className="link" onClick={() => saveText(`kvitanciya-${p.receiptNumber ?? p.appointmentId}.txt`, receipt.data.text ?? '')}>{ct('docSave')}</button>
            </>}
      </div>
    ),
  }
}
