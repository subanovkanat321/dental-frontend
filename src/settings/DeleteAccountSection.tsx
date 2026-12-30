import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { shortDate } from '../lib/time'

/** Слово подтверждения — то же проверяет сервер (AccountDeletionController.CONFIRM). */
export const CONFIRM_WORD = 'УДАЛИТЬ'

/** Куда уйти после удаления: страница с объяснением, что удалено и что осталось у клиники. */
export const AFTER_DELETE = '/account-delete?done=1'

/**
 * «Удаление аккаунта» в самом низу «Моего профиля» (Apple 5.1.1(v), Google Play): удалить свой аккаунт Tish и — руководителю —
 * попросить удалить клинику. Свой аккаунт — сразу, после слова «УДАЛИТЬ»: роль в клинике, вход по номеру и паролю, почта,
 * сессии и уведомления на устройства. Записи клиники остаются: клиника обязана хранить медицинскую документацию, у врача
 * имя остаётся в медкарте. Последний руководитель — сначала назначает другого. Клинику автоматически не удаляем — запрос
 * уходит команде Tish (обращение «удаление клиники»), перед этим — выгрузка. Как это устроено — бэкенд AccountDeletion.
 */
export function DeleteAccountSection() {
  const preview = useQuery({ queryKey: ['account-deletion'], queryFn: () => unwrap(api.GET('/api/me/account-deletion')) })
  const p = preview.data
  if (!p || p.platform) return null
  return (
    <section className="settings-group" aria-label="Удаление аккаунта">
      <h2>Удаление аккаунта</h2>
      <DeleteAccount preview={p} />
      {p.admin && <DeleteClinic />}
    </section>
  )
}

function DeleteAccount({ preview }: { preview: Schemas['AccountDeletionPreview'] }) {
  const [open, setOpen] = useState(false)
  const [word, setWord] = useState('')
  const remove = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/me/account-deletion', { body: { confirm: word } })),
    onSuccess: () => window.location.assign(AFTER_DELETE),
  })
  if (!open) {
    return (
      <div className="card-block">
        <p className="hint">Удалить свой аккаунт Tish: вход, телефон, почту и уведомления. <a href="/account-delete" target="_blank" rel="noopener">Подробнее</a></p>
        <button type="button" className="btn danger" onClick={() => setOpen(true)}>Удалить аккаунт</button>
      </div>
    )
  }
  return (
    <form className="card-block form narrow delete-account" aria-label="Удалить аккаунт"
      onSubmit={(e) => { e.preventDefault(); remove.mutate() }}>
      <h3>Удалить аккаунт?</h3>
      <ul className="delete-account-list">
        <li>Вы сразу выйдете на всех устройствах и больше не войдёте в эту клинику — ни через Telegram, ни по номеру.</li>
        <li>Удалятся ваш вход по номеру и паролю, почта, роль в клинике и уведомления на телефон.</li>
        <li>Записи клиники останутся: приёмы, оплаты и журнал действий — в журнале вы будете «бывший сотрудник».</li>
        {preview.doctor && <li>Вы врач: ваше имя и специальность останутся в медицинских записях пациентов, которых вы лечили, — клиника обязана их хранить. Фото, «о себе» и телефон для пациентов удалятся, пациенты вас больше не увидят. Будущие приёмы клиника перенесёт.</li>}
        <li>Это нельзя отменить. Вернуться в клинику можно только по новому приглашению.</li>
      </ul>
      {preview.lastAdmin ? (
        <p className="error" role="alert">Вы единственный руководитель клиники. Сначала назначьте руководителем другого сотрудника
          («Клиника → Персонал») или попросите удалить всю клинику ниже.</p>
      ) : (
        <>
          <label className="field"><span>Чтобы подтвердить, введите {CONFIRM_WORD}</span>
            <input value={word} autoComplete="off" autoCapitalize="characters" onChange={(e) => { remove.reset(); setWord(e.target.value) }} />
          </label>
          {remove.error && <p className="error" role="alert">{remove.error.fieldErrors.confirm ?? remove.error.message}</p>}
        </>
      )}
      <div className="row-actions">
        {!preview.lastAdmin && (
          <button type="submit" className="btn danger-fill" disabled={remove.isPending || word.trim().toUpperCase() !== CONFIRM_WORD}>
            {remove.isPending ? 'Удаляем…' : 'Удалить мой аккаунт'}</button>
        )}
        <button type="button" className="btn" onClick={() => { setOpen(false); setWord(''); remove.reset() }}>Отмена</button>
      </div>
    </form>
  )
}

/** Руководителю: попросить команду Tish удалить клинику — с выгрузкой перед этим. Сама клиника не удаляется. */
function DeleteClinic() {
  const client = useQueryClient()
  const state = useQuery({ queryKey: ['clinic-deletion'], queryFn: () => unwrap(api.GET('/api/support/clinic-deletion')) })
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const send = useMutation<Schemas['SupportTicketsClinicDeletion'], ApiError>({
    mutationFn: () => unwrap(api.POST('/api/support/clinic-deletion', { body: { reason } })),
    onSuccess: (r) => { client.setQueryData(['clinic-deletion'], r); setOpen(false) },
  })
  const requestedAt = state.data?.requestedAt
  return (
    <div className="card-block delete-clinic">
      <h3>Удалить клинику</h3>
      {requestedAt ? (
        <p role="status">Запрос отправлен {shortDate(requestedAt, true)}. Команда Tish свяжется с вами, чтобы подтвердить удаление,
          — ответ придёт в «Помощь → Написать в поддержку». До этого клиника работает как обычно.</p>
      ) : !open ? (
        <>
          <p className="hint">Удалит клинику, всех сотрудников, пациентов, медкарты и снимки. Это делает команда Tish вручную, после подтверждения с вами.</p>
          <button type="button" className="btn danger" onClick={() => setOpen(true)}>Попросить удалить клинику</button>
        </>
      ) : (
        <form className="form narrow" aria-label="Попросить удалить клинику" onSubmit={(e) => { e.preventDefault(); send.mutate() }}>
          <p><strong>Сначала выгрузите данные:</strong> «Настройки → Клиника в Tish → Импорт и выгрузка». После удаления клиники
            пациенты, медкарты и снимки пропадут из Tish, а клиника обязана хранить медицинские записи — сохраните выгрузку у себя.</p>
          <p className="hint">Удаление не автоматическое: команда Tish напишет вам, подтвердит и удалит клинику. Копии на сервере
            хранятся до 60 дней в зашифрованном виде, затем стираются.</p>
          <label className="field"><span>Почему уходите (необязательно)</span>
            <textarea value={reason} maxLength={1000} rows={3} onChange={(e) => setReason(e.target.value)} />
          </label>
          {send.error && <p className="error" role="alert">{send.error.message}</p>}
          <div className="row-actions">
            <button type="submit" className="btn danger-fill" disabled={send.isPending}>{send.isPending ? 'Отправляем…' : 'Отправить запрос'}</button>
            <button type="button" className="btn" onClick={() => setOpen(false)}>Отмена</button>
          </div>
        </form>
      )}
    </div>
  )
}
