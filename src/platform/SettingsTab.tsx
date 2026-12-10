import { HelpHint } from '../help/HelpHint'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ask } from '../lib/confirm'
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'

import { api, ApiError, unwrap, upload, type Schemas } from '../api/client'
import { platformModeInHash } from '../lib/route'
import { AgreementPanel, AgreementsBlock } from './OwnerTabs'
import { TariffsBlock } from './TariffsBlock'
import { CityDirectoryBox } from './CityDirectoryBox'
import { ProtocolsBox } from './ProtocolsBox'
import { usePlatformInfo } from '../api/platform'
import { PhoneInput } from '../clinic/PhoneInput'
import { phoneFromInput, phonesFromInput, phonesToInput, phoneToInput } from '../clinic/phone'
import { PhoneListInput } from '../clinic/PhoneListInput'
import { SaveBar } from '../layout/SaveBar'
import { useDirty } from '../lib/unsaved'
import { useBlobUrl } from '../lib/useBlobUrl'
import { InviteLink } from '../team/InviteLink'
import { Loading } from '../layout/Loading'
import { EmptyState } from '../layout/EmptyState'

type Info = Schemas['PlatformInfoInfo']
type PaySettings = Schemas['PayRequestsSettings']
type InfoQuery = ReturnType<typeof usePlatformInfo>

/** Якоря разделов: #/platform/settings/tariffs, #/platform/settings/contract (старые вкладки «Тарифы» и «Договор»). */
const anchorId = (key: string) => `platform-settings-${key}`

/**
 * «Настройки платформы» (владелец), с 2026-11-14 — тематическими карточками сеткой на всю ширину (на широком экране
 * в две колонки — общее правило crm.css, на телефоне — столбиком): тарифы и договор с клиниками (бывшие вкладки, во
 * всю строку), оплата для клиник, менеджеры, сведения о платформе и поддержка, группа врачей, ваши
 * входы в клиники. Пояснения — строкой и «?», не абзацами. Версия договора открывается карточкой справа.
 * Лимит ИИ по умолчанию, курс и НДС остались в «Расходе ИИ»: они в его расчёте и отчёте.
 */
export function SettingsTab({ header, onPanel }: { header: ReactNode; onPanel: (open: boolean) => void }) {
  const info = usePlatformInfo()
  const [opened, setOpenedState] = useState<number | null>(null)
  const setOpened = useCallback((id: number | null) => {
    setOpenedState(id)
    onPanel(id != null)
  }, [onPanel])
  const close = useCallback(() => setOpened(null), [setOpened])
  // Пришли по старому адресу «Тарифов» или «Договора» — к своему разделу
  const anchor = platformModeInHash('settings')
  useEffect(() => {
    if (!anchor) return
    const t = setTimeout(() => document.getElementById(anchorId(anchor))?.scrollIntoView?.({ block: 'start' }), 0)
    return () => clearTimeout(t)
  }, [anchor])
  return (
    <>
      <section className="schedule-main">
        {header}
        <TariffsBlock id={anchorId('tariffs')} />
        <AgreementsBlock id={anchorId('contract')} opened={opened} onOpen={setOpened} />
        <PaySettingsBox />
        <Managers />
        <InfoBox info={info} />
        <GroupBox info={info} />
        <AccessBox info={info} />
        <CityDirectoryBox />
        <ProtocolsBox id={anchorId('protocols')} />
      </section>
      {opened != null && <AgreementPanel id={opened} onClose={close} />}
    </>
  )
}

/** Тело PUT /api/platform/info — все поля разом: «Сведения» и «Группа врачей» сохраняют каждая своё, остальное — как на сервере. */
function infoBody(info: Info) {
  return {
    legalName: info.legalName ?? '', hosting: info.hosting ?? '', supportTelegram: info.supportTelegram ?? '', supportEmail: info.supportEmail ?? '',
    supportPhones: info.supportPhones ?? [], supportWhatsapp: info.supportWhatsapp ?? '', doctorsGroupUrl: info.doctorsGroupUrl ?? '',
  }
}

/** Карточка, чьё содержимое ждёт «Сведений о платформе»: пока грузятся — «Загрузка», ошибка — ею. */
function InfoCard({ title, label, info, children }: { title: ReactNode; label: string; info: InfoQuery; children: (info: Info) => ReactNode }) {
  return (
    <section className="card-block" aria-label={label}>
      <h2>{title}</h2>
      {info.isPending ? <Loading /> : info.error ? <p className="error">{info.error.message}</p> : children(info.data)}
    </section>
  )
}

