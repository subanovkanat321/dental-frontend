import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { Loading } from '../layout/Loading'
import { readQrFromImage } from './readQr'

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
  // Подсказка под полем: буфер не прочитался, QR на фото не нашли или прочитали
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null)
  const [reading, setReading] = useState(false)
  const photo = useRef<HTMLInputElement>(null)
  const paste = async () => {
    setNote(null)
    try {
      const text = (await navigator.clipboard.readText()).trim()
      if (text) {
        save.reset()
        setLink(text)
      } else {
        setNote({ text: 'В буфере нет ссылки. Если банк дал картинку QR — нажмите «📷 Фото QR» и выберите её.', bad: true })
      }
    } catch {
      // Telegram и iPhone часто не дают странице читать буфер — вставят сами или возьмут картинку QR
      setNote({ text: 'Телефон не дал вставить кнопкой: нажмите на поле и удерживайте → «Вставить». Если банк дал картинку QR — «📷 Фото QR».', bad: true })
    }
  }
  const fromPhoto = async (file: File | undefined) => {
    if (!file) return
    setNote(null)
    setReading(true)
    try {
      const text = await readQrFromImage(file)
      if (text) {
        save.reset()
        setLink(text)
        setNote({ text: 'QR прочитан с картинки — проверьте и нажмите «Сохранить QR».', bad: false })
      } else {
        setNote({ text: 'На картинке не нашли QR. Сделайте скриншот, где QR крупно и целиком, и выберите его снова.', bad: true })
      }
    } catch {
      setNote({ text: 'Картинка не открылась. Выберите скриншот QR (JPEG или PNG).', bad: true })
    } finally {
      setReading(false)
      if (photo.current) photo.current.value = ''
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
            телефона на печатный QR у кассы и скопируйте ссылку. Банк дал картинку QR, а не ссылку — сохраните её (или сделайте
            скриншот) и нажмите «📷 Фото QR»: Tish прочитает ссылку сам, картинка никуда не отправляется.</p>
          <label className="field"><span>Ссылка из QR банка</span>
            <textarea rows={3} maxLength={1000} spellCheck={false} autoComplete="off" placeholder="https://app.mbank.kg/qr/#000201…"
              value={link} onChange={(e) => { save.reset(); setLink(e.target.value) }} /></label>
          {note && <p className={note.bad ? 'hint small tone-wait' : 'hint small tone-ok'} role="status">{note.text}</p>}
          {save.error && <p className="error" role="alert">{save.error.fieldErrors.bankQr ?? save.error.message}</p>}
          <div className="actions">
            <button type="submit" className="btn primary" disabled={save.isPending || !link.trim()}>Сохранить QR</button>
            <button type="button" className="btn" onClick={() => void paste()}>📋 Вставить</button>
            <button type="button" className="btn" disabled={reading} onClick={() => photo.current?.click()}>{reading ? 'Читаем QR…' : '📷 Фото QR'}</button>
            <input ref={photo} type="file" accept="image/*" hidden aria-label="Картинка QR из банка"
              onChange={(e) => void fromPhoto(e.target.files?.[0])} />
            {has && <button type="button" className="link" onClick={() => setEditing(false)}>Отмена</button>}
          </div>
        </form>
      )}
    </div>
  )
}
