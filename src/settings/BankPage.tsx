import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { Loading, Spinner } from '../layout/Loading'
import { useClinicBank, type ClinicBank } from '../lib/bank'
import { copyText } from '../lib/clipboard'
import { ask } from '../lib/confirm'
import { shortDate } from '../lib/time'
import { SubHeader } from './SubHeader'
import '../switch.css'
import './integrations.css'

type Me = Schemas['BookingViewsMe']
type Provider = Schemas['ProvidersProviderView']

const KEY = ['clinic-bank']

/** Что спросить у банка (docs/research/qr-acquiring.md бэкенда, «Что подписывает клиника») */
const ASK_BANK = [
  'Договор на QR-эквайринг на ИП или ОсОО клиники, деньги — на её расчётный счёт (MCC 8021, стоматология).',
  'API создания динамического QR: на сумму и с нашим номером операции.',
  'Уведомление об оплате на наш адрес (webhook) с подписью HMAC — адрес Tish покажет после выбора банка.',
  'Запрос статуса оплаты по номеру — на случай, если уведомление потеряется.',
  'Тестовую среду (sandbox) и документацию API — письменно, вместе с тарифом.',
]

/**
 * «Настройки → Интеграции → Банк» (V443 бэкенда): как деньги по QR попадают в Tish.
 * 1. MKassa (MBANK) — первой: она уже есть у клиник. Без договора: QR из MKassa с суммой (этап 1), быстрые кнопки
 *    «MKassa (QR)» / «Карта (MKassa)» в оплате и сверка с выпиской в «Кассе».
 * 2. Банк с API — QR создаёт банк, об оплате сообщает сам. Нужен договор; пока банки «скоро», кроме тестового банка
 *    на ноутбуке разработчика. Ключи видит только сервер — здесь «подключено / нет».
 */
export function BankPage({ me, onBack }: { me: Me; onBack: () => void }) {
  const bank = useClinicBank()
  const admin = Boolean(me.admin)
  return (
    <div className="settings bank-page">
      <SubHeader title="Банк: оплата по QR" onBack={onBack} />
      {bank.isPending ? <Loading /> : bank.error ? <p className="error">{bank.error.message}</p> : (
        <>
          <MkassaBlock data={bank.data} admin={admin} />
          {bank.data.connected && <Connected data={bank.data} admin={admin} />}
          <BankList data={bank.data} admin={admin} />
          <section className="card-block" aria-label="Что спросить у банка">
            <h3>Что спросить у банка</h3>
            <ol className="bank-ask">{ASK_BANK.map((t) => <li key={t}>{t}</li>)}</ol>
            <p className="hint small">Банк выдаст идентификатор мерчанта, ключ API и секрет подписи — это секреты клиники: Tish хранит их
              зашифрованными, в CRM видно только «подключено». Пациентов банк не видит: в банк уходят только сумма и номер операции.</p>
          </section>
        </>
      )}
    </div>
  )
}

function MkassaBlock({ data, admin }: { data: ClinicBank; admin: boolean }) {
  const client = useQueryClient()
  const toggle = useMutation<ClinicBank, ApiError, boolean>({
    mutationFn: (on) => unwrap(api.PUT('/api/clinic/bank/mkassa', { body: { on } })),
    onSuccess: (now) => client.setQueryData(KEY, now),
  })
  return (
    <section className="card-block form bank-mkassa" aria-label="MKassa">
      <h3>MBANK · MKassa</h3>
      <label className="check">
        <input type="checkbox" role="switch" className="switch" checked={data.mkassa} disabled={!admin || toggle.isPending}
          onChange={(e) => toggle.mutate(e.target.checked)} />
        <span><strong>У нас MKassa</strong><span className="hint"> — в «Принять оплату» появятся «MKassa (QR)» и «Карта (MKassa)», а в
          «Кассе» — «Сверить с выпиской MKassa»: оплаты из выписки отмечаются у приёмов одной кнопкой.</span></span>
      </label>
      {toggle.error && <p className="error" role="alert">{toggle.error.message}</p>}
      <p><strong>QR с суммой — уже сейчас:</strong></p>
      <ol className="bank-ask">
        <li>В MKassa откройте свой QR для оплаты и нажмите «Поделиться» — скопируйте ссылку (или сохраните картинку QR).</li>
        <li>В Tish: «О клинике → Предоплата за запись → QR банка с суммой» — вставьте ссылку или загрузите картинку.</li>
        <li>В карточке приёма — «📱 QR на оплату»: Tish впишет сумму, пациент сканирует любым банком и не вводит сумму.</li>
        <li>Оплата пришла в MKassa — нажмите «✅ Оплатил — отметить» или отметьте всё разом сверкой с выпиской в «Кассе».</li>
      </ol>
      <p className="hint small">Врач на аренде кресла принимает на свой счёт — его QR в «Мой профиль → QR банка с суммой».</p>
      <p className="hint small">Чтобы оплата появлялась в Tish сама, нужен договор с MBANK на API — что спросить, ниже.</p>
    </section>
  )
}

