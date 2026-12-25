import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, ApiError, unwrap } from '../api/client'
import { ask } from '../lib/confirm'
import { shortDate } from '../lib/time'

/**
 * «Telegram ждёт привязки»: человек поделился номером карточки в боте, но бот сам её не привязал (на номере несколько
 * карточек — семья, или карточка ребёнка). Сотрудник видит имя в Telegram и решает, кому из карточек он принадлежит —
 * нажимает «Привязать этот Telegram» в нужной. Нет ожидающего Telegram — блока нет (ответ 204).
 */
export function TelegramWaiting({ patientId, canLink }: { patientId: number; canLink: boolean }) {
  const client = useQueryClient()
  const waiting = useQuery({
    queryKey: ['telegram-waiting', patientId],
    queryFn: async () => (await unwrap(api.GET('/api/patients/{id}/telegram-waiting', { params: { path: { id: patientId } } }))) ?? null,
    enabled: canLink,
    retry: false,
  })
  const link = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patients/{id}/telegram-link', { params: { path: { id: patientId } } })),
    onSettled: () => {
      for (const key of ['telegram-waiting', 'patient-card', 'patients', 'appointments']) void client.invalidateQueries({ queryKey: [key] })
    },
  })
  // Кто ещё поделился этим номером. Один привязанный Telegram не показываем: в шапке карточки уже «в боте» (владелец, 2026-12-25)
  const accounts = useQuery({
    queryKey: ['telegram-waiting', patientId, 'accounts'],
    queryFn: () => unwrap(api.GET('/api/patients/{id}/telegram-accounts', { params: { path: { id: patientId } } })),
    enabled: canLink,
    retry: false,
  })
  const w = waiting.data
  if (!canLink) return null
  const acc = accounts.data
  const others = acc?.others ?? []
  const more = others.slice(w ? 1 : 0)
  const list = more.length > 0 ? (
    <ul className="hint small" aria-label="Telegram-аккаунты">
      {acc?.linked && <li>✅ Привязан: «{acc.linkedName ?? 'имя неизвестно'}»</li>}
      {more.map((o, i) => <li key={i}>Поделился этим номером, не привязан: «{o.firstName ?? 'без имени'}»{o.sharedAt ? ` (${shortDate(o.sharedAt, true)})` : ''}</li>)}
    </ul>
  ) : null
  if (!w) return list
  const confirm = async () => {
    const text = w.cardHasOther
      ? `Привязать Telegram «${w.firstName ?? 'без имени'}» к этой карточке? Сейчас к ней привязан другой Telegram — он отвяжется.`
      : `Привязать Telegram «${w.firstName ?? 'без имени'}» к этой карточке? Человек сам поделился этим номером в боте.`
    if (await ask(text, { ok: 'Привязать' })) link.mutate()
  }
  return (
    <section className="telegram-waiting" aria-label="Telegram ждёт привязки">
      {list}
      <p>📱 В боте этим номером поделился Telegram «<b>{w.firstName ?? 'без имени'}</b>» ({w.sharedAt ? shortDate(w.sharedAt, true) : ''}), но карточку бот сам не привязал.</p>
      <button type="button" className="btn primary" disabled={link.isPending} onClick={() => void confirm()}>Привязать этот Telegram</button>
      {link.error && <p className="error" role="alert">{link.error.message}</p>}
    </section>
  )
}
