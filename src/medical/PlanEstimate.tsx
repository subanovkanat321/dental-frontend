import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { Loading } from '../layout/Loading'
import { Sheet } from '../layout/Sheet'
import { plural } from '../lib/plural'
import { shortDate, somText, todayIn } from '../lib/time'
import { choicesOf, commonPercent, doneSom, linesOf, scheduleOf, termsOf, type Choice, type Terms } from './estimate'
import { payable } from './stepDiscount'
import './estimate.css'

type Step = Schemas['TreatmentStepView']
type Service = Schemas['ServiceTypeView']
type Schedule = Schemas['PlanInstallmentsSchedule']
type Policy = Schemas['DiscountPoliciesPolicy']

type Props = {
  patientId: number
  patientName?: string | null
  steps: Step[]
  services: Service[]
  policy?: Policy
  /** Этапы поменялись на сервере — и при частичном сохранении тоже */
  onSaved: (steps: Step[]) => void
  onClose: () => void
}

/**
 * «Смета» (2026-12-28, владелец — по экрану Dentra «Estimates»): на одном листе работы с ценами, выбор материала коронки
 * с разницей в цене, скидка, первый взнос и число платежей — итог и график меняются сразу, пока говорят с пациентом.
 * Своих данных у сметы нет: сохранить — это те же этапы, скидка (V257) и график платежей (V349) плана.
 */
