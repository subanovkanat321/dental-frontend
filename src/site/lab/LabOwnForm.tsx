import { useRef, useState } from 'react'

import type { Schemas } from '../../api/client'
import { phoneFromInput } from '../../clinic/phone'
import { PhoneInput } from '../../clinic/PhoneInput'
import { DateInput } from '../../layout/DateInput'
import { Select } from '../../layout/Select'
import { TimeInput } from '../../layout/TimeInput'
import { ask } from '../../lib/confirm'
import { daysText } from '../../lib/labSite'
import { addDays, somText, todayIn } from '../../lib/time'
import type { LinkLang } from '../linkPage'
import type { SiteProblem } from '../web'
import { LabClinicPick } from './LabClinicPick'
import { pickedName, type Picked } from './labClinicPick'
import { LabDoctorField } from './LabDoctorField'
import { doctorsOf } from './labDoctors'
import { LabIcon } from './LabIcon'
import { askedLine, counted, emptyLine, likeLines, MAX_WORKS, totalOf, wasLines, workDraft, type Line } from './labLines'
import { newMark } from './labMark'
import { moneyText } from './labMoneyTexts'
import { hourOf, ownText, type OwnOrder } from './labOwnTexts'
import { LabCard } from './LabUi'
import { LabWorkFields, LabWorkLine } from './LabWorkFields'

type Own = Schemas['LabClientViewsOwn']
export type OrderDraft = Schemas['LabClientViewsOrderDraft']

/** Когда работы забирают: остальные часы — по «Другие часы». */
const HOURS = { from: 8, to: 20 }
/** Поле работы в ответе сервера: «works[1].teeth». */
const WORK_FIELD = /^works\[(\d+)\]\.(\w+)$/

/**
 * Новый заказ клиники вне Tish или правка (was); like — «Повторить заказ»: клиника, работы и цвет оттуда. Клиника — последняя, с
 * которой работали. Работ бывает несколько (V567): открыта одна, остальные — строками. Сумма и срок подставляются сами: цена единицы
 * из прайса или прошлая этой клинике, на число зубов; срок — самый долгий из обычных для этих работ. Вписали своё — его не трогаем.
 * Одна колонка сверху вниз: для кого, что сделать, срок и комментарий (владелец, 31.12.2026: «не делить экран на два»).
 */
