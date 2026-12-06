import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import type { Schemas } from '../api/client'
import { useBack } from '../lib/back'
import { canEditDoctor } from '../lib/roles'
import { addDays, dateOf, formatPhone, somText, timeOf, todayIn } from '../lib/time'
import { DirectoryEntryForm, type DirectoryEntryBody, type DirectoryWords } from '../clinic/DirectoryEntryForm'
import { DateInput } from '../layout/DateInput'
import { Select } from '../layout/Select'
import { SheetHead } from '../layout/SheetHead'
import { useSwipeDown } from '../layout/useSwipeDown'
import { PatientField, type TaskPatient } from '../tasks/TaskDialog'
import { activeUpcoming, treatingDoctorId, usePatientCard } from '../schedule/patientCard'
import { useLabs, useSaveLab, useSaveOrder, useVisits, type LabKind, type LabOrder } from './api'
import { KINDS, LAB_MARK, VITA_SHADES, dayText, fittingText, seesLabMoney } from './text'
import { SendDialog, SendToTechnician } from './LabSend'
import { PayDialog } from './LabDialogs'
import './lab.css'

type Me = Schemas['BookingViewsMe']

/** Что подставить в новый заказ: из карточки приёма, пациента или этапа плана лечения. */
export type OrderPreset = {
  patient?: TaskPatient
  doctorId?: number
  /**
   * Приём, из которого открыли: если он ещё впереди и не закрыт — это и есть примерка. Без статуса сервер
   * отвечал 422 «Примерка — только на запланированный приём», если приём уже отметили состоявшимся (или
   * отменили) до его времени, а в поле «Примерка» стоял прочерк — непонятно, что исправлять.
   */
  appointment?: { id: number; startAt: string; status?: string }
  kind?: LabKind
  teeth?: string
}

/**
 * «＋ Заказ в лабораторию» и правка заказа: пациент, врач, работа (вид кнопками и зубы через запятую), лаборатория
 * (из справочника или сразу новая), отправлено и срок готовности (кнопки «через 5 / 7 / 10 дней»), примерка (будущий
 * приём пациента), цена технику (кто видит расходы) и заметка. Компьютер — окно по центру, телефон — лист снизу.
 */
