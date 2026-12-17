import { BeforeAfterSlider } from './BeforeAfterSlider'
import { Band, SectionHead } from './ClinicSections'
import type { ClinicPage, SiteLang } from './web'

const TEXTS = {
  ru: {
    eyebrow: 'Результаты', title: 'До и после', lead: 'Потяните ползунок — справа результат лечения.',
    note: 'Фото опубликованы с письменного согласия пациентов, без имён.', alt: (n: number) => `Работа ${n}: до и после лечения`,
    doctor: 'Врач',
  },
  ky: {
    eyebrow: 'Натыйжалар', title: 'Чейин жана кийин', lead: 'Жылдыргычты тартыңыз — оң жакта дарылоонун натыйжасы.',
    note: 'Сүрөттөр бейтаптардын жазуу жүзүндөгү макулдугу менен, аттарысыз жарыяланган.', alt: (n: number) => `${n}-иш: дарылоого чейин жана кийин`,
    doctor: 'Дарыгер',
  },
  en: {
    eyebrow: 'Results', title: 'Before and after', lead: 'Drag the slider — the result of treatment is on the right.',
    note: 'Published with patients’ written consent, without names.', alt: (n: number) => `Case ${n}: before and after treatment`,
    doctor: 'Dentist',
  },
}

/**
 * Работы врачей клиники «до / после» (V455 бэкенда): только опубликованные с согласия пациента, без имён;
 * под каждой — врач со ссылкой на его страницу. Нет работ — раздела нет.
 */
export function ClinicWorks({ d, lang, id }: { d: ClinicPage; lang: SiteLang; id?: string }) {
  const works = (d.works ?? []).filter((w) => w.imageUrl)
  if (works.length === 0) return null
  const t = TEXTS[lang]
  return (
    <Band id={id} labelledBy="cs-works-title">
      <SectionHead id="cs-works-title" eyebrow={t.eyebrow} title={t.title} lead={works.some((w) => w.frames) ? t.lead : undefined} />
      <ul className="cs-works">
        {works.map((w, i) => {
          const doc = d.doctors.find((x) => x.id != null && x.id === w.doctorId)
          return (
            <li key={w.publicId} className="cs-work">
              {w.frames
                ? <BeforeAfterSlider src={w.imageUrl!} frames={w.frames} alt={t.alt(i + 1)} lang={lang} />
                : <img className="cs-work-img" src={w.thumbUrl ?? w.imageUrl} alt={t.alt(i + 1)} loading="lazy" referrerPolicy="no-referrer" />}
              {doc && (
                <p className="cs-work-doc">{t.doctor}: {doc.pageUrl ? <a href={doc.pageUrl}>{doc.fullName}</a> : doc.fullName}</p>
              )}
            </li>
          )
        })}
      </ul>
      <p className="cs-works-note">{t.note}</p>
    </Band>
  )
}