export function PlanEstimate(props: Props) {
  const { patientId, onClose } = props
  const schedule = useQuery({
    queryKey: ['plan-installments', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/plan/installments', { params: { path: { patientId } } })),
    retry: false,
  })
  // Ползунки встают по сохранённому графику — форму показываем, когда он пришёл
  if (schedule.isPending) return <Sheet label="Смета" title="Смета" wide onClose={onClose}><Loading /></Sheet>
  return <EstimateForm {...props} schedule={schedule.data} />
}

function EstimateForm({ patientId, patientName, steps, services, policy, schedule, onSaved, onClose }: Props & { schedule?: Schedule }) {
  const client = useQueryClient()
  const today = todayIn()
  const [picked, setPicked] = useState<ReadonlyMap<number, Service>>(new Map())
  const [percent, setPercent] = useState<number | null>(null)
  const [terms, setTerms] = useState<Terms | null>(null)

  const was = commonPercent(steps)
  const maxPercent = policy?.canGive ? policy.myMaxPercent ?? 100 : 0
  const choices = choicesOf(steps, services)
  const lines = linesOf(steps, picked, percent)
  const full = lines.reduce((sum, l) => sum + l.priceSom, 0)
  const off = lines.reduce((sum, l) => sum + l.offSom, 0)
  const before = doneSom(steps)
  const pay = full - off
  const total = before + pay

  // По графику уже платят — переделывать его ползунками нельзя: отметки об оплате пропали бы
  const paying = (schedule?.installments ?? []).some((i) => i.paidSom > 0 || i.manual)
  const had = (schedule?.installments ?? []).length > 0
  const now = terms ?? termsOf(schedule)
  const rows = scheduleOf(total, now, today)
  const totalChanged = had && schedule!.totalSom !== total
  const reschedule = !paying && schedule != null && (terms != null || (totalChanged && rows.length > 0))
  const dirty = picked.size > 0 || percent != null || reschedule

  const save = useMutation<Step[], ApiError>({
    mutationFn: async () => {
      let fresh = steps
      try {
        for (const l of lines) {
          if (!l.service) continue
          // Скидка суммой больше новой цены — сервер не примет: снимаем её вместе с заменой
          const drop = l.step.discountPercent == null && (l.step.discountSom ?? 0) > l.priceSom
          fresh = await unwrap(api.PUT('/api/patients/{patientId}/plan/{stepId}', {
            params: { path: { patientId, stepId: l.step.id } },
            body: { tooth: l.step.tooth, serviceTypeId: l.service.id, title: l.service.name, priceSom: l.priceSom, stage: l.step.stage, done: false,
              discount: drop ? {} : undefined },
          }))
        }
        if (percent != null) {
          const stepIds = lines.filter((l) => l.priceSom > 0).map((l) => l.step.id)
          fresh = await unwrap(api.PUT('/api/patients/{patientId}/plan/discount', {
            params: { path: { patientId } }, body: { stepIds, discount: percent > 0 ? { percent } : undefined },
          }))
        }
        if (reschedule) {
          // Сумма — та, что посчитал сервер: график обязан сойтись с ней до сома
          const sum = fresh.reduce((all, s) => all + payable(s), 0)
          const installments = scheduleOf(sum, now, today).map((r) => ({ dueOn: r.dueOn, amountSom: Number(r.amount) }))
          client.setQueryData(['plan-installments', patientId], await unwrap(api.PUT('/api/patients/{patientId}/plan/installments', {
            params: { path: { patientId } }, body: { installments },
          })))
        } else {
          void client.invalidateQueries({ queryKey: ['plan-installments', patientId] })
        }
        return fresh
      } catch (e) {
        // Часть уже сохранена — показать план таким, какой он на сервере; нажать «Сохранить» ещё раз безопасно
        if (fresh !== steps) onSaved(fresh)
        throw e
      }
    },
    onSuccess: (fresh) => {
      onSaved(fresh)
      onClose()
    },
  })

  const choose = (c: Choice, service: Service) => {
    const next = new Map(picked)
    for (const s of c.steps) {
      if (service.id === c.current) next.delete(s.id)
      else next.set(s.id, service)
    }
    setPicked(next)
  }

  return (
    <Sheet label="Смета" title="Смета" wide dirty={dirty} onClose={onClose}>
      <form className="est" onSubmit={(e) => { e.preventDefault(); if (dirty) save.mutate() }}>
        <div className="est-sheet">
          {patientName && <p className="est-patient"><b>{patientName}</b><span className="hint">{shortDate(new Date().toISOString())}</span></p>}
          <ul className="est-lines" aria-label="Работы">
            {lines.map((l) => (
              <li key={l.step.id} data-changed={l.service ? true : undefined}>
                <span className="est-tooth num" data-none={l.step.tooth == null || undefined}>{l.step.tooth ?? '•'}</span>
                <span>{l.title}</span>
                <span className="num nowrap">{l.offSom > 0 && <s className="hint">{somText(l.priceSom)}</s>} {l.priceSom > 0 ? somText(l.paySom) : <span className="hint">без цены</span>}</span>
              </li>
            ))}
          </ul>
          <dl className="est-total">
            {off > 0 && <div><dt>Без скидки</dt><dd className="num">{somText(full)}</dd></div>}
            {off > 0 && <div className="est-off"><dt>Скидка</dt><dd className="num">−{somText(off)}</dd></div>}
            <div className="est-pay"><dt>{before > 0 ? 'Осталось сделать' : 'Итого'}</dt><dd className="num" aria-live="polite">{somText(pay)}</dd></div>
            {before > 0 && <div><dt>Весь план вместе со сделанным</dt><dd className="num">{somText(total)}</dd></div>}
          </dl>
          {paying ? (
            <p className="hint small">По графику платежей уже платят{totalChanged ? `, а сумма плана станет ${somText(total)}` : ''}. Изменить его можно под планом, отметки об оплате останутся.</p>
          ) : rows.length > 0 && (
            <section className="est-schedule" aria-label="График платежей">
              <h4>График платежей</h4>
              <div className="est-bar" aria-hidden="true">{rows.map((r, i) => <span key={i} style={{ flexGrow: Number(r.amount) }} />)}</div>
              <ol>
                {rows.map((r, i) => (
                  <li key={i}><span className="hint num">{i === 0 ? 'Сегодня' : shortDate(`${r.dueOn}T12:00:00Z`)}</span><b className="num nowrap">{somText(Number(r.amount))}</b></li>
                ))}
              </ol>
            </section>
          )}
        </div>
        <div className="est-controls">
          {choices.map((c) => <MaterialChoice key={c.key} choice={c} picked={picked.get(c.steps[0]!.id) ?? null} onPick={(s) => choose(c, s)} />)}
          {maxPercent > 0 && (
            <Slider label="Скидка" min={0} max={Math.min(maxPercent, 50)} step={1} value={percent ?? was ?? 0}
              text={percent == null && was == null ? 'разная по этапам' : `${percent ?? was ?? 0} %`}
              hint={off > 0 ? `−${somText(off)}` : maxPercent < 50 ? `ваш предел — ${maxPercent} %` : undefined} onChange={setPercent} />
          )}
          {!paying && schedule != null && (
            <>
              <Slider label="Платежей после первого" min={0} max={12} step={1} value={now.months}
                text={now.months === 0 ? 'сразу всё' : `${now.months} ${plural(now.months, 'месяц', 'месяца', 'месяцев')}`}
                hint={rows.length > 1 ? `по ${somText(Number(rows.at(-1)!.amount))} в месяц` : undefined} onChange={(months) => setTerms({ ...now, months })} />
              {now.months > 0 && (
                <Slider label="Первый взнос" min={0} max={80} step={5} value={now.deposit} text={`${now.deposit} %`}
                  hint={now.deposit > 0 && rows[0] ? somText(Number(rows[0].amount)) : undefined} onChange={(deposit) => setTerms({ ...now, deposit })} />
              )}
            </>
          )}
        </div>
        <div className="est-foot">
          <p><span className="hint small">Итого</span> <b className="num">{somText(pay)}</b></p>
          <button type="submit" className="btn primary" disabled={!dirty || save.isPending}>{save.isPending ? 'Сохраняем…' : 'Сохранить в план'}</button>
          {save.error && <p className="error" role="alert">{Object.values(save.error.fieldErrors)[0] ?? save.error.message}</p>}
        </div>
      </form>
    </Sheet>
  )
}

/** Выбор материала: карточки услуг прайса с разницей к нынешней. */
function MaterialChoice({ choice, picked, onPick }: { choice: Choice; picked: Service | null; onPick: (s: Service) => void }) {
  const teeth = choice.steps.map((s) => s.tooth).filter((n) => n != null)
  const base = choice.steps.reduce((sum, s) => sum + (s.priceSom ?? 0), 0)
  const chosen = picked?.id ?? choice.current
  return (
    <fieldset className="est-choice">
      <legend>{choice.title}{teeth.length > 0 && <span className="hint num"> · {teeth.join(', ')}</span>}</legend>
      {choice.options.map((s) => {
        const diff = s.priceSom! * choice.steps.length - base
        return (
          <label key={s.id} className="est-option" data-on={s.id === chosen || undefined}>
            <input type="radio" className="sr-only" name={choice.key} checked={s.id === chosen} onChange={() => onPick(s)} />
            <span>{s.name}</span>
            <span className="num nowrap"><b>{somText(s.priceSom!)}</b>
              {s.id !== choice.current && diff !== 0 && <span className="hint small"> {diff > 0 ? '+' : '−'}{somText(Math.abs(diff))}</span>}</span>
          </label>
        )
      })}
    </fieldset>
  )
}

function Slider({ label, text, hint, value, min, max, step, onChange }: {
  label: string; text: string; hint?: string; value: number; min: number; max: number; step: number; onChange: (n: number) => void
}) {
  return (
    <label className="est-slider">
      <span className="est-slider-head"><span>{label}</span><b className="num">{text}</b></span>
      <input type="range" aria-label={label} aria-valuetext={text} min={min} max={max} step={step} value={Math.min(value, max)} onChange={(e) => onChange(Number(e.target.value))} />
      {hint && <span className="hint small num">{hint}</span>}
    </label>
  )
}
