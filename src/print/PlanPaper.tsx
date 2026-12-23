import { useQuery } from '@tanstack/react-query'
import { useRef, useState } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { useMe } from '../api/me'
import { isAssistant } from '../lib/roles'
import { somText } from '../lib/time'
import { stagesOf } from '../lib/planStages'
import { totalsOf, totalText } from '../medical/stepDiscount'
import { PriceCell } from '../medical/StepPrice'
import { canalCount } from '../medical/canals'
import { assignText, byTooth, planDoctors } from '../lib/planSteps'
import { priorityGroups, priorityGrouped, priorityText } from '../lib/planPriority'
import { docDate, signDate } from './paper'
import { PrintSheet } from './PrintSheet'
import { PlanChart } from './PlanChart'
import { planSummary } from './planSummary'
import { PlanToothCards } from './PlanToothCards'
import { planPrioritized, type PlanSheetOptions, type PlanView } from './planImage'

type Step = Schemas['TreatmentStepView']
type Patient = Schemas['PatientView']
type Variant = Schemas['PlanVariantsVariantView']
type View = PlanView

/**
 * «🖨 План лечения» на A4 (печать браузера = сохранение в PDF): шапка клиники (PrintSheet), пациент и дата
 * рождения, врач, зубная формула обеих челюстей цветом (PlanChart, шаг 4А), этапы «По этапам» или «По зубам»
 * с услугами, врачом и сроком этапа и ценами, итог за этап и всего, сколько выполнено и осталось, долг за проведённое
 * лечение (если есть), «ознакомлен(а)» и подписи с датой. Врач в шапке — ответственные за этапы (planDoctors), под
 * подписями — фамилии врача и пациента (за ребёнка — представителя) и сегодняшняя дата: руками ничего не вписывают.
 * «С ценами» — кто видит деньги (ассистенту цены сервер не присылает, долг не запрашиваем); снять галочку — экземпляр
 * пациенту без цен.
 * Срочность (V267): есть этап не «Желательно» — вид «По срочности» (группы «🔴 Срочно» с итогом) и он по умолчанию.
 *
 * Только печать и просмотр (2026-12-10, владелец: «везде разные кнопки»): отправить пациенту — одна кнопка
 * «📤 Отправить план пациенту» (PlanSendSheet): ссылкой, картинкой этого листа или PDF. Оттуда «🖨 Распечатать» открывает
 * этот лист с теми же видом, ценами и примечанием (`initial`).
 */
export function PlanPrint({ patient, steps, variants, initial, onClose }: {
  patient: Patient; steps: Step[]; variants?: Variant[]; initial?: Partial<PlanSheetOptions>; onClose: () => void
}) {
  const me = useMe().data
  const [note, setNote] = useState(initial?.note ?? '')
  const prioritized = planPrioritized(steps, variants)
  const [view, setView] = useState<View>(initial?.view ?? (prioritized ? 'priority' : 'stages'))
  const money = Boolean(me && !isAssistant(me))
  const [withPrices, setWithPrices] = useState(initial?.withPrices ?? true)
  const [explain, setExplain] = useState(true)
  const [lang, setLang] = useState<'ru' | 'ky'>('ru')
  const sheet = useRef<HTMLElement>(null)
  return (
    <PrintSheet title="План лечения" onClose={onClose} sheetRef={sheet}
      tools={
        <>
          <div className="segments" role="group" aria-label="Вид плана">
            <button type="button" aria-pressed={view === 'stages'} onClick={() => setView('stages')}>По этапам</button>
            <button type="button" aria-pressed={view === 'teeth'} onClick={() => setView('teeth')}>По зубам</button>
            {prioritized && <button type="button" aria-pressed={view === 'priority'} onClick={() => setView('priority')}>По срочности</button>}
          </div>
          {money && steps.some((s) => s.priceSom != null) && (
            <label className="check"><input type="checkbox" checked={withPrices} onChange={(e) => setWithPrices(e.target.checked)} /> С ценами</label>
          )}
          {!variants?.length && (
            <label className="check"><input type="checkbox" checked={explain} onChange={(e) => setExplain(e.target.checked)} /> Объяснения по зубам</label>
          )}
          {!variants?.length && explain && (
            <div className="segments" role="group" aria-label="Язык объяснений">
              <button type="button" aria-pressed={lang === 'ru'} onClick={() => setLang('ru')}>По-русски</button>
              <button type="button" aria-pressed={lang === 'ky'} onClick={() => setLang('ky')}>Кыргызча</button>
            </div>
          )}
          <textarea aria-label="Примечание на листе" rows={2} maxLength={1000} placeholder="Примечание — напечатается под планом"
            value={note} onChange={(e) => setNote(e.target.value)} />
        </>
      }>
      {() => <PlanPaper patient={patient} steps={steps} variants={variants} view={view} withPrices={withPrices} note={note} explain={explain} lang={lang} />}
    </PrintSheet>
  )
}

