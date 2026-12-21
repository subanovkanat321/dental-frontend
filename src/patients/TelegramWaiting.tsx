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
  const w = waiting.data
  if (!canLink || !w) return null
  const confirm = async () => {
    const text = w.cardHasOther
      ? `Привязать Telegram «${w.firstName ?? 'без имени'}» к этой карточке? Сейчас к ней привязан другой Telegram — он отвяжется.`
      : `Привязать Telegram «${w.firstName ?? 'без имени'}» к этой карточке? Человек сам поделился этим номером в боте.`
    if (await ask(text, { ok: 'Привязать' })) link.mutate()
  }
  return (
    <section className="telegram-waiting" aria-label="Telegram ждёт привязки">
      <p>📱 В боте этим номером поделился Telegram «<b>{w.firstName ?? 'без имени'}</b>» ({w.sharedAt ? shortDate(w.sharedAt, true) : ''}), но карточку бот сам не привязал.</p>
      <button type="button" className="btn primary" disabled={link.isPending} onClick={() => void confirm()}>Привязать этот Telegram</button>
      {link.error && <p className="error" role="alert">{link.error.message}</p>}
    </section>
  )
}