export function LabOrderDialog({ me, order, preset, onClose, onSaved }: {
  me: Me
  order?: LabOrder
  preset?: OrderPreset
  onClose: () => void
  onSaved?: (o: LabOrder) => void
}) {
  const today = todayIn()
  const doctors = (me.doctors ?? []).filter((d) => d.active !== false && canEditDoctor(me, d.id))
  const [patient, setPatient] = useState<TaskPatient | null>(order ? { id: order.patientId, fullName: order.patientName } : preset?.patient ?? null)
  const [ownDoctorId, setDoctorId] = useState<number | ''>(order?.doctorId ?? preset?.doctorId
    ?? (me.doctorId != null && doctors.some((d) => d.id === me.doctorId) ? me.doctorId : doctors.length === 1 ? doctors[0]!.id : ''))
  // Врач сам: ближайший приём пациента, иначе последний — пока врача не выбрали руками (и не задан заказом / пресетом)
  const [doctorPicked, setDoctorPicked] = useState(Boolean(order || preset?.doctorId != null))
  const [kind, setKind] = useState<LabKind>(order?.kind ?? preset?.kind ?? 'CROWN')
  const [kindNote, setKindNote] = useState(order?.kindNote ?? '')
  const [teeth, setTeeth] = useState(order?.teeth ?? preset?.teeth ?? '')
  const labs = useLabs(Boolean(order))
  const [labId, setLabId] = useState<number | ''>(order?.labId ?? '')
  const [sentOn, setSentOn] = useState(order?.sentOn ?? today)
  const [dueOn, setDueOn] = useState(order?.dueOn ?? addDays(today, 7))
  const planned = preset?.appointment?.status == null || preset.appointment.status === 'SCHEDULED' || preset.appointment.status === 'REQUESTED'
  const futureVisit = preset?.appointment && planned && preset.appointment.startAt > new Date().toISOString() ? preset.appointment.id : undefined
  const [fitting, setFitting] = useState<number | ''>(order?.fittingAppointmentId ?? futureVisit ?? '')
  const [price, setPrice] = useState(order?.priceSom != null ? String(order.priceSom) : '')
  const [note, setNote] = useState(order?.note ?? '')
  const [shade, setShade] = useState(order?.shade ?? '')
  // Для лаборатории (V338): комментарий, пол/возраст (только если впишут сами) и телефон врача для связи
  const [labNote, setLabNote] = useState(order?.labNote ?? '')
  const [patientHint, setPatientHint] = useState(order?.patientHint ?? '')
  const [contactPhone, setContactPhone] = useState(order?.contactPhone ? `+${order.contactPhone}` : '')
  const [recording, setRecording] = useState(false)
  const [linking, setLinking] = useState(false)
  // Новый заказ сохранён — тем же окном «Отправить технику в WhatsApp» (2026-12-03): заказ-наряд набран сам
  const [created, setCreated] = useState<LabOrder | null>(null)
  const visits = useVisits(patient?.id)
  const card = usePatientCard(doctorPicked ? undefined : patient?.id)
  const suggested = card.data && (activeUpcoming(card.data)[0]?.doctorId ?? treatingDoctorId(card.data) ?? card.data.past?.[0]?.doctorId)
  const doctorId = !doctorPicked && suggested != null && doctors.some((d) => d.id === suggested) ? suggested : ownDoctorId
  const save = useSaveOrder()
  // Новая лаборатория, набранная в форме, но ещё не добавленная: «Создать заказ» сохранит её сам
  const saveLab = useSaveLab()
  const [addingLab, setAddingLab] = useState(false)
  const [labDraft, setLabDraft] = useState<DirectoryEntryBody | null>(null)
  const onLabDraft = useCallback((d: DirectoryEntryBody | null) => setLabDraft(d), [])
  const err = (k: string) => save.error?.fieldErrors[k]
  const money = order ? order.canMoney : seesLabMoney(me)
  const fixedPatient = Boolean(order || preset?.patient)
  // Лаборатория одна — сразу она
  const active = (labs.data ?? []).filter((l) => !l.archived || l.id === order?.labId)
  const chosenLab = labId === '' && active.length === 1 ? active[0]!.id : labId

  const send = (lab: number | '') => {
    if (!patient) return
    save.mutate({
      id: order?.id,
      body: {
        patientId: patient.id, doctorId: doctorId === '' ? undefined : doctorId, labId: lab === '' ? 0 : lab, kind,
        kindNote: kindNote.trim() || undefined, teeth: teeth.trim() || undefined, sentOn, dueOn,
        fittingAppointmentId: fitting === '' ? undefined : fitting,
        priceSom: money && price.trim() ? Number(price) : undefined, note: note.trim() || undefined, shade: shade.trim() || undefined,
        labNote: labNote.trim() || undefined, patientHint: patientHint.trim() || undefined, contactPhone: contactPhone.trim() || undefined,
      },
    }, {
      onSuccess: (o) => {
        onSaved?.(o)
        if (order) onClose()
        else setCreated(o)
      },
    })
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!patient || saveLab.isPending) return
    if (chosenLab === '' && labDraft) {
      // Сначала лаборатория (ошибки — под её полями), потом сам заказ
      saveLab.mutate({ body: labDraft }, {
        onSuccess: (l) => {
          setLabId(l.id)
          setAddingLab(false)
          send(l.id)
        },
      })
      return
    }
    send(chosenLab)
  }
  const noLab = chosenLab === '' && !labDraft

  if (created) {
    return (
      <Sheet title="Заказ создан" onClose={onClose} onSubmit={(e) => { e.preventDefault(); onClose() }} className="lab-created">
        <p className="tone-ok" role="status">«{created.work}» — наряд № {created.number} в списке «Ждём». Отправьте его технику:</p>
        <SendToTechnician order={created} me={me} url={created.linkUrl} />
        <div className="confirm-actions">
          <button type="submit" className="btn">Готово</button>
        </div>
      </Sheet>
    )
  }

  return (
    <>
    <Sheet title={order ? `Заказ: ${order.work}` : 'Заказ в лабораторию'} onClose={onClose} onSubmit={submit} className="lab-dialog">
      {fixedPatient && patient ? <p className="lab-patient">Пациент: <strong>{patient.fullName}</strong></p> : (
        <PatientField patient={patient} onChange={(p) => { setPatient(p); setFitting('') }} label="Найти пациента для заказа" optional={false} />
      )}
      {err('patientId') && <p className="error">{err('patientId')}</p>}
      {order && <LabMarks order={order} onRecord={() => setRecording(true)} onLink={() => setLinking(true)} />}

      {doctors.length > 1 || (doctors.length === 1 && doctorId !== doctors[0]!.id) ? (
        <label className="field"><span>Врач</span>
          <Select value={doctorId} onChange={(e) => { setDoctorPicked(true); setDoctorId(Number(e.target.value)) }}>
            {doctorId === '' && <option value="">Выберите врача</option>}
            {doctors.map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
          </Select></label>
      ) : null}
      {err('doctorId') && <p className="error">{err('doctorId')}</p>}

      <div className="field">
        <span id="lab-kind-label">Работа</span>
        <div className="chips-pick" role="group" aria-labelledby="lab-kind-label">
          {KINDS.map(([k, label]) => (
            <button key={k} type="button" className="chip" aria-pressed={kind === k} onClick={() => setKind(k)}>{label}</button>
          ))}
        </div>
        <div className="row lab-work-row">
          <input aria-label="Зубы" placeholder="Зубы: 36 или 34, 35" value={teeth} inputMode="numeric" autoComplete="off"
            onChange={(e) => setTeeth(e.target.value)} />
          <input aria-label={kind === 'OTHER' ? 'Какая работа' : 'Уточнение'} placeholder={kind === 'OTHER' ? 'Какая работа' : 'Цирконий и т. п.'}
            value={kindNote} maxLength={80} required={kind === 'OTHER'} onChange={(e) => setKindNote(e.target.value)} />
        </div>
      </div>
      {(err('teeth') ?? err('kindNote') ?? err('kind')) && <p className="error">{err('teeth') ?? err('kindNote') ?? err('kind')}</p>}

      {/* Цвет по шкале VITA (2026-12-03) — уходит технику в заказ-наряде; своё значение («A2/A3», 3D-Master) — полем */}
      <div className="field lab-shade">
        <span id="lab-shade-label">Цвет (шкала VITA) <span className="hint">— необязательно</span></span>
        <div className="chips-pick" role="group" aria-labelledby="lab-shade-label">
          {VITA_SHADES.map((s) => (
            <button key={s} type="button" className="chip" aria-pressed={shade === s} onClick={() => setShade(shade === s ? '' : s)}>{s}</button>
          ))}
        </div>
        <input aria-label="Цвет (шкала VITA)" placeholder="Или своё: A2/A3, 2M2" value={shade} maxLength={20} autoComplete="off"
          onChange={(e) => setShade(e.target.value)} />
      </div>
      {err('shade') && <p className="error">{err('shade')}</p>}

      <LabPicker labs={active} value={chosenLab} onChange={setLabId} loading={labs.isPending} adding={addingLab} setAdding={setAddingLab}
        save={saveLab} onDraft={onLabDraft} />
      {err('labId') && <p className="error">{err('labId')}</p>}

      <div className="row lab-dates">
        <label className="field"><span>Отправили</span>
          <DateInput aria-label="Дата отправки" value={sentOn} max={today} onChange={(e) => setSentOn(e.target.value)} /></label>
        <label className="field"><span>Срок готовности</span>
          <DateInput aria-label="Срок готовности" value={dueOn} min={sentOn} onChange={(e) => setDueOn(e.target.value)} /></label>
      </div>
      <div className="chips-pick lab-quick" role="group" aria-label="Срок за">
        {[5, 7, 10, 14].map((d) => (
          <button key={d} type="button" className="chip" aria-pressed={dueOn === addDays(sentOn, d)} onClick={() => setDueOn(addDays(sentOn, d))}>
            {d === 7 ? 'неделя' : d === 14 ? '2 недели' : `${d} дней`}
          </button>
        ))}
      </div>
      {(err('sentOn') ?? err('dueOn')) && <p className="error">{err('sentOn') ?? err('dueOn')}</p>}

      {/* Примерка — будущий приём пациента: его время уходит технику в заказ-наряд. Будущих записей нет — не список
          из одного «Ещё не записан» (владелец: «это что такое?»), а подсказка */}
      {patient && !visits.isPending && !order?.fittingAppointmentId && (visits.data ?? []).length === 0 && (
        <div className="field"><span>Примерка</span>
          <p className="hint">У пациента нет будущих записей. Запишите его на примерку — потом откройте заказ и выберите приём здесь: время попадёт в сообщение технику.</p></div>
      )}
      {patient && (visits.isPending || Boolean(order?.fittingAppointmentId) || (visits.data ?? []).length > 0) && (
        <label className="field"><span>Примерка <span className="hint">— приём, на котором примерим работу</span></span>
          <Select value={fitting} onChange={(e) => setFitting(e.target.value === '' ? '' : Number(e.target.value))}>
            <option value="">Пока не выбрана</option>
            {order?.fittingAppointmentId && order.fittingAt && !(visits.data ?? []).some((v) => v.appointmentId === order.fittingAppointmentId) && (
              <option value={order.fittingAppointmentId}>{fittingText(order.fittingAt)}</option>
            )}
            {(visits.data ?? []).map((v) => (
              <option key={v.appointmentId} value={v.appointmentId}>{fittingText(v.startAt)} — {v.doctorName}</option>
            ))}
          </Select></label>
      )}
      {err('fittingAppointmentId') && <p className="error">{err('fittingAppointmentId')}</p>}

      {money && (
        <label className="field"><span>Цена технику, сом <span className="hint">— необязательно</span></span>
          <input inputMode="numeric" value={price} disabled={Boolean(order?.paid)} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ''))}
            title={order?.paid ? 'Уже оплачено — сначала отмените оплату' : undefined} /></label>
      )}
      {err('priceSom') && <p className="error">{err('priceSom')}</p>}

      <label className="field"><span>Заметка к заказу <span className="hint">— для клиники, технику не уходит</span></span>
        <textarea value={note} rows={2} maxLength={1000} placeholder="Оплата при сдаче, пациент просил позвонить" onChange={(e) => setNote(e.target.value)} /></label>

      {/* Для лаборатории (V338): видно по ссылке наряда и в сообщении технику. Пациента лаборатория не видит — только код
          наряда «П-0012»; пол и возраст — если впишете сами */}
      <fieldset className="lab-for-lab">
        <legend>Для лаборатории <span className="hint">— видно по ссылке наряда</span></legend>
        <label className="field"><span>Комментарий для лаборатории</span>
          <textarea value={labNote} rows={2} maxLength={500} placeholder="Слепок верх, прикус в воске" onChange={(e) => setLabNote(e.target.value)} /></label>
        {err('labNote') && <p className="error">{err('labNote')}</p>}
        <div className="row lab-for-lab-row">
          <label className="field"><span>Пол, возраст <span className="hint">— необязательно</span></span>
            <input value={patientHint} maxLength={20} placeholder="Ж, 40–50" autoComplete="off" onChange={(e) => setPatientHint(e.target.value)} /></label>
          <label className="field"><span>Телефон врача для связи <span className="hint">— необязательно</span></span>
            <input value={contactPhone} inputMode="tel" placeholder="0555 123 456" autoComplete="off" onChange={(e) => setContactPhone(e.target.value)} /></label>
        </div>
        {(err('patientHint') ?? err('contactPhone')) && <p className="error">{err('patientHint') ?? err('contactPhone')}</p>}
        <p className="hint small">Имя, телефон и карту пациента лаборатория не видит — только код наряда.</p>
      </fieldset>

      {save.error && !Object.keys(save.error.fieldErrors).length && <p className="error" role="alert">{save.error.message}</p>}
      {/* Почему «Создать заказ» недоступна — сказать, а не оставлять серую кнопку без объяснения */}
      {!patient ? <p className="hint small">Выберите пациента</p>
        : noLab && !labs.isPending ? <p className="hint small">Выберите лабораторию или впишите название новой</p>
          : kind === 'OTHER' && !kindNote.trim() ? <p className="hint small">Напишите, какая работа</p> : null}
      <div className="confirm-actions">
        <button type="button" className="btn" onClick={onClose}>Отмена</button>
        <button type="submit" className="btn primary" disabled={save.isPending || saveLab.isPending || !patient || noLab || (kind === 'OTHER' && !kindNote.trim())}>
          {order ? 'Сохранить' : 'Создать заказ'}
        </button>
      </div>
    </Sheet>
    {/* Окна поверх — соседями, не внутри формы: их «Записать» не должен всплыть в onSubmit заказа */}
    {recording && order && <PayDialog order={order} fromLab onClose={() => setRecording(false)} />}
    {linking && order && <SendDialog order={order} me={me} onClose={() => setLinking(false)} />}
    </>
  )
}

