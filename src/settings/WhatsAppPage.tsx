import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap } from '../api/client'
import { Loading, Spinner } from '../layout/Loading'
import { copyText } from '../lib/clipboard'
import { qrSvg, useQr } from '../lib/qr'
import { QrSvg } from '../lib/QrSvg'
import { shortDate } from '../lib/time'
import { kindText, statusText, statusTone, templateStatusText, useClinicWhatsApp, WHATSAPP_KEY, type AutoKind, type ClinicWhatsApp } from '../lib/whatsapp'
import { SubHeader } from './SubHeader'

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
  ['PLAN', 'План лечения листом', '«📷 Отправить листом» — картинкой в WhatsApp.', false],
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
  const data = wa.data
  const error = save.error ?? submit.error ?? refresh.error
  return (
    <section className="schedule-main">
      <SubHeader title="WhatsApp" onBack={onBack} />
      {wa.isPending && <Loading />}
      {wa.error && <p className="error">{wa.error.message}</p>}
      {data && !data.connected && <NotConnected data={data} />}
      {data?.connected && (
        <>
          <section className="card-block" aria-label="Подключение">
            <p><strong>Подключён</strong>{data.displayPhone && <> · <span className="num">{data.displayPhone}</span></>}</p>
            <p className="hint small">Пациентам, кого нет в Telegram-боте, Tish пишет сам с этого номера. Кто в боте — получает в Telegram, как раньше.
              В сообщениях нет имени пациента и услуг: только «приём у стоматолога», время, врач, адрес и телефон.</p>
          </section>
          {data.bookingLink && <BookingLink link={data.bookingLink} />}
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
                  onChange={(e) => save.mutate({
                    confirmation: data.confirmation, reminder: data.reminder, soon: data.soon,
                    auto: e.target.checked ? [...(data.auto ?? []), kind] : (data.auto ?? []).filter((k) => k !== kind),
                  })} />
                <span><strong>{title}</strong>{ad && <span className="hint small"> · реклама</span>}<span className="hint"> — {hint}</span></span>
              </label>
            ))}
            <p className="hint small">Рекламные Meta берёт дороже. Пациент может ответить «Стоп» или нажать «Не присылать» — тогда рекламные
              ему больше не придут, а напоминания и документы придут.</p>
          </section>
          <section className="card-block" aria-label="Шаблоны">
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
          </section>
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

function NotConnected({ data }: { data: ClinicWhatsApp }) {
  return (
    <section className="card-block" aria-label="Не подключён">
      <p><strong>Не подключён</strong></p>
      <p className="hint">Tish может сам писать пациентам в WhatsApp с номера клиники — официально, через WhatsApp от Meta: «Вы записаны»,
        напоминание накануне с кнопками «Приду / Перенести / Отменить» (ответ сразу меняет запись в расписании) и «Ждём вас» за 2 часа.
        Видно, доставлено ли и прочитано ли сообщение. Пациенты в Telegram-боте получают сообщения там, как сейчас.</p>
      <p className="hint">Нужны: номер для WhatsApp (новая SIM-карта), аккаунт Meta на клинику и карта для оплаты Meta (около $5–10 в месяц) — это плата Meta за сообщения, сам Tish бесплатный.</p>
      <p><strong>Подключение — через владельца Tish.</strong> {data.available ? '' : 'Пока подключение готовится, напоминайте как раньше: «Напомнить в WhatsApp» в карточке приёма.'}</p>
    </section>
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