function InfoBox({ info }: { info: InfoQuery }) {
  return (
    <InfoCard label="Поддержка и сведения о платформе" info={info} title={<>Поддержка и сведения о платформе<HelpHint title="Сведения о платформе">Это видят все
      сотрудники клиник в «Помощи»: «Конфиденциальность» и «Написать в Tish». Пустое поле — «уточняется».</HelpHint></>}>
      {(data) => <InfoForm info={data} />}
    </InfoCard>
  )
}

const FIELDS: [keyof Info, string, string][] = [
  ['legalName', 'Кто отвечает за платформу (ИП или компания, ИНН)', 'ИП Иванов И. И., ИНН 2xxxxxxxxxxxxx'],
  ['hosting', 'Где сервер', 'Германия, DigitalOcean'],
  ['supportTelegram', 'Telegram поддержки', '@nick'],
  ['supportEmail', 'Почта поддержки', 'support@tish.kg'],
]

function InfoForm({ info }: { info: Info }) {
  const client = useQueryClient()
  const [f, setF] = useState({
    legalName: info.legalName ?? '', hosting: info.hosting ?? '', supportTelegram: info.supportTelegram ?? '',
    supportEmail: info.supportEmail ?? '', supportPhones: phonesToInput(info.supportPhones), supportWhatsapp: phoneToInput(info.supportWhatsapp),
  })
  const { dirty, commit } = useDirty(f)
  const save = useMutation<Info, ApiError>({
    mutationFn: () => unwrap(api.PUT('/api/platform/info', {
      body: { ...infoBody(info), ...f, supportPhones: phonesFromInput(f.supportPhones), supportWhatsapp: phoneFromInput(f.supportWhatsapp) },
    })),
    onSuccess: (saved) => {
      commit()
      client.setQueryData(['platform-info'], saved)
    },
  })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    save.mutate()
  }
  const err = (k: string) => save.error?.fieldErrors[k]
  return (
    <form className="form narrow" aria-label="Сведения о платформе" onSubmit={submit}>
      {FIELDS.map(([key, label, placeholder]) => (
        <div key={key} className="field">
          <label className="field"><span>{label}</span>
            <input value={f[key as 'legalName' | 'hosting' | 'supportTelegram' | 'supportEmail']} maxLength={200} placeholder={placeholder} type={key === 'supportEmail' ? 'email' : 'text'}
              onChange={(e) => { save.reset(); setF({ ...f, [key]: e.target.value }) }} /></label>
          {err(key) && <p className="error">{err(key)}</p>}
        </div>
      ))}
      <div className="field"><span>Телефоны поддержки — первый главный</span>
        <PhoneListInput label="Телефон поддержки" values={f.supportPhones} onChange={(v) => { save.reset(); setF({ ...f, supportPhones: v }) }} /></div>
      {err('supportPhones') && <p className="error">{err('supportPhones')}</p>}
      <label className="field"><span>WhatsApp поддержки — пусто: кнопки WhatsApp на /go и /join нет</span>
        <PhoneInput label="WhatsApp поддержки" value={f.supportWhatsapp} onChange={(v) => { save.reset(); setF({ ...f, supportWhatsapp: v }) }} /></label>
      {err('supportWhatsapp') && <p className="error">{err('supportWhatsapp')}</p>}
      <SaveBar dirty={dirty} saving={save.isPending} saved={save.isSuccess} savedText="Сведения о платформе сохранены"
        error={save.error && (Object.values(save.error.fieldErrors)[0] ?? save.error.message)} />
    </form>
  )
}

/** Общая группа врачей Tish (V194): бот и «Помощь» показывают её кнопку только сотрудникам клиник. */
function GroupBox({ info }: { info: InfoQuery }) {
  return (
    <InfoCard label="Группа врачей и бот" info={info} title={<>Группа врачей и бот<HelpHint title="Группа врачей">Общая группа врачей Tish в Telegram:
      кнопку «Группа врачей» бот и «Помощь» показывают только сотрудникам клиник. Пусто — кнопок нет. Новости для группы владелец отправляет в боте.</HelpHint></>}>
      {(data) => <GroupForm info={data} />}
    </InfoCard>
  )
}

