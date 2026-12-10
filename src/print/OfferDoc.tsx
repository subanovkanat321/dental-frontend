import { useMe } from '../api/me'
import type { Schemas } from '../api/client'
import { stagesOf } from '../lib/planStages'
import { totalsOf, totalText } from '../medical/stepDiscount'
import { PriceCell } from '../medical/StepPrice'
import { canalCount } from '../medical/canals'
import { formatPhone, somText } from '../lib/time'
import { docDate } from './paper'

type Step = Schemas['TreatmentStepView']
type Variant = Schemas['PlanVariantsVariantView']

/** Документ плана: то же, что получит пациент. Имя пациента — только на печати (лист отдают в руки). */
export function OfferDoc({ steps, validUntil, duration, print = false }: { steps: Step[]; validUntil: string; duration: string; print?: boolean }) {
  const me = useMe().data
  const stages = stagesOf(steps)
  const total = stages.reduce((sum, s) => sum + s.total, 0)
  const doctor = (me?.doctors ?? []).find((d) => d.id === me?.doctorId)?.fullName
  const clinic = me?.clinic
  const name = clinic?.brandName || clinic?.name
  const phone = clinic?.phones?.[0] ?? clinic?.whatsappPhone
  return (
    <div className="offer-doc">
      {!print && <h3>Ваш план лечения</h3>}
      <p className="hint small">Дата: {docDate(new Date().toISOString())}{doctor ? ` · Врач: ${doctor}` : ''}</p>
      {stages.map((st) => (
        <div key={st.stage} className="offer-stage">
          <h4>{stages.length > 1 ? `Этап ${st.stage}` : 'Что сделать'}</h4>
          <table aria-label={stages.length > 1 ? `Этап ${st.stage}` : 'Что сделать'}>
            <tbody>
              {st.items.map((s) => (
                <tr key={s.id}>
                  <td>{s.tooth ? `Зуб ${s.tooth}` : '—'}</td>
                  <td>{s.title}{s.canals ? ` · ${canalCount(s.canals)}` : ''}</td>
                  <td className="r num"><PriceCell step={s} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {stages.length > 1 && st.total > 0 && <p className="offer-subtotal">Итого за этап: <b className="num">{somText(st.total)}</b></p>}
        </div>
      ))}
      {total > 0 && totalsOf(steps).off > 0 && <p className="r">Сумма: {somText(totalsOf(steps).full)} · скидка −{somText(totalsOf(steps).off)}</p>}
      {total > 0 && <p className="total">{totalsOf(steps).off > 0 ? 'К оплате' : 'Всего'}: <span className="num">{somText(total)}</span></p>}
      {duration && <p>Срок лечения: ориентировочно {duration}</p>}
      <p>Цены действительны до {validUntil.split('-').reverse().join('.')}.</p>
      <p className="note">План может меняться по результатам лечения.</p>
      {(name || phone) && <p className="hint small">— {[name, phone ? formatPhone(phone) : null].filter(Boolean).join(', ')}</p>}
    </div>
  )
}

/** Предпросмотр плана с вариантами (V254): пациент увидит каждый вариант с итогом и выберет кнопкой. */
export function OfferVariants({ variants, validUntil, duration }: { variants: Variant[]; validUntil: string; duration: string }) {
  return (
    <div className="offer-doc">
      <h3>Ваш план лечения</h3>
      <p className="hint small">Врач подготовил {variants.length} варианта — пациент выберет удобный кнопкой в боте или на странице плана.</p>
      {variants.map((v) => {
        const open = (v.steps ?? []).filter((s) => !s.doneAt)
        const t = totalsOf(open)
        const total = t.pay
        return (
          <div key={v.id ?? 0} className="offer-stage">
            <h4>{v.label}</h4>
            <table aria-label={v.label}>
              <tbody>
                {open.map((s) => (
                  <tr key={s.id}><td>{s.tooth ? `Зуб ${s.tooth}` : '—'}</td><td>{s.title}{s.canals ? ` · ${canalCount(s.canals)}` : ''}</td>
                    <td className="r num"><PriceCell step={s} /></td></tr>
                ))}
              </tbody>
            </table>
            {total > 0 && <p className="offer-subtotal">Итого: <b className="num">{totalText(t)}</b></p>}
          </div>
        )
      })}
      {duration && <p>Срок лечения: ориентировочно {duration}</p>}
      <p>Цены действительны до {validUntil.split('-').reverse().join('.')}.</p>
    </div>
  )
}