function Connected({ data, admin }: { data: ClinicBank; admin: boolean }) {
  const client = useQueryClient()
  const off = useMutation<ClinicBank, ApiError>({
    mutationFn: () => unwrap(api.DELETE('/api/clinic/bank')),
    onSuccess: (now) => client.setQueryData(KEY, now),
  })
  const [copied, setCopied] = useState(false)
  return (
    <section className="card-block" aria-label="Подключённый банк">
      <h3>{data.providerName}</h3>
      <p className={data.working ? 'tone-ok' : 'tone-wait'}>{data.working
        ? `✅ Подключён${data.connectedAt ? ` с ${shortDate(data.connectedAt)}` : ''}: «📱 QR на оплату» создаёт банк, об оплате он сообщает сам`
        : 'Подключён, но ключи не открываются на сервере — напишите в поддержку Tish. Пока работает QR клиники с суммой.'}</p>
      {data.webhookUrl && (
        <>
          <p className="hint small">Адрес для уведомлений банка — передайте менеджеру банка:</p>
          <p className="bank-url num">{data.webhookUrl}</p>
          <div className="actions">
            <button type="button" className="btn" onClick={() => void copyText(data.webhookUrl!).then(setCopied)}>{copied ? 'Скопировано' : 'Скопировать адрес'}</button>
            {admin && <button type="button" className="btn danger ghost" disabled={off.isPending}
              onClick={() => void ask('Отключить банк? Tish сотрёт ключи; «QR на оплату» снова будет QR клиники с суммой.', { ok: 'Отключить', danger: true })
                .then((ok) => ok && off.mutate())}>{off.isPending ? <><Spinner />Отключаем…</> : 'Отключить'}</button>}
          </div>
        </>
      )}
      {off.error && <p className="error" role="alert">{off.error.message}</p>}
    </section>
  )
}

function BankList({ data, admin }: { data: ClinicBank; admin: boolean }) {
  const [open, setOpen] = useState<string | null>(null)
  const providers = data.providers ?? []
  return (
    <section className="card-block" aria-label="Банки">
      <h3>Банк сам сообщает об оплате</h3>
      <p className="hint small">Банк создаёт QR на сумму приёма и сам сообщает Tish об оплате: в карточке «✅ Оплата пришла», в кассе — запись, сотрудникам — 🔔.
        Для этого нужен договор на QR-эквайринг с API и уведомлениями; напишите нам — подключим ваш банк.</p>
      <ul className="bank-list">
        {providers.map((p) => (
          <li key={p.code}>
            <div className="bank-row">
              <span>{p.name}{p.kind === 'AGGREGATOR' && <span className="hint small"> · один договор на все банки</span>}</span>
              {data.connected && data.provider === p.code ? <span className="integr-state on">Подключён ✓</span>
                : p.available && admin && !data.connected
                  ? <button type="button" className="btn small" onClick={() => setOpen(open === p.code ? null : p.code!)}>Подключить</button>
                  : !p.available && <span className="integr-state setup">скоро</span>}
            </div>
            {open === p.code && <ConnectForm provider={p} onDone={() => setOpen(null)} />}
          </li>
        ))}
      </ul>
    </section>
  )
}

function ConnectForm({ provider, onDone }: { provider: Provider; onDone: () => void }) {
  const client = useQueryClient()
  const [merchantId, setMerchant] = useState('')
  const [apiKey, setKey] = useState('')
  const [webhookSecret, setSecret] = useState('')
  const save = useMutation<ClinicBank, ApiError>({
    mutationFn: () => unwrap(api.PUT('/api/clinic/bank', { body: { provider: provider.code, merchantId, apiKey: apiKey || undefined, webhookSecret } })),
    onSuccess: (now) => { client.setQueryData(KEY, now); onDone() },
  })
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate() }
  const err = (f: string): string | undefined => save.error?.fieldErrors[f]
  return (
    <form className="form bank-form" aria-label={`Подключить ${provider.name}`} onSubmit={submit}>
      <label>Идентификатор мерчанта<input value={merchantId} onChange={(e) => setMerchant(e.target.value)} autoComplete="off" required /></label>
      {err('merchantId') && <p className="error small">{err('merchantId')}</p>}
      <label>Ключ API<input type="password" value={apiKey} onChange={(e) => setKey(e.target.value)} autoComplete="off" /></label>
      {err('apiKey') && <p className="error small">{err('apiKey')}</p>}
      <label>Секрет подписи уведомлений<input type="password" value={webhookSecret} onChange={(e) => setSecret(e.target.value)} autoComplete="off" required /></label>
      {err('webhookSecret') && <p className="error small">{err('webhookSecret')}</p>}
      {save.error && Object.keys(save.error.fieldErrors).length === 0 && <p className="error" role="alert">{save.error.message}</p>}
      <div className="actions">
        <button type="submit" className="btn primary" disabled={save.isPending}>{save.isPending ? <><Spinner />Подключаем…</> : 'Подключить'}</button>
        <button type="button" className="btn ghost" onClick={onDone}>Отмена</button>
      </div>
    </form>
  )
}