function GroupForm({ info }: { info: Info }) {
  const client = useQueryClient()
  const [url, setUrl] = useState(info.doctorsGroupUrl ?? '')
  const { dirty, commit } = useDirty(url)
  const save = useMutation<Info, ApiError>({
    mutationFn: () => unwrap(api.PUT('/api/platform/info', { body: { ...infoBody(info), doctorsGroupUrl: url } })),
    onSuccess: (saved) => {
      commit()
      client.setQueryData(['platform-info'], saved)
    },
  })
  return (
    <form className="form narrow" aria-label="Группа врачей" onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
      <label className="field"><span>Группа врачей в Telegram — пусто: кнопок группы в боте и «Помощи» нет</span>
        <input type="url" value={url} maxLength={200} placeholder="https://t.me/+…" onChange={(e) => { save.reset(); setUrl(e.target.value) }} /></label>
      {save.error?.fieldErrors.doctorsGroupUrl && <p className="error">{save.error.fieldErrors.doctorsGroupUrl}</p>}
      <SaveBar dirty={dirty} saving={save.isPending} saved={save.isSuccess} label="Сохранить ссылку" savedText="Ссылка на группу сохранена"
        error={save.error && (save.error.fieldErrors.doctorsGroupUrl ?? save.error.message)} />
    </form>
  )
}

function AccessBox({ info }: { info: InfoQuery }) {
  return (
    <InfoCard label="Ваши входы в клиники" info={info} title={<>Ваши входы в клиники<HelpHint title="Ваши входы в клиники">По договору (п. 3.6) клиника знает
      о каждом вашем входе. На пилоте можно выключить — включите, когда подключаете другие клиники.</HelpHint></>}>
      {(data) => <AccessToggles info={data} />}
    </InfoCard>
  )
}

/** Входы владельца в клиники: журнал, сообщение админам, только по разрешению клиники. Сохраняются сразу. */
function AccessToggles({ info }: { info: Info }) {
  const client = useQueryClient()
  const set = useMutation<Info, ApiError, { log: boolean; alert: boolean; grant: boolean }>({
    mutationFn: (body) => unwrap(api.PUT('/api/platform/info/access', { body })),
    onSuccess: (saved) => client.setQueryData(['platform-info'], saved),
  })
  const now = { log: Boolean(info.accessLog), alert: Boolean(info.accessNotify), grant: Boolean(info.accessRequiresGrant) }
  const box = (key: keyof typeof now, label: string) => (
    <label className="check"><input type="checkbox" checked={now[key]} disabled={set.isPending}
      onChange={(e) => set.mutate({ ...now, [key]: e.target.checked })} /> {label}</label>
  )
  return (
    <div className="form narrow">
      {box('log', 'Записывать мои входы в клиники — руководитель видит журнал в «Помощь → Конфиденциальность»')}
      {box('alert', 'Сообщать руководителям клиники в бот о каждом моём входе')}
      {box('grant', 'Входить только по разрешению клиники — без него только аварийный вход (всегда в журнал и с сообщением). Клиника №1 — без разрешения')}
      {set.error && <p className="error" role="alert">{set.error.message}</p>}
    </div>
  )
}

/** «Оплата для клиник»: как перевести, реквизиты для счёта PDF и QR — это видят админы в «Тариф и оплата». */
function PaySettingsBox() {
  const st = useQuery({ queryKey: ['platform-pay-settings'], queryFn: () => unwrap(api.GET('/api/platform/pay-settings')) })
  return (
    <section className="card-block">
      <h2>Оплата для клиник<HelpHint title="Оплата для клиник">Это видят руководители клиник в «Тариф и оплата → Оплатить». После перевода они жмут «Я оплатил» — вам придёт сообщение
        в бот, подтвердите в «Клиниках».</HelpHint></h2>
      {st.isPending ? <Loading /> : st.error ? <p className="error">{st.error.message}</p> : <PayForm st={st.data} />}
    </section>
  )
}

