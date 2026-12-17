import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'

type View = Schemas['HandoffsView']
type Reason = View['reasons'][number]['id']

const KEY = ['bot-handoff']

/**
 * «Когда звать человека» в «Настройки → ИИ в клинике» (бэкенд V459): в каких случаях ИИ-администратор не отвечает сам, а сразу
 * передаёт разговор сотрудникам. Обязательные (медицинское, острая боль, жалоба, оплата, «позовите администратора») — отмечены
 * и не снимаются: их правила в коде бота. Галочки — сохраняются сразу; возраст ребёнка — при выходе из поля. Права — сервер (403).
 */
export function HandoffReasons() {
  const client = useQueryClient()
  const data = useQuery<View, ApiError>({ queryKey: KEY, queryFn: () => unwrap(api.GET('/api/clinic/bot-handoff')) })
  const save = useMutation<View, ApiError, { reasons: Reason[]; childAge: number }>({
    mutationFn: (body) => unwrap(api.PUT('/api/clinic/bot-handoff', { body })),
    onSuccess: (now) => client.setQueryData(KEY, now),
  })
  /** Возраст, пока его правят; null — показываем сохранённый. */
  const [draft, setDraft] = useState<string | null>(null)
  const v = data.data
  const age = draft ?? String(v?.childAge ?? '')
  const chosen = (v?.reasons ?? []).filter((r) => !r.locked && r.on).map((r) => r.id)
  const toggle = (id: Reason, on: boolean) => {
    if (!v) return
    save.mutate({ reasons: on ? [...chosen, id] : chosen.filter((r) => r !== id), childAge: v.childAge })
  }
  const saveAge = () => {
    const n = Number(age)
    setDraft(null)
    if (v && Number.isInteger(n) && n !== v.childAge) save.mutate({ reasons: chosen, childAge: n })
  }
  return (
    <section className="card-block" aria-label="Когда звать человека">
      <strong>🙋 Когда звать человека</strong>
      <p className="hint small">В этих случаях ИИ в боте и WhatsApp не обсуждает сам, а сразу передаёт разговор вам в «Пациенты → Вопросы» —
        с причиной. Явные слова («скидка», «позовите врача», «сыну 4 года») бот узнаёт сам, без ИИ; остальное ИИ понимает по смыслу.</p>
      {data.isPending && <p className="hint small">Загружаем…</p>}
      {v && (
        <ul className="plain-list" aria-label="Поводы передачи">
          {v.reasons.map((r) => (
            <li key={r.id}>
              <label className="check">
                <input type="checkbox" checked={r.on} disabled={r.locked || save.isPending}
                  onChange={(e) => toggle(r.id, e.target.checked)} /> {r.label}
                {r.locked && <span className="hint small"> — всегда</span>}
              </label>
              {r.id === 'CHILD' && r.on && (
                <label className="hint small"> Возраст, младше которого: <input type="number" inputMode="numeric" min={1} max={17}
                  aria-label="Возраст ребёнка, лет" style={{ width: '4.5em' }} value={age} disabled={save.isPending}
                  onChange={(e) => setDraft(e.target.value)} onBlur={saveAge}
                  onKeyDown={(e) => { if (e.key === 'Enter') saveAge() }} /> лет</label>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="hint small">Медицинские вопросы, острую боль, жалобы и оплату ИИ не решает никогда — это не выключить.</p>
      {(data.error ?? save.error) && <p className="error small" role="alert">{(data.error ?? save.error)!.message}</p>}
    </section>
  )
}
