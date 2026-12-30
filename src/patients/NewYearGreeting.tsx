import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, unwrap, type ApiError, type Schemas } from '../api/client'
import { plural } from '../lib/plural'
import { isNewYearSeason } from '../lib/season'
import './newYearGreeting.css'

type Me = Schemas['BookingViewsMe']
type View = Schemas['HolidayGreetingView']

const KEY = ['patient-groups', 'greeting']
/** «Не сейчас» — выбор этого устройства до конца праздника (удобство, не данные). */
const LATER = 'dental.greetingLater'

function laterChosen(): boolean {
  try {
    return localStorage.getItem(LATER) === '1'
  } catch {
    return false
  }
}

/**
 * «🎄 Поздравьте пациентов с Новым годом» (владелец 2026-12-30): готовый текст клиники — одной кнопкой всем её пациентам в боте.
 * Над «Расписанием» — тонкой плашкой, пока не отправили; {@code open} — «Пациенты → Дни рождения», куда ведёт напоминание бота:
 * сразу с текстом. Кому показывать, когда и сколько получателей — решает сервер.
 */
export function NewYearGreeting({ me, open: opened = false }: { me: Me; open?: boolean }) {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(opened)
  const [later, setLater] = useState(laterChosen)
  const may = Boolean(me.admin || me.reception) && !me.clinic?.festiveOff && isNewYearSeason()
  const q = useQuery({
    queryKey: KEY,
    queryFn: () => unwrap(api.GET('/api/patient-groups/greeting')),
    enabled: may,
    refetchInterval: (query) => (query.state.data?.running ? 3000 : false),
  })
  const send = useMutation<View, ApiError, void>({
    mutationFn: () => unwrap(api.POST('/api/patient-groups/greeting')),
    onSuccess: (v) => queryClient.setQueryData(KEY, v),
    // Коллега успел раньше — показать, что уже отправлено
    onError: () => void queryClient.invalidateQueries({ queryKey: KEY }),
  })
  const v = q.data
  if (!may || !v?.available) return null
  if (v.sentAt) return opened || send.isSuccess ? <Sent v={v} /> : null
  if (later && !opened) return null
  const n = v.patients ?? 0
  const people = `${n} ${plural(n, 'пациенту', 'пациентам', 'пациентам')}`
  return (
    <section className="ny-greet" aria-label="Поздравить пациентов">
      <div className="ny-greet-head">
        <span className="ny-greet-icon" aria-hidden="true">🎄</span>
        <p className="ny-greet-text"><b>Поздравьте пациентов с Новым годом</b> <span className="hint">текст готов — придёт в бот {people}</span></p>
        {!open && <button type="button" className="btn small primary" onClick={() => setOpen(true)}>Поздравить</button>}
      </div>
      {open && (
        <div className="ny-greet-body">
          <p className="ny-greet-message">{v.text}</p>
          {v.textKy && <details><summary>По-кыргызски — тем, кто выбрал кыргызский</summary><p className="ny-greet-message" lang="ky">{v.textKy}</p></details>}
          {send.error && <p className="error" role="alert">{send.error.message}</p>}
          <div className="actions">
            <button type="button" className="btn primary" disabled={send.isPending} onClick={() => send.mutate()}>{send.isPending ? 'Отправляем…' : `Отправить ${people}`}</button>
            {!opened && <button type="button" className="btn ghost" onClick={() => {
              try {
                localStorage.setItem(LATER, '1')
              } catch {
                // приватный режим: спрячем до перезагрузки
              }
              setLater(true)
            }}>Не показывать</button>}
          </div>
        </div>
      )}
    </section>
  )
}

function Sent({ v }: { v: View }) {
  const total = v.total ?? 0
  return (
    <section className="ny-greet" aria-label="Поздравить пациентов">
      <div className="ny-greet-head" role="status">
        <span className="ny-greet-icon" aria-hidden="true">🎄</span>
        <p className="ny-greet-text"><b>{v.running ? 'Отправляем поздравление' : 'Пациентов поздравили'}</b>{' '}
          <span className="hint">дошло {v.sent ?? 0} из {total}{v.failed ? ` · не дошло ${v.failed}` : ''}</span></p>
      </div>
    </section>
  )
}
