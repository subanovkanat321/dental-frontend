import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { Fold } from '../layout/Fold'
import { checklistKey as key } from './checklistText'

type Appointment = Schemas['AppointmentView']
type View = Schemas['VisitChecklistsView']
type Item = Schemas['VisitChecklistsItem']

/**
 * «Чек-лист приёма» (V374 бэкенда) в карточке приёма у врача и ассистента: пункты «по данным» (анамнез, согласие,
 * снимок, следующий визит) Tish отмечает сам — галочка серая, под ней откуда; свои пункты клиники («Рекомендации
 * выданы») — одним нажатием. Подсказка, а не запрет: «Приём состоялся» проходит и с пустыми пунктами (карточка только
 * напомнит, что не отмечено). Список меняет руководитель: «Настройки → Приём → Чек-лист приёма».
 */
export function VisitChecklist({ appointment: a }: { appointment: Appointment }) {
  const client = useQueryClient()
  const checklist = useQuery({
    queryKey: key(a.id),
    queryFn: () => unwrap(api.GET('/api/appointments/{id}/checklist', { params: { path: { id: a.id } } })),
  })
  const check = useMutation<View, ApiError, { item: Item; checked: boolean }>({
    mutationFn: ({ item, checked }) => unwrap(api.PUT('/api/appointments/{id}/checklist', {
      params: { path: { id: a.id } }, body: { kind: item.kind, key: item.key, checked },
    })),
    onSuccess: (view) => client.setQueryData(key(a.id), view),
  })
  const view = checklist.data
  // Клиника убрала все пункты — блока нет
  if (!view || view.items.length === 0) return checklist.error ? <p className="error small" role="alert">{checklist.error.message}</p> : null
  const listed = view.items.filter((i) => i.listed)
  const done = listed.filter((i) => i.checked).length
  const meta = done === listed.length ? '✓ всё отмечено' : `${done} из ${listed.length}`
  return (
    <Fold title="Чек-лист приёма" meta={meta} defaultOpen={a.status === 'SCHEDULED'}>
      <ul className="visit-checklist">
        {view.items.map((i) => {
          const note = i.auto ? `по данным: ${i.note}` : i.note
          return (
            <li key={`${i.kind}:${i.key}`} className={i.checked ? 'visit-check done' : 'visit-check'}>
              <label>
                <input type="checkbox" checked={i.checked} disabled={i.auto || !view.editable || check.isPending}
                  onChange={(e) => check.mutate({ item: i, checked: e.target.checked })} />
                <span>
                  <span className="visit-check-title">{i.title}</span>
                  {note && <span className="hint small visit-check-note">{note}</span>}
                </span>
              </label>
            </li>
          )
        })}
      </ul>
      {check.error && <p className="error small" role="alert">{check.error.message}</p>}
    </Fold>
  )
}
