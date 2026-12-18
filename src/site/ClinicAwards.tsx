import { useState } from 'react'

import type { Schemas } from '../api/client'
import { PhotoLightbox } from './PhotoLightbox'
import { Band, SectionHead } from './SiteBand'
import type { ClinicPage, SiteLang } from './web'
import './clinicAwards.css'

export type ShownAward = Schemas['ClinicAwardsShown']

/** Ky — черновик перевода (проверить носителю). */
const TEXTS = {
  ru: {
    eyebrow: 'Документы', title: 'Сертификаты и награды', lead: 'Документы, которые клиника выложила сама. Нажмите, чтобы рассмотреть.',
    doctorTitle: 'Сертификаты и награды', open: (s: string) => `${s} — открыть крупно`, doctor: 'Врач',
    count: (n: number) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'документ' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'документа' : 'документов'}`,
  },
  ky: {
    eyebrow: 'Документтер', title: 'Сертификаттар жана сыйлыктар', lead: 'Клиника өзү жарыялаган документтер. Жакшылап көрүү үчүн басыңыз.',
    doctorTitle: 'Сертификаттар жана сыйлыктар', open: (s: string) => `${s} — чоң ачуу`, doctor: 'Дарыгер',
    count: (n: number) => `${n} документ`,
  },
  en: {
    eyebrow: 'Documents', title: 'Certificates and awards', lead: 'Documents published by the clinic itself. Tap to take a closer look.',
    doctorTitle: 'Certificates and awards', open: (s: string) => `${s} — open full size`, doctor: 'Dentist',
    count: (n: number) => `${n} ${n === 1 ? 'document' : 'documents'}`,
  },
}

const label = (a: ShownAward) => (a.year ? `${a.title} · ${a.year}` : a.title)

type Doctor = { id?: number | null; fullName: string; pageUrl?: string | null }

/**
 * Сетка карточек сертификатов: скан целиком (не обрезаем — текст документа виден), подпись, год и врач; нажатие — крупно, с
 * листанием. На телефоне — лента, листается пальцем. doctors — показать врача со ссылкой на его страницу (на сайте клиники).
 */
export function AwardsGrid({ awards, lang, doctors }: { awards: ShownAward[]; lang: SiteLang; doctors?: Doctor[] }) {
  const t = TEXTS[lang]
  const [open, setOpen] = useState<number | null>(null)
  const photos = awards.map((a) => ({ id: a.id, url: a.url, caption: label(a) }))
  return (
    <>
      <ul className="cs-awards">
        {awards.map((a, i) => {
          const doc = doctors?.find((d) => d.id != null && d.id === a.doctorId)
          return (
            <li key={a.id} className="cs-award">
              <button type="button" className="cs-award-img" onClick={() => setOpen(i)} aria-label={t.open(label(a))}>
                <img src={a.url} alt={a.title} loading="lazy" decoding="async" />
              </button>
              <p className="cs-award-title">{a.title}</p>
              {(a.year || doc) && (
                <p className="cs-award-meta">
                  {a.year && <span className="num">{a.year}</span>}
                  {a.year && doc && ' · '}
                  {doc && <>{t.doctor}: {doc.pageUrl ? <a href={doc.pageUrl}>{doc.fullName}</a> : doc.fullName}</>}
                </p>
              )}
            </li>
          )
        })}
      </ul>
      {open != null && <PhotoLightbox photos={photos} index={open} onIndex={setOpen} onClose={() => setOpen(null)} lang={lang} />}
    </>
  )
}

/** Раздел «Сертификаты и награды» на сайте клиники (V471 бэкенда): только показанные клиникой; нет ни одного — раздела нет. */
export function ClinicAwards({ d, lang, id }: { d: ClinicPage; lang: SiteLang; id?: string }) {
  const awards = d.awards ?? []
  if (awards.length === 0) return null
  const t = TEXTS[lang]
  return (
    <Band id={id} labelledBy="cs-awards-title">
      <SectionHead id="cs-awards-title" eyebrow={`${t.eyebrow} · ${t.count(awards.length)}`} title={t.title} lead={t.lead} />
      <AwardsGrid awards={awards} lang={lang} doctors={d.doctors} />
    </Band>
  )
}

/** Сертификаты и награды врача на его странице (/c/<код>/d/<id>): клиника привязала их к нему; нет — раздела нет. */
export function DoctorAwards({ awards, lang }: { awards: ShownAward[]; lang: SiteLang }) {
  if (awards.length === 0) return null
  return (
    <section className="ds-card cs-glass" aria-labelledby="ds-awards">
      <h2 id="ds-awards">{TEXTS[lang].doctorTitle}</h2>
      <AwardsGrid awards={awards} lang={lang} />
    </section>
  )
}
