import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { Spinner } from '../layout/Loading'
import { copyText } from '../lib/clipboard'
import { ask } from '../lib/confirm'
import { embeddedSignup } from '../lib/embeddedSignup'

type Line = Schemas['WhatsAppAdminMyLineView']

const MY_WHATSAPP_KEY = ['clinic-whatsapp-mine'] as const

/**
 * «Мой профиль» → «Мой WhatsApp» (V440 бэкенда): клиника выбрала «Свой номер у каждого врача» — врач сам подключает свой
 * номер тем же окном Meta, что и руководитель номер клиники. С него уходят напоминания о его приёмах, ответы на вопросы,
 * пришедшие на него, и ссылка «Записаться в WhatsApp» ведёт к нему. Клиника на одном номере — раздела нет (пока врач не
 * подключён: тогда виден, чтобы мог отключить).
 */
export function MyWhatsApp() {
  const client = useQueryClient()
  const { data } = useQuery({
    queryKey: MY_WHATSAPP_KEY,
    queryFn: () => unwrap(api.GET('/api/clinic/whatsapp/mine')),
    retry: false,
  })
  const [warning, setWarning] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const put = (now: Line) => client.setQueryData(MY_WHATSAPP_KEY, now)

  const connect = useMutation<Line | null, ApiError | Error>({
    mutationFn: async () => {
      setNote(null)
      setWarning(null)
      let result
      try {
        result = await embeddedSignup(data!.signup!)
      }
      catch {
        throw new Error('Окно Meta не открылось — обновите страницу или попробуйте с компьютера.')
      }
      if (result.kind === 'failed') throw new Error(result.text)
      if (result.kind === 'cancelled') {
        setNote(result.text)
        return null
      }
      return unwrap(api.POST('/api/clinic/whatsapp/mine/signup', {
        body: { code: result.code, wabaId: result.wabaId, phoneNumberId: result.phoneNumberId, coexistence: result.coexistence },
      }))
    },
    onSuccess: (now) => { if (now) put(now) },
  })
  const refresh = useMutation<Line, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/clinic/whatsapp/mine/templates')),
    onSuccess: put,
  })
  const off = useMutation<Schemas['WhatsAppAdminMyDisconnected'], ApiError>({
    mutationFn: () => unwrap(api.POST('/api/clinic/whatsapp/mine/disconnect')),
    onSuccess: (done) => { if (done.view) put(done.view); setWarning(done.warning ?? null) },
  })

  if (!data || (data.mode !== 'DOCTORS' && !data.connected)) return null
  const fallback = data.clinicNumber ? 'с номера клиники' : 'как раньше — ботом или вручную'
  return (
    <section className="settings-group" aria-label="Мой WhatsApp">
      <h2>Мой WhatsApp</h2>
      <div className="card-block form">
        {data.connected ? (
          <>
            <p>
              <strong className="num">{data.displayPhone}</strong>{' '}
              <span className={data.tokenInvalid || !data.working ? 'tone-bad' : 'tone-ok'}>
                {data.tokenInvalid ? '· Meta сбросила доступ' : data.working ? '· работает' : '· не используется'}</span>
            </p>
            {data.tokenInvalid && <p className="tone-bad small" role="alert">Подключите номер заново кнопкой ниже — пока сообщения
              о ваших приёмах уходят {fallback}.</p>}
            {!data.tokenInvalid && !data.working && data.mode !== 'DOCTORS' && <p className="hint small">Клиника перешла на один номер —
              ваш номер не используется. Можно отключить.</p>}
            {data.mode === 'DOCTORS' && (
              <p className={`small ${data.approved === data.total ? 'tone-ok' : 'tone-wait'}`}>
                Шаблоны сообщений: утверждено {data.approved} из {data.total}
                {data.pending > 0 && <> · на проверке у Meta {data.pending} (обычно до суток)</>}
                {data.rejected > 0 && <> · отклонено {data.rejected}</>}
              </p>
            )}
            <p className="hint small">Напоминания о ваших приёмах и ответы на вопросы, пришедшие на этот номер, уходят с него.
              Вопросы на ваш номер — в «Пациенты → Вопросы», их видите вы{data.coexistence ? '; отвечать можно и из приложения WhatsApp Business' : ''}.</p>
            {data.bookingLink && (
              <div className="actions">
                <button type="button" className="btn ghost" onClick={() => void copyText(data.bookingLink!).then(() => setCopied(true))}>
                  Скопировать ссылку «Записаться в WhatsApp»</button>
              </div>
            )}
            {copied && <p className="tone-ok small" role="status">Ссылка скопирована — поставьте её в Instagram или отправьте пациенту.</p>}
            <div className="actions">
              {data.mode === 'DOCTORS' && data.approved < data.total && (
                <button type="button" className="btn ghost" disabled={refresh.isPending} onClick={() => refresh.mutate()}>
                  {refresh.isPending ? <><Spinner />Проверяем…</> : 'Обновить статусы'}</button>
              )}
              {data.tokenInvalid && data.signup && <ConnectAction pending={connect.isPending} onClick={() => connect.mutate()} again />}
              <button type="button" className="btn ghost danger" disabled={off.isPending}
                onClick={() => void ask(`Отключить ваш WhatsApp? Сообщения о ваших приёмах пойдут ${fallback}.`,
                  { ok: 'Отключить', danger: true }).then((ok) => ok && off.mutate())}>Отключить</button>
            </div>
          </>
        ) : data.signup ? (
          <>
            <p className="hint">Подключите свой номер — напоминания о ваших приёмах пойдут с него, а ответы пациентов придут вам.
              Без номера сообщения уходят {fallback}.</p>
            <ConnectAction pending={connect.isPending} onClick={() => connect.mutate()} />
            <p className="hint small">Откроется окно Meta: войдите в Facebook, выберите номер и карту оплаты Meta. Номер уже в
              приложении WhatsApp Business — выберите «подключить существующий аккаунт», он останется в приложении.</p>
          </>
        ) : (
          <p className="hint">Подключение WhatsApp пока недоступно — напишите в поддержку Tish. Сообщения о ваших приёмах уходят {fallback}.</p>
        )}
        {note && <p className="hint small" role="status">{note}</p>}
        {warning && <p className="tone-wait small" role="alert">{warning}</p>}
        {[connect.error, refresh.error, off.error].map((e, i) => e && <p key={i} className="error" role="alert">{e.message}</p>)}
      </div>
    </section>
  )
}

function ConnectAction({ pending, onClick, again = false }: { pending: boolean; onClick: () => void; again?: boolean }) {
  return (
    <div className="actions">
      <button type="button" className="btn primary" disabled={pending} onClick={onClick}>
        {pending ? <><Spinner />Подключаем…</> : again ? 'Подключить заново' : 'Подключить WhatsApp'}</button>
    </div>
  )
}
