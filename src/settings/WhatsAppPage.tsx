import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { Loading, Spinner } from '../layout/Loading'
import { copyText } from '../lib/clipboard'
import { ask } from '../lib/confirm'
import { embeddedSignup, type SignupConfig } from '../lib/embeddedSignup'
import { qrSvg, useQr } from '../lib/qr'
import { QrSvg } from '../lib/QrSvg'
import { shortDate } from '../lib/time'
import { kindText, statusText, statusTone, templateStatusText, useClinicWhatsApp, WHATSAPP_KEY, type AutoKind, type ClinicWhatsApp } from '../lib/whatsapp'
import { SubHeader } from './SubHeader'

type Disconnected = Schemas['WhatsAppAdminDisconnected']

type Kinds = { confirmation: boolean; reminder: boolean; soon: boolean; auto?: AutoKind[] }

const KINDS: [keyof Kinds, string, string][] = [
  ['confirmation', 'Вы записаны', 'Сразу после записи сотрудником или подтверждения заявки: дата, время, врач, адрес.'],
  ['reminder', 'Напоминание накануне', 'Вечером накануне, с кнопками «✅ Приду», «🔁 Перенести», «❌ Отменить» — ответ сразу меняет запись.'],
  ['soon', 'За 2 часа', '«⏰ Ждём вас сегодня в …» с адресом и телефоном.'],
]

/**
 * Этап 3 (ADR 0013 бэкенда): что Tish шлёт сам тем, кого нет в боте, вместо «WhatsApp вручную» и очередей «WhatsApp по очереди».
 * Третье — рекламное (Meta берёт дороже, пациент может ответить «Стоп»).
 */
const AUTO: [AutoKind, string, string, boolean][] = [
  ['DEBT', 'Напоминание о долге', 'Кнопка «WhatsApp» в «Должниках» отправляет сама, QR для оплаты — картинкой.', false],
  ['DOCUMENTS', 'Отправить пациенту', 'Квитанция, акт, памятка, сообщение врача и план из карточки приёма — одной кнопкой.', false],
  ['PLAN', 'План лечения', '«📤 Отправить план пациенту» → WhatsApp: ссылкой, картинкой или PDF.', false],
  ['WAITLIST', 'Лист ожидания', 'Освободилось время — пациентам из листа уходит ссылка на запись.', false],
  ['REVIEW', 'Оценка приёма', 'Через 2 часа после приёма — ссылка «Оцените приём» (не с 21:00 до 9:00).', false],
  ['RECALL', 'Позвать снова', 'Приглашения вернуться — и вручную, и автоматические.', true],
  ['GROUP', 'Сообщения группам', 'Без очереди «WhatsApp по очереди»: уходят сами, как в бот.', true],
  ['BIRTHDAY', 'День рождения', 'Поздравление кнопкой и утром само (если включено в «Днях рождения»).', true],
]

const TEMPLATES: [string, string][] = [
  ['CONFIRMATION', 'Вы записаны'], ['REMINDER', 'Напоминание накануне'], ['SOON', 'За 2 часа'],
  ['DEBT', 'Долг'], ['DOCUMENTS', 'Документ со ссылкой'], ['MEMO', '«Показать» (памятка и др.)'], ['PLAN', 'План лечения'],
  ['WAITLIST', 'Лист ожидания'], ['REVIEW', 'Оценка'], ['RECALL', 'Позвать снова · реклама'], ['GROUP', 'Новости · реклама'],
  ['BIRTHDAY', 'День рождения · реклама'],
]

/**
 * «Настройки → Сообщения пациентам → WhatsApp» (меняет руководитель): официальный WhatsApp клиники через Tish. Не подключён — что это и как
 * подключить (через владельца Tish). Подключён — номер, какие сообщения слать, статусы шаблонов Meta и последние 20
 * сообщений со статусами. Ни имён, ни номеров пациентов здесь нет.
 */