/**
 * «От лаборатории» в карточке наряда: что отметила лаборатория по ссылке — статус, срок, сумма, комментарий и когда. Сумма
 * есть, работа не оплачена — «Записать расход» (сумма подставлена, сотрудник подтверждает). «Новая ссылка» — прежняя
 * перестаёт открываться.
 */
function LabMarks({ order: o, onRecord, onLink }: { order: LabOrder; onRecord: () => void; onLink: () => void }) {
  const marked = Boolean(o.labStatus || o.labAt)
  return (
    <section className="lab-marks" aria-label="От лаборатории">
      <p className="lab-marks-head">
        <span>Наряд № {o.number} · {o.patientCode}</span>
        {o.status !== 'FITTED' && <button type="button" className="link" onClick={onLink}>Новая ссылка для лаборатории</button>}
      </p>
      {marked ? (
        <>
          <p>
            <span className="hint">Лаборатория: </span>
            {o.labStatus ? <strong className="lab-mark">{LAB_MARK[o.labStatus] ?? o.labStatus}</strong> : 'отметила'}
            {o.labDueOn && <> · готово к {dayText(o.labDueOn)}</>}
            {o.labPriceSom != null && <> · <span className="num">{somText(o.labPriceSom)}</span></>}
            {o.labAt && <span className="hint"> · {dayText(dateOf(o.labAt))}, {timeOf(o.labAt)}</span>}
          </p>
          {o.labComment && <p className="lab-marks-comment">«{o.labComment}»</p>}
          {o.canMoney && o.labPriceSom != null && !o.paid && (
            <button type="button" className="btn small primary" onClick={onRecord}>Записать расход · {somText(o.labPriceSom)}</button>
          )}
          {o.canMoney && o.paid && o.labPriceSom != null && <p className="hint small">Расход записан — оплачено технику.</p>}
        </>
      ) : (
        <p className="hint small">{o.linkExpiresAt ? 'Лаборатория ещё ничего не отметила по ссылке.' : 'Ссылки у наряда нет — «Новая ссылка для лаборатории».'}</p>
      )}
      {o.contactPhone && <p className="hint small">Телефон для связи у лаборатории: {formatPhone(o.contactPhone)}</p>}
    </section>
  )
}

