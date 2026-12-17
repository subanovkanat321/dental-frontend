import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { ask } from '../lib/confirm'
import { createPasskey, deviceName, PasskeyCancelled, passkeySupported, UNSUPPORTED } from '../lib/passkey'
import { shortDate } from '../lib/time'
import { HelpHint } from '../help/HelpHint'

type Key = Schemas['PasskeyControllerKeyView']

const KEYS = ['me-passkeys'] as const

/**
 * «Вход по отпечатку / Face ID» в «Моём профиле» (passkey, ADR 0018 бэкенда): добавочный способ входа — пароль и Telegram
 * остаются. «Добавить этот телефон / компьютер» → телефон спрашивает палец, лицо или PIN → ключ сохранён; дальше на
 * странице входа — «Войти по отпечатку / Face ID», без логина и пароля. Список своих ключей с датами, «Удалить» —
 * ключ больше не войдёт, а вход, сделанный им, сразу закрывается (потеряли телефон). Сервер не настроен — блока нет.
 */
export function PasskeySection() {
  const keys = useQuery({ queryKey: KEYS, queryFn: () => unwrap(api.GET('/api/me/passkeys')) })
  if (!keys.data?.enabled && !keys.data?.keys.length) return null
  return (
    <section className="settings-group" aria-label="Вход по отпечатку / Face ID">
      <h2>Вход по отпечатку / Face ID</h2>
      <div className="card-block">
        <p className="hint setting-sub">Входите на сайт без пароля: телефон или ноутбук проверит палец или лицо.{' '}
          <HelpHint title="Вход по отпечатку / Face ID">Отпечаток и лицо проверяет сам телефон — Tish их не видит и не хранит.
            Ключ привязан к сайту Tish: на чужом сайте он не сработает. Пароль и вход через Telegram остаются как были.</HelpHint></p>
        {keys.data.keys.length > 0 && (
          <ul className="passkey-keys" aria-label="Мои ключи входа">
            {keys.data.keys.map((k) => <KeyLine key={k.id} k={k} />)}
          </ul>
        )}
        {keys.data.enabled && (passkeySupported() ? <AddKey /> : <p className="hint small">{UNSUPPORTED}</p>)}
      </div>
    </section>
  )
}

function KeyLine({ k }: { k: Key }) {
  const client = useQueryClient()
  const remove = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.DELETE('/api/me/passkeys/{id}', { params: { path: { id: k.id } } })),
    onSuccess: () => void client.invalidateQueries({ queryKey: KEYS }),
  })
  const confirmRemove = async () => {
    if (await ask(`Удалить вход по отпечатку «${k.name}»? С этого устройства придётся входить паролем или через Telegram.`,
      { ok: 'Удалить', danger: true })) remove.mutate()
  }
  return (
    <li>
      <div>
        <strong>{k.name}</strong>
        <p className="hint small">Добавлен {shortDate(k.createdAt)}{k.lastUsedAt ? ` · последний вход ${shortDate(k.lastUsedAt, true)}` : ' · ещё не входили'}
          {k.synced ? ' · есть на других устройствах этого аккаунта (iCloud, Google)' : ''}</p>
        {remove.error && <p className="error" role="alert">{remove.error.message}</p>}
      </div>
      <button type="button" className="btn ghost" disabled={remove.isPending} onClick={() => void confirmRemove()}>Удалить</button>
    </li>
  )
}

function AddKey() {
  const client = useQueryClient()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState(deviceName)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const add = useMutation<Key, Error>({
    mutationFn: async () => {
      const started = await unwrap(api.POST('/api/me/passkeys/options'))
      const credential = await createPasskey(started.options)
      return unwrap(api.POST('/api/me/passkeys', { body: { requestId: started.requestId, credential, name } }))
    },
    onSuccess: () => {
      setOpen(false)
      setDone(true)
      void client.invalidateQueries({ queryKey: KEYS })
    },
    onError: (e) => {
      if (e instanceof PasskeyCancelled) return
      setError(e instanceof ApiError ? e.fieldErrors.name ?? e.fieldErrors.credential ?? e.message : e.message)
    },
  })
  if (!open) {
    return (
      <div className="setting-line">
        <div className="setting-what">
          {done && <p className="hint" role="status">Готово: теперь на странице входа нажмите «Войти по отпечатку / Face ID».</p>}
        </div>
        <button type="button" className="btn" onClick={() => { setError(''); setDone(false); setOpen(true) }}>
          Добавить этот телефон / компьютер
        </button>
      </div>
    )
  }
  return (
    <form className="form narrow" aria-label="Добавить вход по отпечатку" onSubmit={(e) => { e.preventDefault(); setError(''); add.mutate() }}>
      <label className="field"><span>Как назвать это устройство</span>
        <input value={name} maxLength={60} placeholder="Например: iPhone или Ноутбук на ресепшене" onChange={(e) => setName(e.target.value)} />
      </label>
      <p className="hint small">После «Добавить» телефон или компьютер попросит приложить палец, посмотреть в камеру или ввести его PIN.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button type="submit" className="btn primary" disabled={add.isPending}>{add.isPending ? 'Ждём телефон…' : 'Добавить'}</button>
        <button type="button" className="btn ghost" onClick={() => setOpen(false)}>Отмена</button>
      </div>
    </form>
  )
}