export function WhatsAppPage({ onBack }: { onBack: () => void }) {
  const client = useQueryClient()
  const wa = useClinicWhatsApp()
  const save = useMutation<ClinicWhatsApp, ApiError, Kinds>({
    mutationFn: (body) => unwrap(api.PUT('/api/clinic/whatsapp', { body })),
    onSuccess: (now) => client.setQueryData(WHATSAPP_KEY, now),
  })
  const submit = useMutation<ClinicWhatsApp, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/clinic/whatsapp/templates')),
    onSuccess: (now) => client.setQueryData(WHATSAPP_KEY, now),
  })
  const refresh = useMutation<ClinicWhatsApp, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/clinic/whatsapp/templates/refresh')),
    onSuccess: (now) => client.setQueryData(WHATSAPP_KEY, now),
  })
  const ai = useMutation<ClinicWhatsApp, ApiError, boolean>({
    mutationFn: (on) => unwrap(api.PUT('/api/clinic/whatsapp/ai', { body: { on } })),
    onSuccess: (now) => client.setQueryData(WHATSAPP_KEY, now),
  })
  const voice = useMutation<ClinicWhatsApp, ApiError, boolean>({
    mutationFn: (on) => unwrap(api.PUT('/api/clinic/whatsapp/voice', { body: { on } })),
    onSuccess: (now) => client.setQueryData(WHATSAPP_KEY, now),
  })
  const flow = useMutation<ClinicWhatsApp, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/clinic/whatsapp/flow')),
    onSuccess: (now) => client.setQueryData(WHATSAPP_KEY, now),
  })
  // «Отключить WhatsApp» (ADR 0016 бэкенда, дополнение): отписка у Meta и стёртые секреты; Meta не ответила — предупреждение
  const [warning, setWarning] = useState<string | null>(null)
  const disconnect = useMutation<Disconnected, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/clinic/whatsapp/disconnect')),
    onSuccess: (done) => {
      client.setQueryData(WHATSAPP_KEY, done.view)
      setWarning(done.warning ?? null)
    },
  })
  const data = wa.data
  const error = save.error ?? submit.error ?? refresh.error ?? ai.error ?? voice.error ?? flow.error ?? disconnect.error
  return (
    <section className="schedule-main">
      <SubHeader title="WhatsApp" onBack={onBack} />
      {wa.isPending && <Loading />}
      {wa.error && <p className="error">{wa.error.message}</p>}
      {data && <ModeBlock data={data} />}
      {data?.mode === 'DOCTORS' && <DoctorNumbers data={data} />}
      {disconnect.isSuccess && data && !data.clinicNumber && (
        <p className="tone-ok" role="status">WhatsApp отключён: Tish больше не пишет с номера клиники, ключи доступа стёрты.</p>
      )}
      {warning && <p className="tone-wait small" role="alert">{warning}</p>}
      {data && !data.clinicNumber && <NotConnected data={data} onConnected={(now) => { setWarning(null); disconnect.reset(); client.setQueryData(WHATSAPP_KEY, now) }} />}
      {data?.connected && (
        <>
          {data.clinicNumber && data.tokenInvalid && <TokenReset data={data} onConnected={(now) => { setWarning(null); client.setQueryData(WHATSAPP_KEY, now) }} />}
          {data.clinicNumber && <section className="card-block" aria-label="Подключение">
            <p><strong>Подключён</strong>{data.displayPhone && <> · <span className="num">{data.displayPhone}</span></>}</p>
            <p className="hint small">Пациентам, кого нет в Telegram-боте, Tish пишет сам с этого номера. Кто в боте — получает в Telegram, как раньше.
              В сообщениях нет имени пациента и услуг: только «приём у стоматолога», время, врач, адрес и телефон.</p>
            {data.embedded && <p className="hint small">Подключён кнопкой «Подключить WhatsApp»{data.coexistence
              ? ' · номер остаётся и в приложении WhatsApp Business на телефоне клиники: ответы из приложения пациент тоже видит' : ''}.</p>}
            {data.coexistence && <p className="hint small">Ответили пациенту из приложения на телефоне — вопрос в «Пациенты → Вопросы» станет
              отвеченным, а ИИ и меню 3 часа этому пациенту не отвечают: разговор ведёт человек.</p>}
            <div className="actions">
              {data.embedded ? (
                <button type="button" className="btn danger ghost" disabled={disconnect.isPending}
                  onClick={() => void ask(`Отключить WhatsApp ${data.displayPhone ?? ''}? Tish перестанет писать пациентам с этого номера и стерёт ключи доступа. ${data.coexistence
                    ? 'Номер останется в приложении WhatsApp Business.' : 'Номер снимем с WhatsApp Cloud API — его можно будет снова подключить кнопкой.'}`,
                  { ok: 'Отключить', danger: true }).then((ok) => ok && disconnect.mutate())}>
                  {disconnect.isPending ? <><Spinner />Отключаем…</> : 'Отключить WhatsApp'}</button>
              ) : <p className="hint small">Подключён через владельца Tish — отключить: напишите в поддержку Tish.</p>}
            </div>
          </section>}
          <section className="card-block form" aria-label="ИИ-администратор">
            <h3>ИИ-администратор в WhatsApp</h3>
            <label className="check">
              <input type="checkbox" checked={data.aiAnswers} disabled={ai.isPending} onChange={(e) => ai.mutate(e.target.checked)} />
              <span><strong>ИИ отвечает на вопросы в WhatsApp</strong><span className="hint"> — цены, часы, адрес, как записаться; только по данным
                клиники, без советов о лечении. Под ответом — «📅 Записаться», «🗓 Моя запись», «👤 Администратор». Острые симптомы, жалобы
                и «позовите человека» — сразу в «Пациенты → Вопросы».</span></span>
            </label>
            {data.aiAnswers && !data.aiReady && <p className="tone-wait small" role="status">Пока не отвечает: включите «ИИ отвечает пациентам» в «Настройки → ИИ».
              До тех пор вопросы идут сотрудникам, как раньше.</p>}
          </section>
          {data.voiceAvailable && (
            <section className="card-block form" aria-label="Голосовые сообщения">
              <h3>Голосовые сообщения</h3>
              <label className="check">
                <input type="checkbox" checked={data.voiceText} disabled={voice.isPending} onChange={(e) => voice.mutate(e.target.checked)} />
                <span><strong>Распознавать голосовые</strong><span className="hint"> — голосовое пациента превращается в текст: в «Пациенты →
                  Вопросы» под плеером видна расшифровка, а Tish отвечает на него как на текст («записаться» голосом — ссылка на запись,
                  ИИ-администратор — если включён). Не распознал — голосовое придёт вам, как сейчас.</span></span>
              </label>
              <p className="hint small">Звук уходит во внешний сервис распознавания речи — это передача персональных данных: включайте, если
                в согласии пациента на обработку данных это есть (ГАЗПД). Русский распознаётся хорошо, кыргызский — хуже.</p>
            </section>
          )}
          {data.flow && <FlowBlock flow={data.flow} busy={flow.isPending} onPublish={() => flow.mutate()} />}
          {data.bookingLink && <BookingLink link={data.bookingLink} />}
          <CostBlock data={data} />
          <section className="card-block form" aria-label="Что отправлять">
            <h3>Что отправлять</h3>
            {KINDS.map(([key, title, hint]) => (
              <label key={key} className="check">
                <input type="checkbox" checked={Boolean(data[key])} disabled={save.isPending}
                  onChange={(e) => save.mutate({ confirmation: data.confirmation, reminder: data.reminder, soon: data.soon, [key]: e.target.checked })} />
                <span><strong>{title}</strong><span className="hint"> — {hint}</span></span>
              </label>
            ))}
          </section>
          <section className="card-block form" aria-label="Отправлять само">
            <h3>Отправлять само вместо «WhatsApp вручную»</h3>
            <p className="hint small">Пациентам без Telegram-бота Tish отправит сам. Если пациент писал клинике за последние сутки — обычным сообщением
              с картинками; иначе — проверенным Meta шаблоном без медданных: ссылка на квитанцию, план или оплату, а памятка — после кнопки «📩 Показать».
              Выключено — как раньше: откроется WhatsApp на вашем телефоне.</p>
            {AUTO.map(([kind, title, hint, ad]) => (
              <label key={kind} className="check">
                <input type="checkbox" checked={Boolean(data.auto?.includes(kind))} disabled={save.isPending}
                  onChange={(e) => {
                    const on = e.target.checked
                    const apply = () => save.mutate({
                      confirmation: data.confirmation, reminder: data.reminder, soon: data.soon,
                      auto: on ? [...(data.auto ?? []), kind] : (data.auto ?? []).filter((k) => k !== kind),
                    })
                    // Рекламные выключены по умолчанию: включить — только поняв цену (Meta берёт за каждое с карты клиники)
                    if (on && ad) {
                      void ask(`Включить «${title}»? Рекламные сообщения платные — ≈ ${data.cost.marketingSom} сом за сообщение, Meta списывает с карты клиники.`,
                        { ok: 'Включить' }).then((ok) => ok && apply())
                    }
                    else apply()
                  }} />
                <span><strong>{title}</strong>{ad && <span className="hint small"> · реклама</span>}<span className="hint"> — {hint}</span></span>
              </label>
            ))}
            <p className="hint small">Рекламные выключены, пока вы не включите: Meta берёт за каждое ≈ {data.cost.marketingSom} сом. Пациент может ответить «Стоп» или нажать «Не присылать» — тогда рекламные
              ему больше не придут, а напоминания и документы придут.</p>
          </section>
          {data.clinicNumber && <section className="card-block" aria-label="Шаблоны">
            <h3>Шаблоны сообщений</h3>
            <p className="hint small">WhatsApp разрешает клинике писать первой только текстами, которые проверила Meta (обычно от минут до суток).
              Пока шаблон не утверждён, это сообщение не уходит. Кыргызский не утверждён — пациенту уйдёт русский.</p>
            <table className="wa-table">
              <thead><tr><th>Сообщение</th><th>Русский</th><th>Кыргызский</th></tr></thead>
              <tbody>
                {TEMPLATES.map(([kind, title]) => (
                  <tr key={kind}>
                    <td>{title}</td>
                    {['ru', 'ky_KG'].map((lang) => {
                      const t = data.templates?.find((x) => x.kind === kind && x.lang === lang)
                      return <td key={lang} className={`tone-${t?.status === 'APPROVED' ? 'ok' : t?.status === 'REJECTED' || t?.status === 'ERROR' ? 'bad' : 'hint'}`}
                        title={t?.reason ?? undefined}>{templateStatusText(t?.status)}</td>
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="actions">
              <button type="button" className="btn" disabled={submit.isPending} onClick={() => submit.mutate()}>
                {submit.isPending ? <><Spinner />Отправляем…</> : 'Отправить шаблоны на проверку'}</button>
              <button type="button" className="btn ghost" disabled={refresh.isPending} onClick={() => refresh.mutate()}>Обновить статусы</button>
            </div>
          </section>}
          <section className="card-block" aria-label="Последние сообщения">
            <h3>Последние сообщения</h3>
            {!data.recent?.length ? <p className="hint">Сообщений ещё не было.</p> : (
              <table className="wa-table">
                <thead><tr><th>Когда</th><th>Что</th><th>Статус</th></tr></thead>
                <tbody>
                  {data.recent.map((m) => (
                    <tr key={m.id}>
                      <td className="num">{shortDate(m.createdAt!, true)}</td>
                      <td>{kindText(m.kind)}</td>
                      <td className={`tone-${statusTone(m.status)}`}>{statusText(m.status)}{m.status === 'FAILED' && m.errorCode != null && <span className="hint"> · код {m.errorCode}</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}
      {error && <p className="error" role="alert">{error.message}</p>}
    </section>
  )
}

type Flow = NonNullable<ClinicWhatsApp['flow']>

/**
 * «Форма записи в WhatsApp» (WhatsApp Flows, ADR 0015 бэкенда): «📅 Записаться» открывает форму прямо в чате — врач, услуга,
 * день, время, имя; номер подтверждён WhatsApp. Не опубликована — пациент получает ссылку на запись, как раньше.
 */
function FlowBlock({ flow, busy, onPublish }: { flow: Flow; busy: boolean; onPublish: () => void }) {
  return (
    <section className="card-block" aria-label="Форма записи в WhatsApp">
      <h3>Форма записи в WhatsApp</h3>
      <p className="hint small">Пациент жмёт «📅 Записаться» — форма открывается прямо в WhatsApp: врач, услуга, день, свободное время и имя.
        Заявка приходит в расписание с пометкой «из WhatsApp», как по ссылке. Пока форма не опубликована — пациенту уходит ссылка на запись.
        Форма говорит на языке чата: по-русски или по-кыргызски. Публиковали раньше — нажмите «Опубликовать заново», чтобы появился кыргызский.</p>
      <p>{flow.published
        ? <span className="tone-ok">Опубликована{flow.publishedAt && <> · <span className="num">{shortDate(flow.publishedAt, true)}</span></>}</span>
        : <span className="hint">Не опубликована</span>}</p>
      {flow.error && <p className="tone-bad small" role="alert">Meta не приняла форму: {flow.error}</p>}
      {flow.blocker
        ? <p className="tone-wait small">{flow.blocker}</p>
        : (
          <div className="actions">
            <button type="button" className="btn" disabled={busy} onClick={onPublish}>
              {busy ? <><Spinner />Публикуем…</> : flow.published ? 'Опубликовать заново' : 'Опубликовать форму записи'}</button>
          </div>
        )}
    </section>
  )
}

/**
 * Meta сбросила токен (ADR 0016 бэкенда, дополнение: 60 дней по шаблону, смена пароля, отзыв доступа) — WhatsApp не работает.
 * Наверху экрана, с той же кнопкой «Подключить WhatsApp»: новое подключение кнопкой снимает отметку, номер и переписка остаются.
 */
function TokenReset({ data, onConnected }: { data: ClinicWhatsApp; onConnected: (now: ClinicWhatsApp) => void }) {
  return (
    <section className="card-block" aria-label="WhatsApp отключился">
      <p className="notice tone-bad" role="alert"><span><strong>WhatsApp клиники отключился: Meta сбросила доступ.</strong> Пока не
        подключите заново, пациенты не получают сообщений Tish, а их ответы не приходят в Tish.</span></p>
      {data.signup
        ? <><p className="hint">Нажмите «Подключить WhatsApp» — это минута, номер и переписка сохранятся.</p>
          <ConnectButton config={data.signup} onConnected={onConnected} /></>
        : <p className="hint">Напишите в поддержку Tish — подключим заново, номер и переписка сохранятся.</p>}
    </section>
  )
}

function NotConnected({ data, onConnected }: { data: ClinicWhatsApp; onConnected: (now: ClinicWhatsApp) => void }) {
  if (data.mode === 'DOCTORS') {
    // Свой номер у каждого врача: номер клиники — запасной, необязательный
    return (
      <section className="card-block" aria-label="Номер клиники">
        <h3>Номер клиники <span className="hint small">— необязательно</span></h3>
        <p className="hint small">Если подключить, с него Tish напишет пациентам врачей, у которых своего номера нет.</p>
        {data.signup ? <ConnectButton config={data.signup} onConnected={onConnected} /> : <p className="hint small">Подключение — через владельца Tish.</p>}
      </section>
    )
  }
  return (
    <section className="card-block" aria-label="Не подключён">
      <p><strong>Не подключён</strong></p>
      <p className="hint">Tish может сам писать пациентам в WhatsApp с номера клиники — официально, через WhatsApp от Meta: «Вы записаны»,
        напоминание накануне с кнопками «Приду / Перенести / Отменить» (ответ сразу меняет запись в расписании) и «Ждём вас» за 2 часа.
        Видно, доставлено ли и прочитано ли сообщение. Пациенты в Telegram-боте получают сообщения там, как сейчас.</p>
      <p className="hint">Нужны: номер для WhatsApp (новая SIM-карта), аккаунт Meta на клинику и карта для оплаты Meta (около $5–10 в месяц) — это плата Meta за сообщения, сам Tish бесплатный.</p>
      {data.signup
        ? <ConnectButton config={data.signup} onConnected={onConnected} />
        : <p><strong>Подключение — через владельца Tish.</strong> {data.available ? '' : 'Пока подключение готовится, напоминайте как раньше: «Напомнить в WhatsApp» в карточке приёма.'}</p>}
    </section>
  )
}

/**
 * «Подключить WhatsApp» (Embedded Signup, ADR 0016 бэкенда): окно Meta — клиника входит в Facebook, выбирает портфель, номер и
 * оплату; Tish получает одноразовый код и сам подключает номер. Кнопки нет, пока владелец Tish не задал приложение (WHATSAPP_ES_*).
 */
function ConnectButton({ config, onConnected }: { config: SignupConfig; onConnected: (now: ClinicWhatsApp) => void }) {
  const [note, setNote] = useState<string | null>(null)
  const connect = useMutation<ClinicWhatsApp | null, ApiError | Error>({
    mutationFn: async () => {
      setNote(null)
      let result
      try {
        result = await embeddedSignup(config)
      }
      catch {
        throw new Error('Окно Meta не открылось — обновите страницу или попробуйте с компьютера.')
      }
      if (result.kind === 'failed') throw new Error(result.text)
      if (result.kind === 'cancelled') {
        setNote(result.text)
        return null
      }
      // coexistence — из окна Meta: номер остался в приложении WhatsApp Business, Tish не регистрирует его заново
      return unwrap(api.POST('/api/clinic/whatsapp/signup', {
        body: { code: result.code, wabaId: result.wabaId, phoneNumberId: result.phoneNumberId, coexistence: result.coexistence },
      }))
    },
    onSuccess: (now) => { if (now) onConnected(now) },
  })
  return (
    <div className="form">
      <div className="actions">
        <button type="button" className="btn primary" disabled={connect.isPending} onClick={() => connect.mutate()}>
          {connect.isPending ? <><Spinner />Подключаем…</> : 'Подключить WhatsApp'}</button>
      </div>
      <p className="hint small">Откроется окно Meta: войдите в Facebook, выберите или создайте бизнес-аккаунт, номер и карту оплаты Meta.
        Остальное Tish сделает сам.</p>
      <p className="hint small"><strong>Номер уже в приложении WhatsApp Business?</strong> В окне Meta выберите «подключить
        существующий аккаунт WhatsApp Business» — номер останется в приложении: администратор отвечает с телефона, а Tish пишет
        напоминания с того же номера. Держите приложение открытым, пока идёт подключение.</p>
      {note && <p className="hint small" role="status">{note}</p>}
      {connect.error && <p className="error" role="alert">{connect.error.message}</p>}
    </div>
  )
}

/** Куда поставить ссылку «Записаться в WhatsApp». */
const LINK_TIPS = [
  'Instagram — «Изменить профиль» → «Ссылки»',
  '2ГИС и Google Карты — кнопка «Написать» или поле «Сайт»',
  'QR — на ресепшн, визитки, листовки',
]

/**
 * «Запись через WhatsApp» (этап 2, ADR 0012 бэкенда): ссылка wa.me с готовым текстом «Записаться» — пациент жмёт «Отправить», Tish
 * отвечает ссылкой на запись (номер подтверждён WhatsApp) и кнопками «Моя запись», «Вопрос». Копировать, QR и куда поставить.
 * Номеров пациентов здесь нет — только номер клиники.
 */
function BookingLink({ link }: { link: string }) {
  const [copied, setCopied] = useState<boolean | null>(null)
  return (
    <section className="card-block" aria-label="Запись через WhatsApp">
      <h3>Запись через WhatsApp</h3>
      <p className="hint small">Пациент открывает ссылку — в WhatsApp уже набрано «Записаться». Tish сразу отвечает личной ссылкой на запись:
        номер подтверждён WhatsApp, звонить для проверки не нужно. Заявка придёт в расписание с пометкой «из WhatsApp». На любое сообщение
        клиника отвечает кнопками «📅 Записаться», «🗓 Моя запись», «❓ Вопрос»; вопросы — в «Пациенты → Вопросы».</p>
      <div className="doctor-link-row">
        <div className="doctor-link-main">
          <a className="doctor-link-url" href={link} target="_blank" rel="noopener noreferrer">{link.replace(/^https?:\/\//, '').replace(/\?.*$/, '?text=Записаться')}</a>
          <div className="actions">
            <button type="button" className="btn primary" onClick={() => void copyText(link).then(setCopied)}>Скопировать</button>
            <a className="btn" href={link} target="_blank" rel="noopener noreferrer">Проверить</a>
          </div>
          {copied != null && (copied
            ? <p className="tone-ok small" role="status">Ссылка скопирована</p>
            : <p className="hint small" role="status">Скопировать не получилось — нажмите на ссылку и удерживайте, затем «Копировать»</p>)}
          <ul className="doctor-link-tips">{LINK_TIPS.map((tip) => <li key={tip}>{tip}</li>)}</ul>
        </div>
        <LinkQr link={link} />
      </div>
      <p className="hint small">Сколько записей пришло — «Аналитика → Пациенты от Tish», строка «Чат WhatsApp».</p>
    </section>
  )
}

/** QR ссылки и «Скачать QR» (SVG — чётко печатается любого размера). */
function LinkQr({ link }: { link: string }) {
  const qr = useQr(link)
  if (qr === 'error') return <p className="hint small">QR не открылся — обновите страницу.</p>
  if (!qr) return <Spinner />
  const download = () => {
    const url = URL.createObjectURL(new Blob([qrSvg(qr)], { type: 'image/svg+xml' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'tish-qr-whatsapp.svg'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <div className="doctor-link-qr">
      <div className="login-qr-plate"><QrSvg qr={qr} label="QR-код записи через WhatsApp" /></div>
      <button type="button" className="btn small ghost" onClick={download}>Скачать QR</button>
    </div>
  )
}

type Mode = ClinicWhatsApp['mode']

const MODES: [Mode, string, string][] = [
  ['CLINIC', 'Один номер клиники (для регистратора)', 'Все сообщения пациентам — с одного номера; вопросы видят регистратура и руководитель.'],
  ['DOCTORS', 'Свой номер у каждого врача', 'Врач подключает свой номер в «Мой профиль» → «Мой WhatsApp»: напоминания о его приёмах — с его номера, вопросы на его номер видит он.'],
]

/**
 * «Как клиника пишет пациентам» (V440 бэкенда): один номер клиники или свой номер у каждого врача — для клиник из врачей, которые
 * работают сами и записывают на свой номер. Меняет руководитель (остальным сервер ответит 403 — у них переключатель выключен).
 */
function ModeBlock({ data }: { data: ClinicWhatsApp }) {
  const client = useQueryClient()
  const set = useMutation<ClinicWhatsApp, ApiError, Mode>({
    mutationFn: (mode) => unwrap(api.PUT('/api/clinic/whatsapp/mode', { body: { mode } })),
    onSuccess: (now) => client.setQueryData(WHATSAPP_KEY, now),
  })
  // Пока WhatsApp не настроен на сервере и номера нет — выбирать нечего
  if (!data.available && !data.signup && data.mode === 'CLINIC') return null
  return (
    <section className="card-block form" aria-label="С какого номера писать">
      <h3>С какого номера писать пациентам</h3>
      {MODES.map(([mode, title, hint]) => (
        <label key={mode} className="check wa-mode">
          <input type="radio" name="wa-mode" checked={data.mode === mode} disabled={set.isPending}
            onChange={() => set.mutate(mode)} />
          <span><strong>{title}</strong><span className="hint"> — {hint}</span></span>
        </label>
      ))}
      {set.error && <p className="error" role="alert">{set.error.message}</p>}
    </section>
  )
}

type DoctorLine = ClinicWhatsApp['doctors'][number]

/** Состояние номера врача словами. */
function lineState(d: DoctorLine): [string, 'ok' | 'bad' | 'wait'] {
  if (!d.active) return ['врач скрыт — номер не используется', 'wait']
  if (d.tokenInvalid) return ['Meta сбросила доступ — врачу подключить заново', 'bad']
  if (!d.working) return ['не работает', 'bad']
  if (d.approved < d.total) return [`работает · шаблоны: утверждено ${d.approved} из ${d.total}`, 'wait']
  return ['работает', 'ok']
}

/**
 * «Номера врачей» (режим «Свой номер у каждого врача»): у кого подключён, работает ли и «Отключить» (врач ушёл, сменил номер).
 * Подключает врач сам в «Мой профиль» — здесь только подсказка, второго пути подключения нет.
 */
function DoctorNumbers({ data }: { data: ClinicWhatsApp }) {
  const client = useQueryClient()
  const [warning, setWarning] = useState<string | null>(null)
  const off = useMutation<Disconnected, ApiError, number>({
    mutationFn: (doctorId) => unwrap(api.POST('/api/clinic/whatsapp/doctors/{doctorId}/disconnect', { params: { path: { doctorId } } })),
    onSuccess: (done) => { client.setQueryData(WHATSAPP_KEY, done.view); setWarning(done.warning ?? null) },
  })
  return (
    <section className="card-block" aria-label="Номера врачей">
      <h3>Номера врачей</h3>
      {data.doctors.length === 0
        ? <p className="hint">Пока ни один врач не подключил свой номер. Врачу: «Мой профиль» → «Мой WhatsApp» → «Подключить WhatsApp» — минута в окне Meta.</p>
        : (
          <ul className="wa-doctors">
            {data.doctors.map((d) => {
              const [text, tone] = lineState(d)
              return (
                <li key={d.doctorId}>
                  <div>
                    <strong>{d.doctorName}</strong>{d.displayPhone && <> · <span className="num">{d.displayPhone}</span></>}
                    <div className={`small tone-${tone}`}>{text}</div>
                  </div>
                  <button type="button" className="btn small danger ghost" disabled={off.isPending}
                    onClick={() => void ask(`Отключить WhatsApp врача ${d.doctorName}? Напоминания о его приёмах пойдут с номера клиники (если он подключён).`,
                      { ok: 'Отключить', danger: true }).then((ok) => ok && off.mutate(d.doctorId))}>Отключить</button>
                </li>
              )
            })}
          </ul>
        )}
      <p className="hint small">Нет своего номера у врача — сообщения о его приёмах уходят с номера клиники, а без него — как раньше, вручную.</p>
      {warning && <p className="tone-wait small" role="alert">{warning}</p>}
      {off.error && <p className="error" role="alert">{off.error.message}</p>}
    </section>
  )
}

/** Слова после числа: 1 сообщение, 2 сообщения, 5 сообщений. */
function plural(n: number, one: string, few: string, many: string): string {
  const d = n % 10
  const h = n % 100
  if (d === 1 && h !== 11) return one
  if (d >= 2 && d <= 4 && (h < 12 || h > 14)) return few
  return many
}

/**
 * «Сколько стоит WhatsApp» (WhatsAppCosts бэкенда): шаблоны за месяц и ≈ сом по тарифам Meta — чтобы счёт Meta не был
 * сюрпризом. В режиме «свой номер у врачей» — по номерам. Ответы в окне 24 ч бесплатны, их тут нет.
 */
function CostBlock({ data }: { data: ClinicWhatsApp }) {
  const c = data.cost
  return (
    <section className="card-block" aria-label="Стоимость">
      <h3>За этот месяц</h3>
      {c.total === 0
        ? <p>Платных сообщений пока не было.</p>
        : (
          <p>
            {c.delivered ? 'Доставлено' : 'Отправлено'} <strong className="num">{c.total}</strong> {plural(c.total, 'сообщение-шаблон', 'сообщения-шаблона', 'сообщений-шаблонов')}
            {' '}(служебных <span className="num">{c.utility}</span>, рекламных <span className="num">{c.marketing}</span>
            {c.authentication > 0 && <>, коды входа <span className="num">{c.authentication}</span></>}) ≈ <strong className="num">{c.som} сом</strong>
          </p>
        )}
      {data.mode === 'DOCTORS' && c.lines.length > 0 && (
        <ul className="wa-doctors" aria-label="По номерам">
          {c.lines.map((l) => (
            <li key={l.doctorId ?? 0}><span>{l.name}</span><span className="num">{l.total} · ≈ {l.som} сом</span></li>
          ))}
        </ul>
      )}
      <p className="hint small">Ориентировочно, по тарифам Meta; списывает Meta с карты клиники. Ответы пациенту в течение суток после его
        сообщения бесплатны и не считаются.</p>
    </section>
  )
}