/**
 * Лаборатория: список клиники и «＋ Новая» — название и телефон техника прямо здесь. Набранную новую
 * «Создать заказ» сохраняет сам (onDraft); «Добавить лабораторию» — сохранить её отдельно, не создавая заказ.
 */
function LabPicker({ labs, value, onChange, loading, adding, setAdding, save, onDraft }: {
  labs: Schemas['LabView'][]
  value: number | ''
  onChange: (id: number) => void
  loading: boolean
  adding: boolean
  setAdding: (adding: boolean) => void
  save: ReturnType<typeof useSaveLab>
  onDraft: (draft: DirectoryEntryBody | null) => void
}) {
  const showForm = adding || (!loading && labs.length === 0)
  return (
    <div className="field">
      <span>Лаборатория</span>
      {!showForm ? (
        <div className="row lab-picker">
          <Select aria-label="Лаборатория" value={value} onChange={(e) => onChange(Number(e.target.value))}>
            {value === '' && <option value="">Выберите</option>}
            {labs.map((l) => <option key={l.id} value={l.id}>{l.name}{l.archived ? ' (убрана)' : ''}</option>)}
          </Select>
          <button type="button" className="btn small" onClick={() => setAdding(true)}>＋ Новая</button>
        </div>
      ) : (
        <LabForm primary={false} save={save} onDraft={onDraft} onSaved={(l) => { onChange(l.id); setAdding(false) }}
          onCancel={labs.length ? () => setAdding(false) : undefined} />
      )}
    </div>
  )
}

