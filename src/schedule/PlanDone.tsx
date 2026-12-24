import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { useLabOrders } from '../lab/api'
import { Spinner } from '../layout/Loading'
import { planChartChanged, planSaved } from '../lib/planStatus'
import { canMarkPlan, forgetPlanDone, preselected, stepsWord, useAskPlanDone, usePlan } from './planDoneStore'
import { applyUpdatedAppointment, sendAppointmentAction } from './useAppointmentAction'
import { labHint, teethHint } from './visitHints'

type Me = Schemas['BookingViewsMe']
type Appointment = Schemas['AppointmentView']
type Step = Schemas['TreatmentStepView']

/** Итог «Отметить сделанным»: сколько этапов, какие строки добавились в услуги приёма, какие этапы — без услуги прайса. */
type Marked = { count: number; added: string[]; unpriced: string[]; teeth: string | null; next: Step | null; lab: Step[] }

/** «Коронка (14, 15) × 2» — строка услуги, добавленная из плана. */
function lineText(l: Schemas['ServiceLine']): string {
  return `${l.name}${l.teeth.length ? ` (${l.teeth.join(', ')})` : ''}${l.qty > 1 ? ` × ${l.qty}` : ''}`
}

/**
 * Блок «Что сделали сегодня?» внутри карточки приёма (не отдельное окно: после «состоялся» в карточке уже
 * открывается оплата — второе окно поверх неё было бы лишним). Показывается, только если приём недавно
 * отметили «состоялся» и у пользователя есть право на план.
 *
 * Подсказки Альтрона (владелец, 2026-12-24: «предлагает заполнить за врача и делает это по подтверждению»): что можно
 * дописать из уже записанного — этапы плана и зуб в услуге — уже отмечено галочками, врач нажимает «Да, заполнить». Без
 * «Да» ничего не сохраняем; диагноз и жалобы не придумываем; ИИ здесь не участвует.
 *
 * @param primary залитая кнопка — когда в карточке нет другой главной (например, «Принять оплату»)
 * @param onLab открыть заказ-наряд, заполненный по приёму
 */
export function PlanDone({ appointment: a, me, primary, onLab }: { appointment: Appointment; me: Me; primary: boolean; onLab?: () => void }) {
  const ask = useAskPlanDone(a.id)
  const allowed = a.status === 'DONE' && canMarkPlan(me, a)
  const [marked, setMarked] = useState<Marked | null>(null)
  const plan = usePlan(a, allowed && ask)
  if (!allowed) return null
  if (marked != null) {
    return (
      <div className="plan-done-ok">
        {marked.teeth && <p className="tone-ok" role="status">{marked.teeth}</p>}
        {marked.count > 0 && <p className="tone-ok" role="status">Отмечено сделанным: {marked.count} {stepsWord(marked.count)} плана</p>}
        {marked.added.length > 0 && <p className="hint small">Добавлено в услуги приёма: {marked.added.join('; ')}</p>}
        {marked.unpriced.map((t) => <p key={t} className="hint small">«{t}» нет в прайсе — добавьте услугу вручную</p>)}
        {marked.next && !(onLab && marked.lab.includes(marked.next)) && <p className="hint small">Дальше по плану: {stepText(marked.next)}</p>}
        {onLab && marked.lab.length > 0 && (
          <p className="hint small">Впереди {marked.lab.map(stepText).join(', ')} —{' '}
            <button type="button" className="link" onClick={onLab}>🧪 Оформить наряд технику</button></p>
        )}
      </div>
    )
  }
  // Плана ещё нет в кэше — ждём: иначе «Да» по одному зубу закрыло бы вопрос об этапах
  if (!ask || plan.isPending) return null
  return <PlanDoneForm a={a} me={me} steps={(plan.data ?? []).filter((s) => !s.doneAt)} primary={primary} onMarked={setMarked} />
}

/** «36 — Коронка». */
function stepText(s: Step): string {
  return `${s.tooth != null ? `${s.tooth} — ` : ''}${s.title ?? 'Этап'}`
}

