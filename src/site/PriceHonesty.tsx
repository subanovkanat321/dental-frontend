import type { Schemas } from '../api/client'

/** Полная цена лечения по этапам (GET /web/prices/clinic/{code}, PricePages.Clinic.estimate): считает сервер. */
export type Estimate = Schemas['TreatmentEstimate']

type Lang = 'ru' | 'ky'

const som = (n: number) => new Intl.NumberFormat('ru-RU').format(n)

const HONESTY_TEXTS = {
  ru: {
    full: '≈ всё лечение', forAll: 'за всё', ask: 'уточните у клиники', stages: 'Из чего складывается',
    from: (n: number) => `от ${som(n)} сом`,
  },
  ky: {
    full: '≈ толук дарылоо', forAll: 'баары', ask: 'клиникадан тактаңыз', stages: 'Эмнелерден турат',
    from: (n: number) => `${som(n)} сомдон баштап`,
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
          : <span className="hint">{t.ask}: {e.missing.join(', ').toLowerCase()}</span>}
      </p>
      {e.steps.length > 0 && (
        <details className="estimate-steps">
          <summary>{t.stages}</summary>
          <ul>
            {e.steps.map((s) => (
              <li key={s.stage}><span><strong>{s.stage}</strong> <span className="hint">{s.service}{s.unit ? ` · ${s.unit}` : ''}</span></span>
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