/**
 * Содержимое листа плана — в окне печати, во вкладке «📄 Лист» (ассистент), в картинке и PDF «📤 Отправить план пациенту» одно и то же.
 * Цены — у тех, кто видит деньги, и с галочкой «С ценами»; долг за проведённое лечение запрашиваем только у них.
 */
export function PlanPaper({ patient, steps, variants, view = 'stages', withPrices = true, note = '', explain = true, lang = 'ru' }: {
  patient: Patient
  steps: Step[]
  variants?: Variant[]
  view?: View
  withPrices?: boolean
  note?: string
  /** Сводка одной строкой и карточки «Что сделаем с каждым зубом» (не у вариантов: там у каждого свой список) */
  explain?: boolean
  /** Язык сводки и карточек: лист — договор по-русски, объяснения пациенту — на его языке */
  lang?: 'ru' | 'ky'
}) {
  const me = useMe().data
  const money = Boolean(me && !isAssistant(me))
  const prices = money && withPrices && steps.some((s) => s.priceSom != null)
  const assigned = steps.some((s) => s.doctorName || s.dueOn)
  const patientId = patient.id
  const debts = useQuery({
    queryKey: ['debts', 'patient', patientId],
    queryFn: () => unwrap(api.GET('/api/appointments/debts', { params: { query: { patientId } } })),
    enabled: money,
    retry: false,
  })
  const debt = (debts.data ?? []).reduce((sum, d) => sum + d.debtSom, 0)
  // Врач листа — ответственные за этапы плана, а не тот, кто печатает: лист чаще печатает регистратура или руководитель
  // (владелец 2026-12-23: «почему не заполняется врач»). Этапам врач не назначен — тот, кто печатает, если он врач
  const mine = (me?.doctors ?? []).find((d) => d.id === me?.doctorId)?.fullName
  const planned = planDoctors(variants ? [...steps, ...variants.flatMap((v) => v.steps ?? [])] : steps)
  const doctors = planned.length ? planned : mine ? [mine] : []
  // Расшифровка подписи врача: врач в плане один — он; несколько — тот, кто печатает, если он среди них; иначе впишут сами
  const signer = doctors.length === 1 ? doctors[0] : mine && doctors.includes(mine) ? mine : undefined
  // За ребёнка подписывает представитель (V164)
  const guardian = patient.guardian?.fullName
  // Итоги — к оплате, со скидками этапов (V257); скидка — отдельной строкой
  const allT = totalsOf(steps)
  const all = allT.pay
  const left = totalsOf(steps.filter((s) => !s.doneAt)).pay
  // Несколько вариантов (V254): рисунок — все зубы вариантов, ниже у каждого свои этапы и итог
  const chartSteps = variants ? variants.flatMap((v) => (v.steps ?? []).filter((s) => !s.doneAt)) : steps
  return (
    <>
      <h1>План лечения</h1>
      {explain && !variants && planSummary(steps, prices) && <p className="plan-summary" lang={lang}>{planSummary(steps, prices, lang)}</p>}
      <dl>
        <dt>Пациент</dt><dd>{patient.fullName}</dd>
        {patient.birthDate && <><dt>Дата рождения</dt><dd>{patient.birthDate.split('-').reverse().join('.')}</dd></>}
        <dt>Дата</dt><dd>{docDate(new Date().toISOString())}</dd>
        <dt>{doctors.length > 1 ? 'Врачи' : 'Врач'}</dt><dd>{doctors.length ? doctors.join(', ') : '________________________'}</dd>
      </dl>
      <PlanChart patient={patient} steps={chartSteps} />
      {explain && !variants && <PlanToothCards patientId={patient.id} steps={steps} prices={prices} lang={lang} />}
      {explain && !variants && steps.some((s) => !s.doneAt) && <h2 className="plan-table-title">Смета и этапы</h2>}
      {variants ? (
        <>
          <p className="note">Врач подготовил {variants.length} варианта лечения — выберите удобный.</p>
          {variants.map((v) => {
            const open = (v.steps ?? []).filter((s) => !s.doneAt)
            const t = totalsOf(open)
            return (
              <section key={v.id ?? 0} className="plan-variant-sheet">
                <h2>{v.label}</h2>
                <PlanTable steps={open} view={view} prices={prices} assigned={assigned} />
                {prices && <p className="total">Итого по варианту: {totalText(t)}</p>}
              </section>
            )
          })}
        </>
      ) : (
        <>
          <PlanTable steps={steps} view={view} prices={prices} assigned={assigned} />
          {prices && (
            <>
              {allT.off > 0 && <p className="r">Сумма по плану: {somText(allT.full)} · скидка −{somText(allT.off)}</p>}
              <p className="total">{allT.off > 0 ? 'Итого со скидкой' : 'Итого'}: {somText(all)}{left !== all ? ` · осталось: ${somText(left)}` : ''}</p>
              {left !== all && <p className="r">Уже выполнено на {somText(all - left)}</p>}
            </>
          )}
        </>
      )}
      {money && withPrices && debt > 0 && <p className="r"><b>Осталось оплатить за проведённое лечение: {somText(debt)}</b></p>}
      {note.trim() && <p><b>Примечание:</b> {note.trim()}</p>}
      <p className="note">План может меняться по результатам лечения.{prices ? ' Цены — на дату плана.' : ''}</p>
      {variants && <p>Выбранный вариант: № ______</p>}
      <p>С планом лечения{prices ? ' и его стоимостью' : ''} ознакомлен(а), согласен(на).</p>
      <div className="signatures">
        <span>Врач ____________________{signer ? <small> {signer}</small> : null}</span>
        <span>{guardian ? 'Представитель пациента' : 'Пациент'} ____________________<small> {guardian || patient.fullName}</small></span>
      </div>
      <p className="sign-date">Дата {signDate()}</p>
    </>
  )
}

