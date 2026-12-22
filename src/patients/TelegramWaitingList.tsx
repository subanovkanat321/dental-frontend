import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { ask } from '../lib/confirm'
import { formatPhone, shortDate } from '../lib/time'

type Row = Schemas['PatientServiceWaitingRow']

/**
 * «Ждут привязки» вверху «Без бота»: Telegram поделился номером карточки в боте, но привязки нет (на номере несколько
 * карточек, ребёнок и т. п.). В строке — карточка и имя в Telegram; «Привязать» — как в самой карточке, после вопроса.
 * Пусто — блока нет.
 */
export function TelegramWaitingList({ onOpen }: { onOpen: (patientId: number) => void }) {
  const client = useQueryClient()
  const list = useQuery({
    queryKey: ['telegram-waiting-all'],
    queryFn: () => unwrap(api.GET('/api/patients/telegram-waiting')),
    retry: false,
  })
  const link = useMutation<unknown, ApiError, number>({
    mutationFn: (id) => unwrap(api.POST('/api/patients/{id}/telegram-link', { params: { path: { id } } })),
    onSettled: () => {
      for (const key of ['telegram-waiting-all', 'telegram-waiting', 'no-bot', 'patient-card', 'patients']) void client.invalidateQueries({ queryKey: [key] })
    },
  })
  // «Не он»: этот Telegram больше не предлагается карточке (например, второй аккаунт того же человека)
  const ignore = useMutation<unknown, ApiError, number>({
    mutationFn: (id) => unwrap(api.POST('/api/patients/{id}/telegram-ignore', { params: { path: { id } } })),
    onSettled: () => {
      for (const key of ['telegram-waiting-all', 'telegram-waiting']) void client.invalidateQueries({ queryKey: [key] })
    },
  })
  const rows = list.data ?? []
  if (rows.length === 0) return null
  const confirm = async (r: Row) => {
    const name = r.firstName ?? 'без имени'
    const text = r.cardHasOther
      ? `Привязать Telegram «${name}» к карточке «${r.fullName}»? Сейчас к ней привязан другой Telegram — он отвяжется.`
      : `Привязать Telegram «${name}» к карточке «${r.fullName}»? Человек сам поделился этим номером в боте.`
    if (await ask(text, { ok: 'Привязать' })) link.mutate(r.patientId)
  }
  return (
    <section className="telegram-wait-list" aria-label="Ждут привязки">
      <h3>Ждут привязки · <span className="num">{rows.length}</span></h3>
      <p className="hint small">Эти люди поделились номером в боте, но карточка не привязалась сама. Сверьте имя и нажмите «Привязать». Если карточка уже привязана к другому аккаунту этого человека — нажмите «Не он».</p>
      <ul className="calm-list">
        {rows.map((r) => (
          <li key={r.patientId} className="calm-row">
            <button type="button" className="link" onClick={() => onOpen(r.patientId)}>{r.fullName}</button>
            <span className="hint small"> · {r.phone ? formatPhone(r.phone) : 'без телефона'} · в Telegram: «{r.firstName ?? 'без имени'}» · {r.sharedAt ? shortDate(r.sharedAt, true) : ''}</span>
            {r.cardHasOther && <span className="hint small"> · к карточке уже привязан другой Telegram</span>}
            <button type="button" className="btn small ghost" disabled={ignore.isPending} onClick={() => ignore.mutate(r.patientId)}>Не он</button>{' '}
            <button type="button" className="btn small" disabled={link.isPending} onClick={() => void confirm(r)}>{r.cardHasOther ? 'Заменить Telegram' : 'Привязать'}</button>
          </li>
        ))}
      </ul>
      {link.error && <p className="error" role="alert">{link.error.message}</p>}
    </section>
  )
}
