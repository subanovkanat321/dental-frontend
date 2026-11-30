import { useState } from 'react'

import type { Schemas } from '../api/client'
import { channelLink } from '../lib/channels'
import { SubHeader } from './SubHeader'

type Me = Schemas['BookingViewsMe']

/** Карта, ссылка с меткой канала и куда её вставить. Метки — как у сервера (BookingChannel: 2gis → TWOGIS, gmaps → GMAPS, V287). */
const MAPS = [
  {
    slug: '2gis', title: '🗺 2ГИС', report: '«🗺 2ГИС»',
    steps: ['Откройте кабинет организации 2ГИС (account.2gis.com) и выберите клинику', 'Раздел «Кнопки» → «Запись онлайн»',
      'Вставьте ссылку ниже и сохраните. Нет кнопки записи в вашем тарифе — вставьте её в поле «Сайт»'],
  },
  {
    slug: 'gmaps', title: '📍 Google Карты', report: '«📍 Google Карты»',
    steps: ['Откройте Google Профиль компании (business.google.com или поиск Google «моя компания»)', '«Изменить профиль» → «Запись» (Бронирования)',
      '«Ссылка для записи» → вставьте ссылку ниже и сохраните'],
  },
]

/**
 * «Настройки → Привлечение пациентов → Запись из карт» (бэклог «Пациенты ищут стоматолога», п. 10): 2ГИС — главный поиск
 * клиник в Кыргызстане. Tish не может сам вписать кнопку в карточку клиники — даём готовые ссылки записи с меткой канала
 * (`/c/<код>?from=2gis`, `?from=gmaps`) и короткую инструкцию. Записи по ним — в «Пациентах от Tish» отдельными строками.
 */
export function MapsLinksPage({ me, onBack }: { me: Me; onBack: () => void }) {
  const code = me.clinic?.code
  const [copied, setCopied] = useState<{ slug: string; ok: boolean } | null>(null)
  const copy = async (slug: string, link: string) => {
    try {
      await navigator.clipboard.writeText(link)
      setCopied({ slug, ok: true })
    } catch {
      setCopied({ slug, ok: false })
    }
  }
  return (
    <section className="schedule-main maps-links">
      <SubHeader title="Запись из 2ГИС и Google Карт" onBack={onBack} />
      <section className="card-block">
        <p className="hint">Пациенты ищут стоматолога в 2ГИС и Google Картах. Поставьте в карточку клиники кнопку «Записаться» со ссылкой
          Tish — пациент запишется сам, а в «Аналитика → Пациенты от Tish» будет видно, сколько пришло из каждой карты.</p>
        {!code && <p className="error">У клиники ещё нет страницы записи — заполните «Клиника → О клинике».</p>}
      </section>
      {code && MAPS.map((m) => {
        const link = channelLink(window.location.origin, code, m.slug)
        return (
          <section key={m.slug} className="card-block maps-link" aria-label={m.title}>
            <h2>{m.title}</h2>
            <div className="booking-link">
              <a href={link} target="_blank" rel="noopener noreferrer">{link}</a>
              <div className="actions">
                <button type="button" className="btn primary small" aria-label={`Скопировать ссылку: ${m.title}`} onClick={() => void copy(m.slug, link)}>Скопировать</button>
              </div>
              {copied?.slug === m.slug && (copied.ok
                ? <p className="tone-ok small" role="status">Ссылка скопирована</p>
                : <p className="hint small" role="status">Скопировать не получилось — нажмите на ссылку и удерживайте, затем «Копировать»</p>)}
            </div>
            <ol className="maps-steps">{m.steps.map((s) => <li key={s}>{s}</li>)}</ol>
            <p className="hint small">Записи по этой ссылке — строкой {m.report} в «Пациентах от Tish».</p>
          </section>
        )
      })}
    </section>
  )
}
