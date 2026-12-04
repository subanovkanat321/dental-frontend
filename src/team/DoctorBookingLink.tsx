import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { Spinner } from '../layout/Loading'
import { doctorLink } from '../lib/channels'
import { copyText } from '../lib/clipboard'
import { qrSvg, useQr } from '../lib/qr'
import { QrSvg } from '../lib/QrSvg'
import { openSettings } from '../lib/route'
import type { Doctor } from './PhoneParts'

type Me = Schemas['BookingViewsMe']

/** Куда поставить ссылку — коротко, как просил владелец. */
const LINK_TIPS = [
  'Поставьте в Instagram — «Изменить профиль» → «Ссылки»',
  'Отправьте пациентам в WhatsApp',
  'Распечатайте QR на визитке или у кресла',
]

/** Прокрутить к разделу карточки врача («Для пациентов», «Профиль на сайте») — там заполняют фото и специализацию. */
function scrollToSection(label: string) {
  document.querySelector(`section[aria-label="${label}"]`)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
}

/**
 * «Моя ссылка для записи» (просьба владельца 2026-12-04: «врачи работают индивидуально — ссылку на его профиль»): личная
 * ссылка врача — его страница /c/<код>/d/<id>?from=doctor. Пациент по ней записывается только к нему (без шага «Врач»,
 * только его услуги и время), а запись попадает в «Пациенты от Tish» строкой «По ссылке врача» (канал DOCTOR). Здесь —
 * «Скопировать», «Поделиться» (телефон), «Открыть», QR для визитки и состояние страницы: открыта ли запись, есть ли фото и
 * специализация. Сам врач — в «Моём профиле», руководитель — у каждого врача в «Персонале». Id врача в ссылке — тот же, что
 * уже в адресе страницы врача на сайте клиники; данных пациентов в ссылке нет.
 */
export function DoctorBookingLink({ doctor: d, me, self }: { doctor: Doctor; me: Me; self: boolean }) {
  const code = me.clinic?.code
  if (!code) return null
  if (d.active === false) {
    return <p className="hint">Врач скрыт — его страница и ссылка не работают. Вернуть — роль с «врачом» выше.</p>
  }
  return <LinkCard doctor={d} me={me} self={self} code={code} />
}