/** Таблица этапов листа: «По этапам» или «По зубам», сквозной номер, врач и срок, цена и статус. */
function PlanTable({ steps, view, prices, assigned }: { steps: Step[]; view: View; prices: boolean; assigned: boolean }) {
  const stages = stagesOf(steps)
  const open = steps.filter((s) => !s.doneAt)
  const done = steps.filter((s) => s.doneAt)
  const groups = view === 'priority' && priorityGrouped(open)
    ? [...priorityGroups(open).map((g) => ({ key: `p${g.priority}`, title: priorityText(g.priority), items: g.items, total: g.total,
      subtotal: `Итого: ${priorityText(g.priority)}` })),
    ...(done.length ? [{ key: 'done', title: '✓ Сделано', items: done, total: 0, subtotal: '' }] : [])]
    : view !== 'teeth'
    ? stages.map((st) => ({ key: `s${st.stage}`, title: stages.length > 1 ? `Этап ${st.stage}` : null, items: st.items, total: st.total,
      subtotal: `Итого за этап ${st.stage}` }))
    : byTooth(steps).map((g) => ({ key: `t${g.tooth ?? 0}`, title: g.tooth != null ? `Зуб ${g.tooth}` : 'Вся полость рта', items: g.items,
      total: totalsOf(g.items).pay, subtotal: g.tooth != null ? `Итого по зубу ${g.tooth}` : 'Итого' }))
  // Сквозной номер строки через все группы (не счётчиком в render: лист перерисовывается)
  const number = new Map(groups.flatMap((g) => g.items).map((s, i) => [s.id, i + 1]))
  const columns = 4 + (assigned ? 1 : 0) + (prices ? 1 : 0)
  return (
    <table aria-label="Этапы плана" className="plan-table">
      <thead>
        <tr><th>№</th><th>Зуб</th><th>Что сделать</th>{assigned && <th>Врач, срок</th>}{prices && <th className="r">Цена</th>}<th>Статус</th></tr>
      </thead>
      {groups.map((g) => (
        <tbody key={g.key}>
          {g.title && (view === 'teeth' || groups.length > 1) && (
            <tr className="stage-row"><th colSpan={columns} scope="rowgroup">{g.title}</th></tr>
          )}
          {g.items.map((s) => (
            <tr key={s.id}>
              <td>{number.get(s.id)}</td>
              <td>{view === 'teeth' ? `этап ${s.stage}` : s.tooth ?? '—'}</td>
              <td>{s.title}{s.canals ? ` · ${canalCount(s.canals)}` : ''}{view === 'priority' && stages.length > 1 && !s.doneAt ? <small> · этап {s.stage}</small> : null}</td>
              {assigned && <td className={s.overdue ? 'assign overdue' : 'assign'}>{assignText(s)}{s.overdue ? ' · просрочен' : ''}</td>}
              {prices && <td className="r"><PriceCell step={s} /></td>}
              <td>{s.doneAt ? `сделано ${docDate(s.doneAt)}` : 'в плане'}</td>
            </tr>
          ))}
          {prices && groups.length > 1 && g.total > 0 && (view !== 'teeth' || g.items.length > 1) && (
            <tr className="subtotal"><td colSpan={3 + (assigned ? 1 : 0)} className="r">{g.subtotal}</td><td className="r">{somText(g.total)}</td><td /></tr>
          )}
        </tbody>
      ))}
    </table>
  )
}
