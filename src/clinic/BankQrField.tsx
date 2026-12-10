import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { Loading } from '../layout/Loading'

type Settings = Schemas['PayRequisitesBankQrSettings']

/**
 * «QR банка с суммой» (V400 бэкенда): ссылка из QR оплаты, который клиника (или врач на аренде кресла) получила в своём
 * банке. Tish впишет в неё сумму приёма — кнопка «📱 QR на оплату» в карточке. Загруженную картинку QR сервер читает
 * сам: если ссылка уже есть — сотруднику ничего делать не надо. Проверку по стандарту Нацбанка делает сервер (ошибка —
 * под полем).
 *
 * @param doctorId QR врача; нет — клиники (меняет только руководитель — компонент показывают только ему)
 */
export function BankQrField({ doctorId }: { doctorId?: number }) {
  const client = useQueryClient()
  const key = doctorId == null ? ['clinic-bank-qr'] : ['doctor-bank-qr', doctorId]
  const st = useQuery<Settings, ApiError>({
    queryKey: key,
    queryFn: () => doctorId == null ? unwrap(api.GET('/api/clinic/bank-qr'))
      : unwrap(api.GET('/api/doctors/{id}/pay/bank-qr', { params: { path: { id: doctorId } } })),
  })
  const [editing, setEditing] = useState(false)
  const [link, setLink] = useState('')
  const save = useMutation<Settings, ApiError, string>({
    mutationFn: (bankQr) => doctorId == null
      ? unwrap(api.PUT('/api/clinic/bank-qr', { body: { bankQr } }))
      : unwrap(api.PUT('/api/doctors/{id}/pay/bank-qr', { params: { path: { id: doctorId } }, body: { bankQr } })),
    onSuccess: (s) => {
      client.setQueryData(key, s)
      if (doctorId != null) void client.invalidateQueries({ queryKey: ['clinic-bank-qr'] })
      setEditing(false)
      setLink('')
    },
  })
  const paste = async () => {
    try {
      setLink((await navigator.clipboard.readText()).trim())
    } catch {
      // браузер не дал прочитать буфер — вставят сами (Ctrl+V)
    }
  }
  if (st.isPending) return <Loading />
  if (st.error) return <p className="error">{st.error.message}</p>
  const has = Boolean(st.data.link)
  return (
    <div className="bank-qr" role="group" aria-label="QR банка с суммой">
      <h3>📱 QR банка с суммой</h3>
      {has && !editing ? (
        <>
          <p className="tone-ok">✅ Добавлен{st.data.recipient || st.data.bankName ? `: ${[st.data.recipient, st.data.bankName].filter(Boolean).join(' · ')}` : ''}</p>
          <p className="hint small">В карточке приёма — «📱 QR на оплату»: пациент сканирует его в приложении любого банка, сумма приёма уже вписана.</p>
          <div className="actions">
            <button type="button" className="btn" onClick={() => { save.reset(); setEditing(true) }}>Заменить</button>
            <button type="button" className="btn ghost" disabled={save.isPending} onClick={() => save.mutate('')}>Убрать</button>
          </div>
        </>
      ) : (
        <form className="form" onSubmit={(e) => { e.preventDefault(); save.mutate(link) }}>
          <p className="hint small">Пациент сканирует QR в приложении любого банка — сумма приёма уже вписана, ошибиться нельзя. Нужна ссылка из QR
            вашего банка: в приложении банка откройте свой QR для приёма оплаты → «Поделиться» → скопируйте. Или наведите камеру
            телефона на печатный QR у кассы и скопируйте ссылку.</p>
          <label className="field"><span>Ссылка из QR банка</span>
            <textarea rows={3} maxLength={1000} spellCheck={false} autoComplete="off" placeholder="https://app.mbank.kg/qr/#000201…"
              value={link} onChange={(e) => { save.reset(); setLink(e.target.value) }} /></label>
          {save.error && <p className="error" role="alert">{save.error.fieldErrors.bankQr ?? save.error.message}</p>}
          <div className="actions">
            <button type="submit" className="btn primary" disabled={save.isPending || !link.trim()}>Сохранить QR</button>
            <button type="button" className="btn" onClick={() => void paste()}>📋 Вставить</button>
            {has && <button type="button" className="link" onClick={() => setEditing(false)}>Отмена</button>}
          </div>
        </form>
      )}
    </div>
  )
}
