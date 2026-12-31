import { useMemo, useRef } from 'react'

import type { Schemas } from '../api/client'
import { useMe } from '../api/me'
import { formatPhone } from '../lib/phone'
import { QrSvg } from '../lib/QrSvg'
import { isAssistant } from '../lib/roles'
import { useOnePage } from '../plan/onePage'
import '../plan/planSheet.css'
import { SheetCare, SheetDoctors, SheetFaq, SheetGoals, SheetGroups, SheetMoney, SheetNext, SheetVariants, SheetWords } from '../plan/SheetBlocks'
import { SheetTeeth } from '../plan/SheetTeeth'
import { headingOf } from '../plan/sheet'
import { usePlanSheet, type PlanSheetData, type SheetLang } from '../plan/usePlanSheet'
import { docDate } from './paper'
import { planPrioritized, type PlanSheetOptions, type PlanView } from './planImage'
import { planVersion, sheetQuery, usePlanOptions } from './planOptions'
import { PlanToothCards } from './PlanToothCards'
import { PrintSheet } from './PrintSheet'

type Step = Schemas['TreatmentStepView']
type Patient = Schemas['PatientView']
type Variant = Schemas['PlanVariantsVariantView']

/**
 * «🖨 План лечения» на A4 (печать браузера = сохранение в PDF). Лист понятен пациенту и старается уместиться на одну страницу
 * (владелец, 2026-12-31): цели простыми словами, кто лечит, зубы цветом по виду работы, этапы с «что это и зачем», цены, частые
 * вопросы, «можно / нельзя» и с чего начать — с QR-кодом записи. Слова и суммы готовит сервер (GET …/plan/sheet), тот же лист
 * уходит PDF. «Подробно по зубам» — по желанию, с новой страницы.
 *
 * «С ценами» — кто видит деньги (ассистенту цены сервер не присылает). Срочность (V267): есть этап не «Желательно» — вид «По
 * срочности» и он по умолчанию. Язык — всего листа: кыргызоязычному пациенту нужен не только пересказ.
 *
 * Только печать и просмотр (2026-12-10, владелец: «везде разные кнопки»): отправить пациенту — одна кнопка «📤 Отправить план
 * пациенту» (PlanSendSheet). Оттуда «🖨 Распечатать» открывает этот лист с теми же настройками (`initial`).
 */
export function PlanPrint({ patient, steps, variants, initial, onClose }: {
  patient: Patient; steps: Step[]; variants?: Variant[]; initial?: Partial<PlanSheetOptions>; onClose: () => void
}) {
  const me = useMe().data
  const [options, setOptions] = usePlanOptions(steps, variants, initial)
  const money = Boolean(me && !isAssistant(me))
  const data = usePlanSheet(patient.id, planVersion(steps, variants), sheetQuery(options))
  const sheet = useRef<HTMLElement>(null)
  return (
    <PrintSheet title="План лечения" onClose={onClose} sheetRef={sheet} ready={data.ready} ky={options.lang === 'ky'}
      tools={<PlanSheetTools options={options} onChange={setOptions} steps={steps} variants={variants} money={money} hint="Примечание — напечатается под планом" />}>
      {() => <PlanPaper patient={patient} steps={steps} variants={variants} data={data} options={options} />}
    </PrintSheet>
  )
}

const VIEWS: [PlanView, string][] = [['stages', 'По этапам'], ['teeth', 'По зубам'], ['priority', 'По срочности']]
const LANGS: [SheetLang, string][] = [['ru', 'По-русски'], ['ky', 'Кыргызча']]

/** Переключатели листа: вид, язык, цены, «Подробно по зубам» и примечание. */
export function PlanSheetTools({ options, onChange, steps, variants, money, hint }: {
  options: PlanSheetOptions; onChange: (next: PlanSheetOptions) => void; steps: Step[]; variants?: Variant[]; money: boolean; hint: string
}) {
  const set = (change: Partial<PlanSheetOptions>) => onChange({ ...options, ...change })
  const prioritized = planPrioritized(steps, variants)
  const priced = [...steps, ...(variants ?? []).flatMap((v) => v.steps ?? [])].some((s) => s.priceSom != null)
  return (
    <>
      <div className="segments" role="group" aria-label="Вид плана">
        {VIEWS.filter(([view]) => view !== 'priority' || prioritized).map(([view, name]) => (
          <button key={view} type="button" aria-pressed={options.view === view} onClick={() => set({ view })}>{name}</button>
        ))}
      </div>
      <div className="segments" role="group" aria-label="Язык листа">
        {LANGS.map(([lang, name]) => <button key={lang} type="button" aria-pressed={options.lang === lang} onClick={() => set({ lang })}>{name}</button>)}
      </div>
      {money && priced && (
        <label className="check"><input type="checkbox" checked={options.withPrices} onChange={(e) => set({ withPrices: e.target.checked })} /> С ценами</label>
      )}
      {!variants?.length && steps.some((s) => !s.doneAt && s.tooth != null) && (
        <label className="check"><input type="checkbox" checked={options.details} onChange={(e) => set({ details: e.target.checked })} /> Подробно по зубам — ещё лист</label>
      )}
      <textarea aria-label="Примечание на листе" rows={2} maxLength={1000} placeholder={hint} value={options.note} onChange={(e) => set({ note: e.target.value })} />
    </>
  )
}