function PayForm({ st }: { st: PaySettings }) {
  const client = useQueryClient()
  const onSaved = (s: PaySettings) => client.setQueryData(['platform-pay-settings'], s)
  const [details, setDetails] = useState(st.details ?? '')
  const [requisites, setRequisites] = useState(st.requisites ?? '')
  const { dirty, commit } = useDirty({ details, requisites })
  const qr = useBlobUrl(st.hasQr ? '/api/platform/pay-settings/qr' : null)
  const save = useMutation<PaySettings, ApiError>({
    mutationFn: () => unwrap(api.PUT('/api/platform/pay-settings', { body: { details, requisites } })),
    onSuccess: (s) => {
      commit()
      onSaved(s)
    },
  })
  const addQr = useMutation<PaySettings, ApiError, File>({
    mutationFn: (file) => {
      const body = new FormData()
      body.append('file', file)
      return upload('/api/platform/pay-settings/qr', body)
    },
    onSuccess: onSaved,
  })
  const dropQr = useMutation<PaySettings, ApiError>({
    mutationFn: () => unwrap(api.DELETE('/api/platform/pay-settings/qr')),
    onSuccess: onSaved,
  })
  const error = addQr.error ?? dropQr.error
  return (
    <div className="form narrow">
      <label className="field"><span>Как перевести (номер, банк, получатель)</span>
        <textarea rows={3} maxLength={1000} value={details} placeholder={'MBank: 0555 123 456 (Иван И.)\nЭлсом: 0700 123 456'} onChange={(e) => { save.reset(); setDetails(e.target.value) }} /></label>
      <label className="field"><span>Реквизиты для счёта PDF (ИНН, банк, счёт)</span>
        <textarea rows={4} maxLength={1000} value={requisites} placeholder={'ИНН 2xxxxxxxxxxxxx\nБанк: ОАО «…», БИК 1xxxxx\nр/с 1xxxxxxxxxxxxxxx'} onChange={(e) => { save.reset(); setRequisites(e.target.value) }} /></label>
      <SaveBar dirty={dirty} saving={save.isPending} saved={save.isSuccess} label="Сохранить способы оплаты" savedText="Способы оплаты сохранены"
        error={save.error && (save.error.fieldErrors.details ?? save.error.fieldErrors.requisites ?? save.error.message)} onSave={() => save.mutate()} />
      <h3>QR для оплаты</h3>
      {qr && qr !== 'error' ? <img className="pay-qr" src={qr.url} alt="QR для оплаты" />
        : !st.hasQr && <p className="hint">QR не загружен. Сохраните QR из приложения банка картинкой и загрузите сюда.</p>}
      <div className="actions">
        <label className="btn">{st.hasQr ? 'Заменить QR' : 'Загрузить QR'}
          <input type="file" className="sr-only" accept="image/jpeg,image/png" aria-label="QR для оплаты"
            onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) addQr.mutate(file) }} /></label>
        {st.hasQr && <button type="button" className="btn ghost" disabled={dropQr.isPending} onClick={() => void ask('Убрать QR?').then((ok) => ok && dropQr.mutate())}>Убрать QR</button>}
      </div>
      {error && <p className="error" role="alert">{error.fieldErrors.file ?? error.message}</p>}
    </div>
  )
}

/** Менеджеры платформы: видят клиники и цифры, заводят клиники и приглашают админов. Пациентов не видят. */
function Managers() {
  const client = useQueryClient()
  const list = useQuery({ queryKey: ['platform-managers'], queryFn: () => unwrap(api.GET('/api/platform/managers')) })
  const [name, setName] = useState('')
  const invite = useMutation<Schemas['DoctorInvitesInvite'], ApiError>({
    mutationFn: () => unwrap(api.POST('/api/platform/managers/invite', { body: { fullName: name } })),
  })
  const remove = useMutation<unknown, ApiError, number>({
    mutationFn: (telegramId) => unwrap(api.DELETE('/api/platform/managers/{telegramId}', { params: { path: { telegramId } } })),
    onSuccess: () => client.invalidateQueries({ queryKey: ['platform-managers'] }),
  })
  return (
    <section className="card-block">
      <h2>Менеджеры платформы<HelpHint title="Менеджеры платформы">Менеджер видит клиники и их цифры, заводит клиники и приглашает их руководителей. Пациентов и медкарт не видит.</HelpHint></h2>
      {list.error && <p className="error" role="alert">Менеджеры не загрузились: {list.error.message}</p>}
      {/* Имя и «Убрать» — одной строкой (таблица на телефоне клала кнопку отдельной строкой под имя) */}
      {list.data?.length ? (
        <ul className="materials-list" aria-label="Менеджеры">
          {list.data.map((m) => (
            <li key={m.telegramId}>
              <span className="strong">{m.fullName || `Telegram ${m.telegramId}`}</span>
              <button type="button" className="btn small" data-tone="bad" disabled={remove.isPending}
                onClick={() => void ask(`Убрать менеджера «${m.fullName ?? m.telegramId}»?`).then((ok) => ok && remove.mutate(m.telegramId))}>Убрать</button>
            </li>
          ))}
        </ul>
      ) : list.isPending ? <Loading /> : !list.error && <EmptyState compact title="Менеджеров пока нет" />}
      {remove.error && <p className="error">{remove.error.message}</p>}
      {invite.data?.token ? <InviteLink start={`mgr_${invite.data.token}`} name={name.trim()} toWhom="менеджеру" /> : (
        <form className="form narrow" aria-label="Пригласить менеджера" onSubmit={(e) => { e.preventDefault(); invite.mutate() }}>
          <label className="field"><span>Имя менеджера</span><input value={name} required maxLength={100} onChange={(e) => setName(e.target.value)} /></label>
          {invite.error && <p className="error" role="alert">{invite.error.fieldErrors.fullName ?? invite.error.message}</p>}
          <button type="submit" className="btn" disabled={invite.isPending}>Создать ссылку</button>
        </form>
      )}
    </section>
  )
}