function LinkCard({ doctor: d, me, self, code }: { doctor: Doctor; me: Me; self: boolean; code: string }) {
  const link = doctorLink(window.location.origin, code, d.id)
  const [copied, setCopied] = useState<boolean | null>(null)
  const page = useQuery({
    queryKey: ['doctor-page', code, d.id],
    queryFn: () => unwrap(api.GET('/web/doctor', { params: { query: { code, id: d.id } } })),
    retry: false,
  })
  // Специализация — из «Профиля на сайте» (тот же ключ кэша: заполнили ниже — подсказка пропала)
  const site = useQuery({
    queryKey: ['doctor-site-profile', d.id],
    queryFn: () => unwrap(api.GET('/api/doctors/{id}/site-profile', { params: { path: { id: d.id } } })),
    retry: false,
  })
  const canShare = typeof navigator.share === 'function'
  const copy = async () => setCopied(await copyText(link))
  const share = () => {
    navigator.share({ title: d.fullName ?? 'Запись к врачу', text: self ? 'Запишитесь ко мне онлайн:' : 'Запись к врачу онлайн:', url: link })
      .catch(() => {})
  }
  const specialty = site.data?.specialty?.trim() || (d as Schemas['DoctorView']).specialty?.trim()
  return (
    <div className="doctor-link">
      <p className="hint">{self ? 'Ведёт на вашу страницу врача: пациент записывается только к вам — ваши услуги и ваше свободное время, без выбора врача.'
        : 'Ведёт на страницу врача: пациент записывается только к нему — его услуги и свободное время, без выбора врача.'}</p>
      <div className="doctor-link-row">
        <div className="doctor-link-main">
          <a className="doctor-link-url" href={link} target="_blank" rel="noopener noreferrer">{link.replace(/^https?:\/\//, '')}</a>
          <div className="actions">
            <button type="button" className="btn primary" onClick={() => void copy()}>Скопировать</button>
            {canShare && <button type="button" className="btn" onClick={share}>Поделиться</button>}
            <a className="btn" href={link} target="_blank" rel="noopener noreferrer">Открыть</a>
          </div>
          {copied != null && (copied
            ? <p className="tone-ok small" role="status">Ссылка скопирована</p>
            : <p className="hint small" role="status">Скопировать не получилось — нажмите на ссылку и удерживайте, затем «Копировать»</p>)}
          <ul className="doctor-link-tips">{LINK_TIPS.map((tip) => <li key={tip}>{tip}</li>)}</ul>
        </div>
        <LinkQr link={link} />
      </div>
      <PageStatus me={me} self={self} page={page.data ?? null} pageError={page.error} loading={page.isPending}
        photo={Boolean(d.photoUrl)} specialty={site.isPending ? true : Boolean(specialty)} />
      <p className="hint small">Сколько записей пришло по ссылке — «Аналитика → Пациенты от Tish», строка «По ссылке врача».</p>
    </div>
  )
}

/** QR ссылки врача и «Скачать QR» (SVG — чётко печатается на визитке любого размера). */
function LinkQr({ link }: { link: string }) {
  const qr = useQr(link)
  if (qr === 'error') return <p className="hint small">QR не открылся — обновите страницу.</p>
  if (!qr) return <Spinner />
  const download = () => {
    const url = URL.createObjectURL(new Blob([qrSvg(qr)], { type: 'image/svg+xml' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'tish-qr-vrach.svg'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <div className="doctor-link-qr">
      <div className="login-qr-plate"><QrSvg qr={qr} label="QR-код записи к врачу" /></div>
      <button type="button" className="btn small ghost" onClick={download}>Скачать QR</button>
    </div>
  )
}

/**
 * Состояние страницы врача — то, что видит пациент по ссылке: страница открыта, работает ли онлайн-запись (клиника может
 * ещё настраиваться — тогда пациенту «запись скоро»), есть ли фото и специализация. Чего не хватает — ссылкой к полю.
 */
function PageStatus({ me, self, page, pageError, loading, photo, specialty }: {
  me: Me; self: boolean; page: Schemas['DoctorPagesPage'] | null; pageError: Error | null; loading: boolean
  photo: boolean; specialty: boolean
}) {
  if (loading) return null
  const settingUp = Boolean(me.clinic?.settingUp)
  const items: { ok: boolean; text: string; action?: { label: string; onClick: () => void } }[] = []
  if (!page) {
    items.push({ ok: false, text: pageError instanceof ApiError && pageError.status === 404 ? 'Страница пока не открывается — обновите позже или напишите в поддержку.'
      : 'Не удалось проверить страницу — проверьте связь.' })
  }
  else if (page.bookingUrl) items.push({ ok: true, text: 'Страница открыта, онлайн-запись работает' })
  else if (settingUp) {
    items.push({ ok: false, text: 'Клиника пока не видна пациентам: страница откроется, но записаться онлайн нельзя.',
      action: me.admin ? { label: '«О клинике» → «Показать пациентам»', onClick: () => openSettings('about') } : undefined })
    if (!me.admin) items.push({ ok: false, text: 'Включает руководитель: «Настройки» → «О клинике» → «Показать пациентам».' })
  }
  else items.push({ ok: false, text: 'Онлайн-запись сейчас выключена — пациенты увидят страницу и телефон клиники.' })
  items.push(photo ? { ok: true, text: 'Фото есть' }
    : { ok: false, text: self ? 'Нет фото — с ним пациенты записываются охотнее.' : 'Нет фото врача.',
      action: { label: 'Загрузить фото', onClick: () => scrollToSection('Для пациентов') } })
  items.push(specialty ? { ok: true, text: 'Специализация указана' }
    : { ok: false, text: 'Нет специализации — пациенты не поймут, с чем к вам идти.',
      action: { label: 'Заполнить', onClick: () => scrollToSection('Профиль на сайте') } })
  return (
    <ul className="doctor-link-status" aria-label="Страница врача">
      {items.map((i) => (
        <li key={i.text} className={i.ok ? 'ok' : 'todo'}>
          <span aria-hidden="true">{i.ok ? '✓' : '!'}</span>
          <span>{i.text}{i.action && <> <button type="button" className="link" onClick={i.action.onClick}>{i.action.label}</button></>}</span>
        </li>
      ))}
    </ul>
  )
}