function PlanDoneForm({ a, me, steps, primary, onMarked }: {
  a: Appointment; me: Me; steps: Step[]; primary: boolean; onMarked: (m: Marked) => void
}) {
  const client = useQueryClient()
  // Зубы этого приёма — тот же ключ, что у «Зубов» в карточке (обычно уже в кэше)
  const teeth = useQuery({
    queryKey: ['visit-teeth', a.id],
    queryFn: () => unwrap(api.GET('/api/appointments/{id}/teeth', { params: { path: { id: a.id } } })),
    retry: false,
  })
  const orders = useLabOrders({ patientId: a.patient.id }, a.patient.id > 0)
  const ready = !teeth.isPending
  const visitTeeth = (teeth.data ?? []).map((t) => t.number)
  const [picked, setPicked] = useState<number[] | null>(null)
  const offered = ready ? preselected(steps, a, me.services ?? [], visitTeeth) : []
  const chosen = picked ?? offered
  const toggle = (id: number) => setPicked(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id])
  const [withTeeth, setWithTeeth] = useState(true)
  const chosenSteps = steps.filter((s) => chosen.includes(s.id))
  const fix = ready ? teethHint(a.services ?? [], me.services ?? [], visitTeeth, chosenSteps) : null
  const fill = fix && withTeeth ? fix : null
  const hints = offered.length > 0 || fix != null
  const mark = useMutation<Marked, ApiError, number[]>({
    mutationFn: async (stepIds) => {
      let now = a
      let note: string | null = null
      // Сначала зуб в услугу: тогда этап плана на этом зубе ляжет в ту же строку, а не добавит вторую
      if (fill) {
        now = await sendAppointmentAction(a.id, { kind: 'updateLine', lineId: fill.line.id, body: { teeth: fill.teeth, qty: fill.line.qty } })
        applyUpdatedAppointment(client, now)
        note = `Вписано: ${fill.line.name} — ${fill.teeth.length > 1 ? 'зубы' : 'зуб'} ${fill.teeth.join(', ')}`
      }
      // Зубы приёма: отмеченные на карте, этапов, которые сейчас отметили, и вписанные в услугу
      const treated = [...visitTeeth, ...(fill?.teeth ?? []), ...steps.flatMap((s) => stepIds.includes(s.id) && s.tooth != null ? [s.tooth] : [])]
      const rest = steps.filter((s) => !stepIds.includes(s.id))
      const lab = orders.isSuccess ? labHint(steps, stepIds, treated, orders.data) : []
      const result: Marked = { count: stepIds.length, added: [], unpriced: [], teeth: note, next: rest[0] ?? null, lab }
      if (stepIds.length === 0) return result
      const plan = await unwrap(api.POST('/api/appointments/{id}/plan-done', { params: { path: { id: a.id } }, body: { stepIds } }))
      planSaved(client, a.patient.id, plan)
      // Зубы этапов сервер записал на карту отметкой этого приёма — «Зубы» приёма и медкарты обновятся сразу
      planChartChanged(client, a.patient.id, [a.id])
      void client.invalidateQueries({ queryKey: ['comebacks'] })
      void client.invalidateQueries({ queryKey: ['dropped'] })
      // Скидку этапа сервер перенёс в строку услуги приёма (V258), а нет строки с услугой этапа — добавил строку: перечитать
      // приём, иначе в карточке и в оплате оставалась старая цена до повторного открытия (QA 2026-11-24). Новые строки — в итог
      const before = new Set((now.services ?? []).map((l) => l.id))
      const fresh = await unwrap(api.GET('/api/appointments/{id}', { params: { path: { id: a.id } } })).catch(() => null)
      if (fresh) applyUpdatedAppointment(client, fresh)
      return {
        ...result,
        added: (fresh?.services ?? []).filter((l) => !before.has(l.id)).map(lineText),
        // Этап без услуги прайса и без цены строку не добавит — подскажем добавить руками (с ценой — строка с его названием)
        unpriced: steps.filter((s) => stepIds.includes(s.id) && s.serviceTypeId == null && !s.priceSom).map((s) => s.title ?? 'Этап'),
      }
    },
    onSuccess: (m) => {
      onMarked(m)
      forgetPlanDone(a.id)
    },
  })
  if (steps.length === 0 && !fix) return null
  const row = (s: Step) => (
    <li key={s.id}>
      <label className="check">
        <input type="checkbox" checked={chosen.includes(s.id)} disabled={mark.isPending} onChange={() => toggle(s.id)} />
        <span>{s.tooth != null && <span className="num">{s.tooth} — </span>}{s.title}{s.stage > 1 && <span className="hint"> · этап {s.stage}</span>}</span>
      </label>
    </li>
  )
  // Предложенное — на виду, остальные этапы — ниже: порядок не прыгает, пока врач ставит галочки
  const others = steps.filter((s) => !offered.includes(s.id))
  return (
    <section className="plan-done" aria-label="Что сделали сегодня?">
      <h3>{hints ? 'Альтрон: дописать за вас?' : 'Что сделали сегодня?'}</h3>
      <p className="hint small">{hints ? 'Взял из записи, зубов приёма и плана лечения. Лишнее — снимите галочку.'
        : 'Этапы плана лечения. Отмеченные уйдут из «Позвать снова → лечение не закончено».'}</p>
      <ul className="plan-done-list">
        {fix && (
          <li>
            <label className="check">
              <input type="checkbox" checked={withTeeth} disabled={mark.isPending} onChange={() => setWithTeeth(!withTeeth)} />
              <span>Вписать {fix.teeth.length > 1 ? 'зубы' : 'зуб'} <span className="num">{fix.teeth.join(', ')}</span> в услугу «{fix.line.name}»</span>
            </label>
          </li>
        )}
        {offered.length > 0 && <li className="hint small plan-done-group">Сделано по плану:</li>}
        {steps.filter((s) => offered.includes(s.id)).map(row)}
        {hints && others.length > 0 && <li className="hint small plan-done-group">Ещё в плане — отметьте, если сделали:</li>}
        {others.map(row)}
      </ul>
      <div className="actions">
        <button type="button" className={primary ? 'btn primary' : 'btn'} disabled={(chosen.length === 0 && !fill) || mark.isPending}
          onClick={() => mark.mutate(chosen)}>{mark.isPending && <Spinner />}{hints ? 'Да, заполнить' : 'Отметить сделанным'}</button>
        <button type="button" className="btn ghost" disabled={mark.isPending} onClick={() => forgetPlanDone(a.id)}>{hints ? 'Не сейчас' : 'Ничего из плана'}</button>
      </div>
      {mark.error && <p className="error" role="alert">{errorText(mark.error)}</p>}
    </section>
  )
}

function errorText(e: ApiError): string {
  if (e.status === 403) return 'План лечения ведёт врач приёма или руководитель — у вас нет права отмечать этапы.'
  if (e.status === 404) return 'Этап уже удалили или изменили. Откройте план лечения в медкарте.'
  return e.message || 'Не получилось отметить. Проверьте интернет и попробуйте ещё раз.'
}