/**
 * Содержимое листа плана — в окне печати, во вкладке «📄 Лист» (ассистент) и в картинке «📤 Отправить план пациенту» одно и то же.
 * Кегль, колонки и сколько вопросов показать — подбирает {@link useOnePage}; план, который и так не помещается, — на двух.
 */
export function PlanPaper({ patient, steps, variants, data, options }: {
  patient: Patient; steps: Step[]; variants?: Variant[]; data: PlanSheetData; options: PlanSheetOptions
}) {
  const me = useMe().data
  const root = useRef<HTMLDivElement>(null)
  const { sheet, teeth, qr } = data
  const note = options.note.trim()
  // Что меняет высоту листа: сами данные, примечание, карта зубов и QR-код
  const key = useMemo(() => ({ sheet, teeth, qr, note }), [sheet, teeth, qr, note])
  useOnePage(root, key)
  if (data.error) return <p className="error" role="alert">Лист не загрузился: {data.error}</p>
  if (!sheet) return <p className="hint" role="status">Готовим лист…</p>
  const { labels } = sheet
  const prices = Boolean(sheet.money || sheet.variants?.some((v) => v.totalSom != null))
  // Расшифровка подписи врача: врач в плане один — он; несколько — кто печатает, если он среди них; иначе впишут сами
  const signer = sheet.doctors.length === 1 ? sheet.doctors[0] : sheet.doctors.find((d) => d.id === me?.doctorId)
  // За ребёнка подписывает представитель (V164)
  const patientSign = patient.guardian?.fullName || patient.fullName
  const heading = headingOf(sheet.groups, labels)
  return (
    <>
      <div ref={root} className="ps by-kind" lang={options.lang}>
        <div className="ps-top">
          <div>
            <h1>{labels.title}</h1>
            <p className="ps-patient">{patient.fullName}</p>
            <p className="ps-dim">
              {patient.birthDate && `${labels.born} ${patient.birthDate.split('-').reverse().join('.')} · `}{labels.date} {docDate(new Date().toISOString())}
            </p>
            {sheet.summary && <p className="ps-summary">{sheet.summary}</p>}
          </div>
          <SheetDoctors sheet={sheet} />
        </div>
        <SheetGoals sheet={sheet} />
        {sheet.explanation && <p className="ps-explain"><b>{labels.explanation}.</b> {sheet.explanation}</p>}
        <SheetTeeth patient={patient} sheet={sheet} teeth={teeth} steps={steps} />
        {sheet.variants?.length ? <SheetVariants sheet={sheet} /> : (
          <section className="ps-stages" aria-label={heading}>
            <h2>{heading}</h2>
            <SheetGroups sheet={sheet} groups={sheet.groups} />
          </section>
        )}
        <SheetWords sheet={sheet} />
        <SheetMoney sheet={sheet} />
        {(sheet.faq.length > 0 || sheet.care.length > 0) && <div className="ps-help"><SheetFaq sheet={sheet} /><SheetCare sheet={sheet} /></div>}
        <SheetNext sheet={sheet} contacts={(
          <p className="ps-next-phone">
            {sheet.next?.phone && <b>{formatPhone(sheet.next.phone)}</b>}
            {qr && <small>{labels.scan}</small>}
          </p>
        )}>
          {qr && <span className="ps-qr"><QrSvg qr={qr} label={labels.scan ?? ''} /></span>}
        </SheetNext>
        {note && <p><b>{labels.note}:</b> {note}</p>}
        <p className="ps-dim">{[labels.changes, prices ? labels.changesPrices : null, prices ? labels.agreePrices : labels.agree].filter(Boolean).join(' ')}</p>
        <div className="ps-signs">
          {sheet.variants?.length ? <span>{labels.chosen}</span> : null}
          <span>{labels.signDoctor}<i />{signer?.name}</span>
          <span>{labels.patient}<i />{patientSign}</span>
          <span>{labels.date}: {docDate(new Date().toISOString())}</span>
        </div>
      </div>
      {options.details && !variants?.length && <PlanToothCards patientId={patient.id} steps={steps} prices={prices} lang={options.lang} />}
    </>
  )
}
