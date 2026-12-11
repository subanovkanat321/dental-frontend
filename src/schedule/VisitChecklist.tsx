import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { Fold } from '../layout/Fold'
import { checklistKey as key } from './checklistText'

type Appointment = Schemas['AppointmentView']
type View = Schemas['VisitChecklistsView']
type Item = Schemas['VisitChecklistsItem']

/** Раскрыт ли чек-лист — на эту вкладку браузера (одно «да/нет», без данных пациента): открыли раз — открыт и у следующих */
const OPEN_KEY = 'dental.checklistOpen'

function rememberedOpen(): boolean {
  try { return sessionStorage.getItem(OPEN_KEY) === '1' } catch { return false }
}

function remember(open: boolean) {
  try { sessionStorage.setItem(OPEN_KEY, open ? '1' : '0') } catch { /* приватное окно — просто не помним */ }
}

/** Коротко для свёрнутой строки: «осталось: согласие, снимок» */
const SHORT: Record<string, string> = { ANAMNESIS: 'анкета', CONSENT: 'согласие', PHOTO: 'снимок', NEXT_VISIT: 'след. визит', RECOMMENDATIONS: 'рекомендации' }

function shortOf(i: Item): string {
  return (i.kind === 'AUTO' && SHORT[i.key]) || i.title.charAt(0).toLowerCase() + i.title.slice(1)
}

/** «осталось: согласие, снимок +2» — до двух пунктов, остальные числом (строка карточки и на 360px одна) */
function leftText(items: Item[]): string {
  const names = items.map(shortOf)
  return `осталось: ${names.slice(0, 2).join(', ')}${names.length > 2 ? ` +${names.length - 2}` : ''}`
}

/**
 * «Чек-лист приёма» (V374 бэкенда) в карточке приёма у врача и ассистента. Своя карточка, свёрнутая в одну строку
 * «Чек-лист приёма · осталось: согласие, снимок ›» или «✓ Чек-лист пройден» (2026-12-11, владелец: «каша»; «зачем отмечать,
 * если запись сделали — автоматом»): пункты «по данным» (анамнез, согласие, снимок, следующий визит, рекомендации — V409) — не галочки, а
 * статус ✓ / ○ с подсказкой, откуда; Tish отмечает их сам. Не сошлось с данными (согласие на бумаге) — «отметить вручную»
 * мелкой ссылкой, как и раньше можно было. Свои пункты клиники («Рекомендации выданы») — настоящей галочкой. Подсказка, а
 * не запрет: «Приём состоялся» проходит и с пустыми пунктами. Список меняет руководитель: «Настройки → Приём → Чек-лист».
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
  const left = view.items.filter((i) => i.listed && !i.checked)
  const passed = left.length === 0
  const hasAuto = view.items.some((i) => i.kind === 'AUTO')
  const canHand = (i: Item) => !i.auto && view.editable && !check.isPending
  return (
    <Fold title={passed ? '✓ Чек-лист пройден' : 'Чек-лист приёма'} label="Чек-лист приёма" sub={passed ? undefined : leftText(left)}
      className={passed ? 'checklist-card passed' : 'checklist-card'} defaultOpen={rememberedOpen()} onToggle={remember}>
      {hasAuto && <p className="hint small checklist-legend">✓ и ○ Tish отмечает сам — по данным карточки</p>}
      <ul className="visit-checklist">
        {view.items.map((i) => i.kind === 'AUTO' ? (
          // «По данным» — статус, а не галочка: ✓ — есть в карточке, ○ — пока нет (и подсказка, чего нет)
          <li key={`${i.kind}:${i.key}`} className={i.checked ? 'visit-check visit-status done' : 'visit-check visit-status'}>
            <span className="visit-status-ico" aria-hidden="true">{i.checked ? '✓' : '○'}</span>
            <span>
              <span className="visit-check-title">{i.title}<span className="sr-only">{i.checked ? ' — да' : ' — пока нет'}</span></span>
              {(i.note || (i.checked && !i.auto)) && (
                <span className="hint small visit-check-note">{i.note ?? 'отмечено вручную'}{i.note && i.checked && !i.auto && i.listed ? ' · отмечено вручную' : ''}</span>
              )}
              {canHand(i) && (
                <button type="button" className="link small visit-status-hand" onClick={() => check.mutate({ item: i, checked: !i.checked })}
                  aria-label={`${i.checked ? 'Снять отметку' : 'Отметить вручную'}: ${i.title}`}>{i.checked ? 'снять' : 'отметить вручную'}</button>
              )}
            </span>
          </li>
        ) : (
          <li key={`${i.kind}:${i.key}`} className={i.checked ? 'visit-check done' : 'visit-check'}>
            <label>
              <input type="checkbox" checked={i.checked} disabled={i.auto || !view.editable || check.isPending}
                onChange={(e) => check.mutate({ item: i, checked: e.target.checked })} />
              <span>
                <span className="visit-check-title">{i.title}</span>
                {i.note && <span className="hint small visit-check-note">{i.note}</span>}
              </span>
            </label>
          </li>
        ))}
      </ul>
      {check.error && <p className="error small" role="alert">{check.error.message}</p>}
    </Fold>
  )
}
