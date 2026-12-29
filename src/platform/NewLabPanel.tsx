import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type ApiError } from '../api/client'
import { PhoneInput } from '../clinic/PhoneInput'
import { phoneFromInput } from '../clinic/phone'
import { LAB_CABINET } from '../lib/brand'
import { useClose } from '../lib/useClose'
import { LABS, type Lab } from './labs'

/**
 * «＋ Создать лабораторию»: для проверки — с вымышленным номером и готовым примером, чтобы посмотреть кабинет в работе и не
 * трогать настоящие; или настоящую — по номеру руководителя, он входит сам и находит название уже вписанным.
 */
export function NewLabPanel({ onClose, onOpen }: { onClose: () => void; onOpen: (phone: string) => void }) {
  const close = useClose(onClose)
  const client = useQueryClient()
  const [real, setReal] = useState(false)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [sample, setSample] = useState(true)
  const create = useMutation<Lab, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/platform/labs', { body: real ? { name, phone: phoneFromInput(phone) } : { name, sample } })),
    onSuccess: (lab) => {
      // В списке — сразу, чтобы карточка открылась; порядок и счётчики принесёт сервер
      client.setQueryData<Lab[]>(LABS, (rows) => [lab, ...(rows ?? [])])
      void client.invalidateQueries({ queryKey: LABS })
      onOpen(lab.phone)
    },
  })
  const edit = () => create.reset()
  const errors = create.error?.fieldErrors ?? {}
  const kind = (value: boolean, label: string) => (
    <button type="button" aria-pressed={real === value} onClick={() => { edit(); setReal(value) }}>{label}</button>
  )
  return (
    <aside className="panel" aria-label="Новая лаборатория">
      <header className="panel-head">
        <h2>Новая лаборатория</h2>
        <button type="button" className="btn ghost" aria-label="Закрыть" onClick={close}>✕</button>
      </header>
      <form className="form" aria-label="Создать лабораторию" onSubmit={(e) => { e.preventDefault(); create.mutate() }}>
        <div className="segments" role="group" aria-label="Какая лаборатория">{kind(false, 'Для проверки')}{kind(true, 'Настоящая')}</div>
        <p className="hint">{real
          ? `Руководитель сам войдёт на ${window.location.host}${LAB_CABINET} по этому номеру — Telegram подтвердит, что номер его.`
          : 'Номер будет вымышленный: сообщения никому не уйдут, а удалить её можно в любой момент.'}</p>
        <label className="field"><span>Название</span>
          <input value={name} required maxLength={80} autoFocus placeholder={real ? 'Дент-Арт' : 'Проба'} onChange={(e) => { edit(); setName(e.target.value) }} /></label>
        {errors.name && <p className="error">{errors.name}</p>}
        {real ? (
          <>
            <label className="field"><span>Номер руководителя</span>
              <PhoneInput label="Номер руководителя" value={phone} onChange={(v) => { edit(); setPhone(v) }} /></label>
            {errors.phone && <p className="error">{errors.phone}</p>}
          </>
        ) : (
          <label className="check"><input type="checkbox" checked={sample} onChange={(e) => setSample(e.target.checked)} /> Заполнить примером: прайс, техники, клиники и заказы</label>
        )}
        {create.error && !errors.name && !errors.phone && <p className="error" role="alert">{create.error.message}</p>}
        <button type="submit" className="btn primary" disabled={create.isPending || !name.trim() || (real && !phone.trim())}>Создать</button>
      </form>
    </aside>
  )
}
