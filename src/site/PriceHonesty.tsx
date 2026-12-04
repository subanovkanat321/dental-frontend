import type { Schemas } from '../api/client'
import { inlineStages } from './stageText'

/** Полная цена лечения по этапам (GET /web/prices/clinic/{code}, PricePages.Clinic.estimate): считает сервер. */
export type Estimate = Schemas['TreatmentEstimate']

type Lang = 'ru' | 'ky' | 'en'

const som = (n: number) => new Intl.NumberFormat('ru-RU').format(n)

const HONESTY_TEXTS = {
  ru: {
    full: '≈ всё лечение', forAll: 'за всё', ask: 'уточните у клиники', stages: 'Из чего складывается',
    from: (n: number) => `от ${som(n)} сом`,
    footnote: 'Цена — за одну услугу. Может стать выше, если нужен снимок или случай сложнее, ниже — если работы меньше. Точную стоимость врач назовёт после осмотра.',
  },
  ky: {
    full: '≈ толук дарылоо', forAll: 'баары', ask: 'клиникадан тактаңыз', stages: 'Эмнелерден турат',
    from: (n: number) => `${som(n)} сомдон баштап`,
    footnote: 'Баа — бир кызмат үчүн. Сүрөт керек болсо же учур татаалыраак болсо кымбатыраак, иш азыраак болсо арзаныраак болушу мүмкүн. Так баасын дарыгер кароодон кийин айтат.',
  },
  en: {
    full: '≈ full treatment', forAll: 'in total', ask: 'ask the clinic', stages: 'What it includes',
    from: (n: number) => `from ${new Intl.NumberFormat('en-GB').format(n)} som`,
    footnote: 'The price is for one service. It may be higher if an X-ray is needed or the case is more complex, and lower if there is less work. The dentist gives the exact cost after the check-up.',
  },
}

/**
 * «≈ 63 800 сом за всё» и раскрытие по этапам: услуга прайса и её цена «от» на каждый этап, что не входит, сноска «ориентир».
 * Не на все обязательные этапы есть цена — суммы нет: «уточните у клиники: формирователь или абатмент». Цены и сумму считает
 * сервер (целые сомы), здесь только показ. Названия этапов — от сервера, по-русски.
 */
export function EstimateDetails({ estimate: e, lang = 'ru', title = false }: { estimate: Estimate; lang?: Lang; title?: boolean }) {
  const t = HONESTY_TEXTS[lang]
  return (
    <div className="estimate">
      <p className="estimate-total">
        {title ? <strong>{e.title}</strong> : <span className="hint">{t.full}</span>}
        {e.totalSom != null
          ? <span><b className="num">≈ {som(e.totalSom)} сом</b> {t.forAll}</span>
          : <span className="hint">{t.ask}: {inlineStages(e.missing, ', ')}</span>}
      </p>
      {e.steps.length > 0 && (
        <details className="estimate-steps">
          <summary>{t.stages}</summary>
          <ul>
            {e.steps.map((s) => (
              <li key={s.stage}><span className="estimate-step"><strong>{s.stage}</strong><span className="hint small">{s.service}{s.unit ? ` · ${s.unit}` : ''}</span></span>
                <span className="num nowrap">{t.from(s.priceSom)}</span></li>
            ))}
            {e.totalSom == null && e.missing.map((m) => <li key={m}><span><strong>{m}</strong></span><span className="hint nowrap">{t.ask}</span></li>)}
          </ul>
          <p className="hint small">{e.note}</p>
          <p className="hint small">* {e.disclaimer}</p>
        </details>
      )}
    </div>
  )
}

/**
 * Постоянная сноска под прайсом (страница клиники, страницы цен): цена «от» — за одну услугу, итог назовёт врач после осмотра.
 */
export function PriceFootnote({ lang = 'ru' }: { lang?: Lang }) {
  return <p className="price-footnote hint small">* {HONESTY_TEXTS[lang].footnote}</p>
}

/** «от 1 500 сом · за один зуб»: за что цена (V290) — серым после цены, если клиника указала. */
export function UnitNote({ unit, block = false }: { unit?: string | null; block?: boolean }) {
  if (!unit) return null
  return block ? <span className="price-unit block hint">{unit}</span> : <span className="price-unit hint"> · {unit}</span>
}