const LAB_WORDS: DirectoryWords = {
  one: 'Лаборатория', newOne: 'Новая лаборатория', add: 'Добавить лабораторию',
  namePlaceholder: 'Например: Дент-Лаб', notePlaceholder: 'Техник Азамат, слепки забирают сами',
  noteLabel: 'Заметка о лаборатории',
}

/**
 * Новая лаборатория (или правка) — та же форма, что у поставщика (DirectoryEntryForm): название, «Телефон / WhatsApp»,
 * WhatsApp на другом номере по ссылке, заметка.
 * @param primary «Добавить лабораторию» залитой: в справочнике да, внутри «Заказа в лабораторию» — нет
 */
export function LabForm({ lab, onSaved, onCancel, primary = true, save: shared, onDraft }: {
  lab?: Schemas['LabView']
  onSaved: (l: Schemas['LabView']) => void
  onCancel?: () => void
  primary?: boolean
  /** Мутация внешней формы — чтобы ошибки авто-сохранения из «Создать заказ» были под полями лаборатории */
  save?: ReturnType<typeof useSaveLab>
  onDraft?: (draft: DirectoryEntryBody | null) => void
}) {
  const own = useSaveLab()
  return <DirectoryEntryForm entry={lab} words={LAB_WORDS} save={shared ?? own} onSaved={onSaved} onCancel={onCancel} primary={primary}
    onDraft={onDraft} />
}

/** Окно по центру (компьютер) или лист снизу (телефон), как «Новая задача». */
export function Sheet({ title, onClose, onSubmit, className, children }: {
  title: string
  onClose: () => void
  onSubmit: (e: FormEvent) => void
  className?: string
  children: ReactNode
}) {
  useBack(onClose)
  const box = useRef<HTMLFormElement>(null)
  const phone = typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 640px)').matches
  useSwipeDown(box, phone ? onClose : null)
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null
    return () => back?.focus?.()
  }, [])
  const id = `sheet-${className ?? 'x'}`
  return createPortal(
    <div className="ui-select-backdrop confirm-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form ref={box} role="dialog" aria-modal="true" aria-labelledby={id} className={['confirm', 'lab-sheet', className, phone && 'sheet'].filter(Boolean).join(' ')}
        onSubmit={onSubmit} onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            onClose()
          }
        }}>
        <SheetHead id={id} title={title} onClose={onClose} />
        {children}
      </form>
    </div>,
    document.body,
  )
}