export function LabOwnForm({ lang, own, was, like, asked, client: given, busy, problem, onSave, onCancel }: {
  lang: LinkLang; own: Own; was?: OwnOrder; like?: OwnOrder; /** Со слов «Альтрону»: работа, зубы, цвет и срок */ asked?: URLSearchParams; client?: number; busy: boolean; problem?: SiteProblem | null
  onSave: (draft: OrderDraft) => void; onCancel: () => void
}) {
  const tr = ownText(lang)
  const money = moneyText(lang)
  const latest = own.orders.reduce<OwnOrder | null>((a, o) => !a || o.id > a.id ? o : a, null)
  const [client, setClient] = useState(String((was ?? like)?.clientId ?? given ?? latest?.clientId ?? own.clients[0]?.id ?? ''))
  // Метку ставим сами; вторая такая же работа — другой пациент, поэтому и у «Повторить» она новая
  const [ownMark] = useState(() => was ? '' : newMark(own.orders.map((o) => o.mark)))
  const [f, setF] = useState({ clientName: '', clientPhone: '', labName: '', doctor: (was ?? like)?.doctor ?? '', mark: was ? was.mark ?? '' : ownMark, note: was?.note ?? '', priceReason: '' })
  const [clinic, setClinic] = useState<Picked | null>(null)
  const [picked, setPicked] = useState<string | null>(was ? was.dueOn ?? '' : asked?.get('due') ?? null)
  const [hour, setHour] = useState(was?.dueAt ? hourOf(was.dueAt) : '')
  const [lines, setLines] = useState<Line[]>(() => was ? wasLines(own, was) : like ? likeLines(like) : [asked ? askedLine(asked) : emptyLine(0)])
  // Работа одна — открыта сразу; несколько — видно все, открывают ту, что правят
  const [open, setOpen] = useState<{ key: number | null; fresh?: boolean; after?: SiteProblem | null }>({ key: lines.length === 1 ? lines[0]!.key : null })
  const [tried, setTried] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  const set = (part: Partial<typeof f>) => setF((x) => ({ ...x, ...part }))
  const today = todayIn()
  const clientId = client === '' ? null : Number(client)
  const works = lines.map((l) => counted(own, clientId, l))
  const total = totalOf(works)
  const repriced = was?.priceSom != null && total !== was.priceSom
  const days = Math.max(0, ...works.map((c) => c.row?.days ?? 0))
  const due = picked ?? (days ? addDays(today, days) : '')
  const isNew = !was && client === ''
  const askLab = !was && !own.labName

  // Чего не хватает — говорим под полем, когда нажали «Сохранить»: серая кнопка без объяснения ни о чём не говорит
  const missing: Partial<Record<keyof typeof f, string>> = {
    ...(isNew && !clinic && !f.clientName.trim() ? { clientName: tr('needName') } : {}), ...(isNew && !clinic && !f.clientPhone.trim() ? { clientPhone: tr('needPhone') } : {}),
    ...(askLab && !f.labName.trim() ? { labName: tr('needName') } : {}),
  }
  const unnamed = lines.find((l) => !l.work.trim())
  const refused = problem?.errors ?? []
  const error = (field: string) => (tried ? missing[field as keyof typeof f] : undefined) ?? refused.find((e) => e.field === field)?.message
  const errorLine = (field: string) => error(field) && <span className="error" role="alert">{error(field)}</span>
  // Сервер не принял свёрнутую работу — открываем её: ошибка должна быть под своим полем
  const wrong = refused.map((e) => WORK_FIELD.exec(e.field)).find((m) => m != null)
  const shown = wrong && open.after !== problem ? lines[Number(wrong[1])]?.key ?? open.key : open.key
  const toOpen = (key: number | null, fresh = false) => setOpen({ key, fresh, after: problem })
  const known = (field: string) => ['clientName', 'clientPhone', 'labName', 'doctor', 'mark', 'note', 'dueOn', 'priceReason'].includes(field) || WORK_FIELD.test(field)

  const text = (key: keyof typeof f, label: string, max: number, place?: string, more: Record<string, unknown> = {}, hint?: string) => (
    <label className="field"><span>{label}</span>
      <input value={f[key]} maxLength={max} placeholder={place} aria-invalid={error(key) ? true : undefined} onChange={(e) => set({ [key]: e.target.value })} {...more} />
      {errorLine(key)}
      {hint && <span className="hint small">{hint}</span>}
    </label>
  )
  const whose = was ? <div className="field"><span>{tr('client')}</span><p className="lab-forwhom">{own.clients.find((c) => c.id === was.clientId)?.name}</p></div> : (
    <div className="field"><span>{tr('client')}</span>
      <Select aria-label={tr('client')} locale={lang} value={client} onChange={(e) => { setClient(e.target.value); setClinic(null); set({ doctor: '' }) }}>
        {own.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        <option value="">{tr('newClient')}</option>
      </Select>
    </div>
  )
  const focusWrong = () => requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus())
  /** Работа без названия — открыть её и сказать об этом; все названы — можно дальше. */
  const allNamed = () => {
    if (!unnamed) return true
    setTried(true)
    toOpen(unnamed.key)
    focusWrong()
    return false
  }
  const add = () => {
    if (!allNamed()) return
    const next = emptyLine(Math.max(...lines.map((l) => l.key)) + 1)
    setTried(false)
    setLines([...lines, next])
    toOpen(next.key, true)
  }
  const remove = async (l: Line) => {
    if (l.line != null && !await ask(tr('dropWorkAsk', { work: l.work }), { ok: tr('drop'), cancel: tr('cancel'), danger: true })) return
    const rest = lines.filter((x) => x.key !== l.key)
    setLines(rest)
    toOpen(rest.length === 1 ? rest[0]!.key : null)
  }
  const save = () => {
    if (busy) return
    if (Object.keys(missing).length > 0) {
      setTried(true)
      if (unnamed) toOpen(unnamed.key)
      return focusWrong()
    }
    if (!allNamed()) return
    onSave({
      ...(was ? {} : isNew ? clinic ? { clinicCode: clinic.clinic.code, clientName: pickedName(clinic), ...(f.clientPhone.trim() ? { clientPhone: phoneFromInput(f.clientPhone) } : {}) }
        : { clientName: f.clientName.trim(), clientPhone: phoneFromInput(f.clientPhone) } : { clientId: Number(client) }),
      ...(askLab ? { labName: f.labName.trim() } : {}),
      // Пустая строка — «стереть врача»: нужна, только если он был
      doctor: f.doctor.trim() || (was?.doctor ? '' : undefined), mark: f.mark.trim() || undefined, dueOn: due || undefined, dueAt: due && hour ? hour : undefined, note: f.note.trim() || undefined, ...(repriced && f.priceReason.trim() ? { priceReason: f.priceReason.trim() } : {}),
      works: lines.map((l, i) => workDraft(l, works[i]!)),
    })
  }
  return (
    <form ref={form} className="lab-draft" noValidate onSubmit={(e) => { e.preventDefault(); save() }}>
      <LabCard title={tr('forWhom')}>
        {isNew && own.clients.length > 0 && whose}
        {isNew && <LabClinicPick lang={lang} name={f.clientName} picked={clinic} error={error('clientName')} onName={(clientName) => set({ clientName })} onPick={(p) => { setClinic(p); set({ doctor: p?.doctor ?? '' }) }} />}
        <div className="lab-fields">
          {!isNew && whose}
          {/* У клиники Tish номер уже есть; не указан — сервер попросит, тогда поле и появится */}
          {isNew && (!clinic || error('clientPhone')) && (
            <div className="field"><span>{tr('phone')}</span>
              <PhoneInput label={tr('phone')} locale={lang} value={f.clientPhone} invalid={Boolean(error('clientPhone'))} onChange={(clientPhone) => set({ clientPhone })} />
              {errorLine('clientPhone')}
              <span className="hint small">{tr('phoneHint')}</span>
            </div>
          )}
          <LabDoctorField key={clinic?.clinic.code ?? client} lang={lang} names={clinic ? clinic.clinic.doctors : doctorsOf(own, clientId)} value={f.doctor} error={error('doctor')} onChange={(doctor) => set({ doctor })} />
          {text('mark', tr('mark'), 20, tr('markHint'), { autoComplete: 'off' }, ownMark !== '' && f.mark === ownMark ? tr('markOwn') : undefined)}
          {askLab && text('labName', tr('labName'), 80, undefined, { autoComplete: 'organization' }, tr('labNameHint'))}
        </div>
      </LabCard>
      {lines.map((l, i) => l.key !== shown
        ? <LabWorkLine key={l.key} lang={lang} line={l} counted={works[i]!} n={i + 1} onOpen={() => toOpen(l.key, true)} />
        : (
          <LabWorkFields key={l.key} lang={lang} line={l} counted={works[i]!} own={own} clientId={clientId} title={lines.length > 1 ? tr('workN', { n: i + 1 }) : tr('workCard')} fresh={Boolean(open.fresh)}
            error={(field) => tried && field === 'work' && !l.work.trim() ? tr('needWork') : refused.find((e) => e.field === `works[${i}].${field}`)?.message}
            onChange={(part) => setLines(lines.map((x) => x.key === l.key ? { ...x, ...part } : x))} onRemove={lines.length > 1 ? () => void remove(l) : undefined} />
        ))}
      <div className="lab-worksfoot">
        {lines.length < MAX_WORKS && <button type="button" className="btn" onClick={add}><LabIcon name="plus" size={18} />{tr('addWork')}</button>}
        {lines.length > 1 && total != null && <p><span className="hint">{tr('total')}</span><strong className="num">{somText(total)}</strong></p>}
      </div>
      {repriced && (
        <LabCard title={money('reason')} hint={money('reasonHint')}>
          <div className="lab-flags">{(['r1', 'r2', 'r3'] as const).map((k) => <button key={k} type="button" className="btn small lab-chip" aria-pressed={f.priceReason === money(k)} onClick={() => set({ priceReason: money(k) })}>{money(k)}</button>)}</div>
          <label className="field"><input value={f.priceReason} maxLength={100} aria-label={money('reason')} placeholder={money('aboutPh')} onChange={(e) => set({ priceReason: e.target.value })} />{errorLine('priceReason')}</label>
        </LabCard>
      )}
      <LabCard title={tr('whenHow')}>
        <div className="field"><span>{tr('dueLabel')}</span>
          <div className="lab-duerow">
            <div className="lab-days">
              {([['tomorrow', 1], ['in3', 3], ['in7', 7]] as const).map(([key, n]) => (
                <button key={key} type="button" className="btn" aria-pressed={due === addDays(today, n)} onClick={() => setPicked(addDays(today, n))}>{tr(key)}</button>
              ))}
            </div>
            <div className="lab-when">
              <DateInput weekday short locale={lang} aria-label={tr('dueLabel')} placeholder={tr('dueOther')} min={was?.dueOn && was.dueOn < today ? was.dueOn : today} value={due} onChange={(e) => setPicked(e.target.value)} />
              <TimeInput clearable hours={HOURS} locale={lang} aria-label={tr('dueAt')} value={due ? hour : ''} disabled={!due} onChange={setHour} />
            </div>
          </div>
          {picked == null && days > 0 && <span className="hint small">{tr('dueByPrice', { days: daysText(days, lang) })}</span>}
          {errorLine('dueOn')}
        </div>
        <label className="field"><span>{tr('note')}</span>
          <textarea rows={2} maxLength={500} value={f.note} placeholder={tr('notePlace')} aria-invalid={error('note') ? true : undefined} onChange={(e) => set({ note: e.target.value })} />
          <span className="hint small">{tr('noteHint')}</span>
          {errorLine('note')}
        </label>
      </LabCard>
      {problem && !refused.some((e) => known(e.field)) && <p className="error" role="alert">{refused[0]?.message ?? problem.detail ?? tr('failed')}</p>}
      <div className="lab-savebar is-form">
        <button type="button" className="btn" onClick={onCancel}>{tr('cancel')}</button>
        <button type="submit" className="btn primary" disabled={busy}>{tr('save')}</button>
      </div>
    </form>
  )
}
