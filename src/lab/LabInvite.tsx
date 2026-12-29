import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { api, unwrap } from '../api/client'
import { labCalled } from '../lib/clinicName'
import { dropLabInvite, labInvite } from '../lib/labInvite'
import { getJson } from '../site/web'
import { LAB } from './api'

/**
 * «Ваша лаборатория уже в Tish — добавить?»: человек пришёл со страницы своей лаборатории (lib/labInvite), зарегистрировал клинику или
 * вошёл. Сам список не меняем — вдруг на этом компьютере работает другая клиника.
 */
export function LabInvite() {
  const [from, setFrom] = useState(() => labInvite())
  const [lab, setLab] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  const client = useQueryClient()
  useEffect(() => {
    if (!from) return
    const name = from.code ? getJson<{ name: string }>(`/web/labs/${from.code}`).then((r) => ({ ...r, name: r.data?.name }))
      : getJson<{ labName: string }>(`/web/l/client/${from.token}`).then((r) => ({ ...r, name: r.data?.labName }))
    void name.then((r) => {
      if (r.name) setLab(r.name)
      else if (r.status === 404) dropLabInvite()
    })
  }, [from])
  const close = () => {
    dropLabInvite()
    setFrom(null)
    setDone(null)
  }
  if (!from || (!lab && !done)) return null
  const add = async () => {
    setBusy(true)
    setError(false)
    try {
      const joined = await unwrap(api.POST('/api/labs/invite', { body: from }))
      dropLabInvite()
      setDone(joined.name)
      void client.invalidateQueries({ queryKey: LAB })
    } catch {
      setError(true)
    }
    setBusy(false)
  }
  return (
    <div className="notices" role="status">
      <div className="notice tone-info">
        <span className="notice-ico" aria-hidden="true">🦷</span>
        <span className="notice-text">
          {done ? `Лаборатория ${labCalled(done)} добавлена: наряды из Tish сразу придут ей.` : `Лаборатория ${labCalled(lab ?? '')} ведёт ваши заказы в Tish. Добавить её, чтобы отправлять наряды отсюда?`}
          {error && <span className="error" role="alert"> Не получилось — попробуйте ещё раз.</span>}
        </span>
        {!done && <button type="button" className="btn small primary" disabled={busy} onClick={() => void add()}>Добавить</button>}
        <button type="button" className="notice-close" aria-label="Закрыть" onClick={close}>✕</button>
      </div>
    </div>
  )
}
