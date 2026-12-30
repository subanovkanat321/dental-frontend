import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useQueryClient } from '@tanstack/react-query'

import type { Schemas } from '../api/client'
import { LabTalk, TalkBadge } from '../labtalk/LabTalk'
import { talkText } from '../labtalk/labTalkTexts'
import { useBack } from '../lib/back'
import { canEditDoctor } from '../lib/roles'
import { addDays, dateOf, formatPhone, somText, timeOf, todayIn } from '../lib/time'
import { DirectoryEntryForm, type DirectoryEntryBody, type DirectoryWords } from '../clinic/DirectoryEntryForm'
import { phoneFromInput, phoneToInput } from '../clinic/phone'
import { PhoneInput } from '../clinic/PhoneInput'
import { DateInput } from '../layout/DateInput'
import { Select } from '../layout/Select'
import { TimeInput } from '../layout/TimeInput'
import { SheetHead } from '../layout/SheetHead'
import { useSwipeDown } from '../layout/useSwipeDown'
import { PatientField, type TaskPatient } from '../tasks/TaskDialog'
import { activeUpcoming, treatingDoctorId, usePatientCard } from '../schedule/patientCard'
import { inTelegram, openLink } from '../lib/telegram'
import { whatsappUrl } from '../lib/texts'
import { labPath, labUrl } from '../lib/labSite'
import { daysOf, totalOf, withPrices } from './labPriceList'
import { LAB, useLabOrders, useLabs, useLabSite, usePay, useRecentLab, useSaveLab, useSaveOrder, useVisits, type Expense, type Lab, type LabKind, type LabOrder, type LabStatus } from './api'
import { orderTalk } from './crmTalk'
import { matchOf, type ReadWork } from './fromExpense'
import { orthoName } from './ortho'
import { LAB_MARK, clinicName, dayText, fittingText, named, orderText, seesLabMoney, technicianPhone, tishInvite, worksOf } from './text'
import { WorkEditor } from './LabWorks'
import { FromExpense, WherePick } from './ShortOrder'
import { usePatientImplants } from '../implants/api'
import { implantLines, withImplants } from './implantNote'
import { newWork, quantityOf, type WorkDraft } from './workDraft'
import { SendDialog, SendToTechnician } from './LabSend'
import { PayDialog } from './LabDialogs'
import { TishLabPicks } from './TishLabPicks'
import './lab.css'
import { useAskLeave, useChanged } from '../lib/unsaved'

type Me = Schemas['BookingViewsMe']

/** Работ в одном наряде — не больше (сервер — LabOrders.MAX_WORKS). */
const MAX_WORKS = 10
/** К какому часу ждут работу — рабочий день; другой час — «Другие часы». */
const HOURS = { from: 8, to: 20 }

/** Что подставить в новый заказ: из карточки приёма, пациента или этапа плана лечения. */
export type OrderPreset = {
  patient?: TaskPatient
  doctorId?: number
  /**
   * Приём, из которого открыли: если он не сегодня, а впереди, и не закрыт — это и есть примерка (сегодня работу
   * только отдают, готовой она к этому приёму не будет). Без статуса сервер
   * отвечал 422 «Примерка — только на запланированный приём», если приём уже отметили состоявшимся (или
   * отменили) до его времени, а в поле «Примерка» стоял прочерк — непонятно, что исправлять.
   */
  appointment?: { id: number; startAt: string; status?: string }
  kind?: LabKind
  teeth?: string
  /** Несколько работ сразу (из приёма — {@link visitWorks}, из расхода — {@link worksIn}); есть — kind и teeth не читаем */
  works?: ReadWork[]
  /** Только главное: лаборатория, работа, зубы, срок, цена; остальное — «Ещё» */
  short?: boolean
  /** Расход на техника, который уже записан: работу заводят из него */
  expense?: Expense
}

/**
 * «＋ Заказ в лабораторию» и правка наряда. Сверху общее (2026-12-07, владелец: «быстро, без выбрал — закрылось —
 * открывай заново»): пациент, врач, лаборатория (по умолчанию — последняя этого врача), отправлено и срок, примерка,
 * свёрнутый «Комментарий для лаборатории»; дальше работы блоками — у каждой вид, зубы (полем или на мини-формуле),
 * количество, материал, цвет; «＋ Ещё работа» добавляет блок, не закрывая форму. Все работы — один наряд (V339): одна
 * ссылка лаборатории, один статус, одна сумма. Внизу закреплены «Сохранить» и «Сохранить и отправить» (сразу WhatsApp
 * техника с готовым текстом). Компьютер — окно по центру, телефон — лист на весь экран.
 *
 * Короткий вид ({@link OrderPreset.short}, 2026-12-28, владелец: «сразу заказ в лабораторию, с выбором лаба, и цену сразу в расходы в
 * кассе») — то же окно, из которого убрано всё, кроме главного: «Ещё» открывает остальное, введённое остаётся. Цена — и есть расход:
 * одно сохранение, один запрос; «Заплатим позже» — расхода нет, сумма в «Должны лабораториям». Лабораторию можно не указывать: заказ всё
 * равно в списке, отправить его — когда выберут.
 */
export function LabOrderDialog({ me, order, preset, onClose, onSaved }: {
  me: Me
  order?: LabOrder
  preset?: OrderPreset
  onClose: () => void
  onSaved?: (o: LabOrder) => void
}) {
  const today = todayIn()
  const source = preset?.expense
  const spentOn = source?.spentOn ?? today
  const longAgo = spentOn < addDays(today, -7)
  const [short, setShort] = useState(Boolean(preset?.short))
  const doctors = (me.doctors ?? []).filter((d) => d.active !== false && canEditDoctor(me, d.id))
  const [patient, setPatient] = useState<TaskPatient | null>(order ? { id: order.patientId, fullName: order.patientName } : preset?.patient ?? null)
  const [ownDoctorId, setDoctorId] = useState<number | ''>(order?.doctorId ?? preset?.doctorId
    ?? (me.doctorId != null && doctors.some((d) => d.id === me.doctorId) ? me.doctorId : doctors.length === 1 ? doctors[0]!.id : ''))
  // Врач сам: ближайший приём пациента, иначе последний — пока врача не выбрали руками (и не задан заказом / пресетом)
  const [doctorPicked, setDoctorPicked] = useState(Boolean(order || preset?.doctorId != null))
  const [ownWorks, setWorks] = useState<WorkDraft[]>(() => order
    ? worksOf(order).map((w) => newWork({ kind: w.kind, kindNote: w.kindNote ?? '', teeth: w.teeth ?? '', shade: w.shade ?? '', qty: w.quantity ?? null }))
    : preset?.works?.length ? preset.works.map((w) => newWork({ ...w, kind: w.kind ?? null }))
      : [newWork({ kind: preset?.kind ?? 'CROWN', teeth: preset?.teeth ?? '' })])
  // 0 — лаборатория не указана; '' — не трогали: подставим последнюю этого врача
  const [labId, setLabId] = useState<number | ''>(order ? order.labId ?? 0 : '')
  // Старый расход — о работе, которая давно стоит; свежий — о той, что сейчас делают
  const [where, setWhere] = useState<LabStatus>(longAgo ? 'FITTED' : 'SENT')
  const atLab = order != null || where === 'SENT'
  const [sentOn, setSentOn] = useState(order?.sentOn ?? (longAgo ? today : spentOn))
  const [ownDue, setDueOn] = useState<string | null>(order?.dueOn ?? null)
  const [dueAt, setDueAt] = useState(order?.dueAt?.slice(0, 5) ?? '')
  const planned = preset?.appointment?.status == null || preset.appointment.status === 'SCHEDULED' || preset.appointment.status === 'REQUESTED'
  const futureVisit = preset?.appointment && planned && dateOf(preset.appointment.startAt) > today ? preset.appointment.id : undefined
  const [fitting, setFitting] = useState<number | ''>(order?.fittingAppointmentId ?? futureVisit ?? '')
  const [ownPrice, setPrice] = useState<string | null>(order ? String(order.priceSom ?? '') : source ? String(source.amountSom) : null)
  const [payLater, setPayLater] = useState(false)
  const [note, setNote] = useState(order?.note ?? source?.comment ?? '')
  // Для лаборатории (V338): комментарий, пол/возраст (только если впишут сами) и телефон врача для связи
  const [labNote, setLabNote] = useState(order?.labNote ?? '')
  const [patientHint, setPatientHint] = useState(order?.patientHint ?? '')
  const [contactPhone, setContactPhone] = useState(phoneToInput(order?.contactPhone))
  const [forLab, setForLab] = useState(Boolean(order?.labNote || order?.patientHint || order?.contactPhone))
  const [recording, setRecording] = useState(false)
  const [linking, setLinking] = useState(false)
  // «Сохранить и отправить»: наряд сохранён, WhatsApp открыт — здесь тот же текст и кнопка (если WhatsApp не открылся)
  const [created, setCreated] = useState<LabOrder | null>(null)
  const visits = useVisits(short ? undefined : patient?.id)
  const card = usePatientCard(doctorPicked ? undefined : patient?.id)
  const suggested = card.data && (activeUpcoming(card.data)[0]?.doctorId ?? treatingDoctorId(card.data) ?? card.data.past?.[0]?.doctorId)
  const doctorId = !doctorPicked && suggested != null && doctors.some((d) => d.id === suggested) ? suggested : ownDoctorId
  const money = order ? order.canMoney : seesLabMoney(me)
  // Последняя, с которой работал этот врач. В полной форме, если он ещё никому не отдавал, — единственная или последняя клиники;
  // в короткой такую не подставляем: наряд ушёл бы лаборатории, которой врач его не давал
  const labs = useLabs(Boolean(order))
  const active = (labs.data ?? []).filter((l) => !l.archived || l.id === order?.labId)
  const recent = useRecentLab(doctorId === '' ? undefined : doctorId, !order)
  const usual = [recent.data?.labIds[0], ...(preset?.short ? [] : [active.length === 1 ? active[0]!.id : undefined, recent.data?.labId])]
    .find((id) => active.some((l) => l.id === id)) ?? 0
  const chosenLab = labId === '' ? usual : labId
  const lab = active.find((l) => l.id === chosenLab)
  const labCode = lab?.page
  const site = useLabSite(labCode)
  // Кто не видит денег, выбирает из прайса материал — без цен
  const prices = source ? undefined : money ? site.data?.prices : site.data?.prices?.map((p) => ({ ...p, priceSom: undefined }))
  // По прайсу лаборатории (выбрали работу кнопкой или она там одна такая) — сумма наряда и срок сами; вписали своё — не трогаем
  const works = order || !prices ? ownWorks : withPrices(ownWorks, prices)
  const priced = totalOf(works)
  const price = ownPrice ?? String(priced ?? order?.priceSom ?? '')
  const pricedDays = daysOf(works)
  const promised = pricedDays == null ? addDays(today, 7) : addDays(sentOn, pricedDays)
  const dueOn = ownDue ?? (promised < today ? today : promised)
  // Коронка на имплант: систему и размер техник видит сразу, врач их не переписывает. В старом заказе они уже в комментарии
  const [tellImplant, setTellImplant] = useState(true)
  const known = usePatientImplants(patient?.id ?? 0, Boolean(me.implants && !order && patient && atLab))
  const implants = implantLines(works, known.data?.implants ?? [])
  const dirty = useChanged([patient?.id, ownWorks, sentOn, ownDue, dueAt, ownPrice, note, labNote, patientHint, contactPhone])
  const save = useSaveOrder()
  // Новая лаборатория, набранная в форме, но ещё не добавленная: «Сохранить» сохранит её сам
  const saveLab = useSaveLab()
  const [addingLab, setAddingLab] = useState(false)
  const [labDraft, setLabDraft] = useState<DirectoryEntryBody | null>(null)
  const onLabDraft = useCallback((d: DirectoryEntryBody | null) => setLabDraft(d), [])
  const err = (k: string) => save.error?.fieldErrors[k]
  // Ошибка по полю работы: у первой — поля наряда («teeth»), у остальных — «more[0].teeth»
  const workErr = (i: number) => (field: string) => err(i === 0 ? field : `more[${i - 1}].${field}`)
  const fixedPatient = Boolean(order || preset?.patient)
  // Работу из расхода могли уже завести — тогда вторая не нужна, расход связываем с той
  const own = useLabOrders({ patientId: patient?.id }, source != null && patient != null)
  const match = source && own.data ? matchOf(source, own.data) : undefined
  const link = usePay()
  const pickLab = (id: number) => {
    setLabId(id)
    // Работы и цены были из прайса прежней лаборатории
    if (id !== chosenLab) setWorks((all) => all.map((w) => ({ ...w, priced: undefined })))
  }

  const send = (labTo: number, then: 'save' | 'send', saved?: Lab) => {
    if (!patient) return
    const [first, ...rest] = works
    save.mutate({
      id: order?.id,
      body: {
        patientId: patient.id, doctorId: doctorId === '' ? undefined : doctorId, labId: labTo || undefined, kind: first!.kind!,
        kindNote: first!.kindNote.trim() || undefined, teeth: first!.teeth.trim() || undefined, shade: first!.shade.trim() || undefined,
        quantity: quantityOf(first!), ...(atLab ? { sentOn, dueOn, dueAt: dueAt || undefined } : {}),
        fittingAppointmentId: fitting === '' || (!order && where === 'FITTED') ? undefined : fitting,
        ...(order ? {} : { status: where, paid: asksPaid ? !payLater : undefined, expenseId: source?.id, appointmentId: preset?.appointment?.id }),
        priceSom: money && !source && price.trim() ? Number(price) : undefined, note: note.trim() || undefined,
        labNote: (tellImplant ? withImplants(labNote, implants) : labNote.trim()) || undefined, patientHint: patientHint.trim() || undefined, contactPhone: phoneFromInput(contactPhone) || undefined,
        more: rest.map((w) => ({ kind: w.kind!, kindNote: w.kindNote.trim() || undefined, teeth: w.teeth.trim() || undefined,
          shade: w.shade.trim() || undefined, quantity: quantityOf(w) })),
      },
    }, {
      onSuccess: (o) => {
        onSaved?.(o)
        // Лабораторию указали у работы, которая её ждала: ссылка для неё — в этом ответе, отправить можно сразу
        if (then === 'save' && !(order && o.linkUrl)) {
          onClose()
          return
        }
        if (then === 'save') {
          setCreated(o)
          return
        }
        // Сразу WhatsApp техника с готовым текстом и ссылкой; окно «Заказ создан» — на случай, если WhatsApp не открылся
        const phone = technicianPhone(o)
        if (phone) openLink(whatsappUrl(phone, orderText(o, clinicName(me), new Date(), o.linkUrl, tishInvite(saved ?? active.find((l) => l.id === o.labId)))))
        setCreated(o)
      },
    })
  }
  const submit = (then: 'save' | 'send') => {
    if (blocked || !patient) return
    if (labDraft) {
      // Сначала лаборатория (ошибки — под её полями), потом сам заказ
      saveLab.mutate({ body: labDraft }, {
        onSuccess: (l) => {
          pickLab(l.id)
          setAddingLab(false)
          send(l.id, then, l)
        },
      })
      return
    }
    send(chosenLab, then)
  }
  const withLab = chosenLab !== 0 || labDraft != null
  const canSend = !order && where === 'SENT' && withLab
  const unnamed = works.find((w) => w.kind && named(w.kind) && !(w.kind === 'ORTHO' ? orthoName(w.kindNote) : w.kindNote.trim()))
  // Цена нового заказа — сразу расход в кассе, если не «Заплатим позже»; без цены записывать нечего
  const asksPaid = !order && !source && money && Number(price) > 0
  // Почему сохранить нельзя — словами над кнопками, а не серой кнопкой без объяснения
  const missing = !patient ? 'Выберите пациента'
    : works.some((w) => !w.kind) ? 'Выберите, что делает техник'
      : unnamed ? (unnamed.kind === 'ORTHO' ? 'Выберите аппарат или впишите свой' : 'Напишите, какая работа') : null
  const blocked = save.isPending || saveLab.isPending || missing != null
  const setWork = (i: number) => (w: WorkDraft) => {
    const next = works.map((x, j) => (j === i ? w : x))
    // Выбрали строку прайса — сумма и срок снова по прайсу, даже если раньше вписали своё. У прежнего наряда срок не двигаем:
    // о нём уже договорились
    if (w.priced && w.priced !== works[i]?.priced) {
      if (!order?.paid && totalOf(next) != null) setPrice(null)
      if (!order && w.priced.days) setDueOn(null)
    }
    setWorks(next)
  }
  const addWork = () => {
    setWorks((all) => [...all, newWork({ kind: all[all.length - 1]?.kind ?? 'CROWN' })])
    // Новый блок — в поле зрения, фокус на его «Зубы»: можно сразу печатать
    requestAnimationFrame(() => {
      const inputs = document.querySelectorAll<HTMLInputElement>('.lab-dialog .lab-work input[aria-label="Зубы"]')
      const last = inputs[inputs.length - 1]
      last?.scrollIntoView?.({ block: 'center' })
      last?.focus()
    })
  }

  if (created) {
    return (
      <Sheet title={order ? 'Лаборатория указана' : 'Заказ создан'} onClose={onClose} onSubmit={(e) => { e.preventDefault(); onClose() }} className="lab-created">
        <p className="tone-ok" role="status">Наряд № {created.number} в списке «Ждём»{!order && technicianPhone(created) ? ' — WhatsApp техника открыт. Не открылся — кнопка ниже:' : '. Отправьте его технику:'}</p>
        {labs.data?.some((l) => l.id === created.labId && l.notified) && (
          <p className="hint small">Технику уже написал бот Tish в Telegram — WhatsApp можно не отправлять.</p>
        )}
        <SendToTechnician order={created} me={me} url={created.linkUrl} />
        <div className="confirm-actions">
          <button type="submit" className="btn">Готово</button>
        </div>
      </Sheet>
    )
  }

  const footer = (
    <>
      {missing ? <p className="hint small">{missing}</p>
        : !order && !short && atLab && !withLab && !labs.isPending ? <p className="hint small">Лаборатория не указана — отправить наряд можно будет, когда её выберете</p> : null}
      <div className="lab-bar-actions">
        {canSend ? (
          <>
            <button type="submit" className="btn" disabled={blocked}>Сохранить</button>
            <button type="button" className="btn primary" data-tone="wa" disabled={blocked} onClick={() => submit('send')}>Сохранить и отправить</button>
          </>
        ) : (
          <>
            <button type="button" className="btn" onClick={onClose}>Отмена</button>
            <button type="submit" className="btn primary" disabled={blocked}>Сохранить</button>
          </>
        )}
      </div>
    </>
  )

  const patientField = fixedPatient && patient ? <p className="lab-patient">Пациент: <strong>{patient.fullName}</strong></p> : (
    <PatientField patient={patient} onChange={(p) => { setPatient(p); setFitting('') }} label="Найти пациента для заказа" optional={false} />
  )
  // Врач приёма или расхода уже известен — в короткой форме о нём не спрашиваем
  const doctorField = !(short && preset?.doctorId != null) && (doctors.length > 1 || (doctors.length === 1 && doctorId !== doctors[0]!.id)) && (
    <label className="field"><span>Врач</span>
      <Select value={doctorId} onChange={(e) => { setDoctorPicked(true); setDoctorId(Number(e.target.value)) }}>
        {doctorId === '' && <option value="">Выберите врача</option>}
        {doctors.map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
      </Select></label>
  )
  const labPicker = (
    <LabPicker labs={active} value={chosenLab} onChange={pickLab} loading={labs.isPending} adding={addingLab} setAdding={setAddingLab}
      save={saveLab} onDraft={onLabDraft} />
  )
  // Новый наряд лаборатории, которая уже в Tish, бот присылает ей сам, как только его сохранили
  const told = !order && where === 'SENT' && lab?.notified && <p className="hint small">Наряд сразу придёт лаборатории в Telegram.</p>
  const worksField = (
    <div className="lab-works">
      {works.map((w, i) => (
        <WorkEditor key={w.key} short={short} index={i} total={works.length} work={w} prices={prices} onChange={setWork(i)} error={workErr(i)}
          onRemove={() => setWorks((all) => all.filter((x) => x.key !== w.key))} />
      ))}
      {!short && works.length < MAX_WORKS && (
        <button type="button" className="btn lab-add-work" onClick={addWork}>＋ Ещё работа</button>
      )}
      {err('more') && <p className="error">{err('more')}</p>}
      {implants.length > 0 && (
        <label className="check lab-implant"><input type="checkbox" checked={tellImplant} onChange={(e) => setTellImplant(e.target.checked)} />
          <span>Написать технику об импланте{' '}{implants.map((line) => <span key={line} className="hint small">{line}</span>)}</span></label>
      )}
    </div>
  )
  // Оплаченный заказ: расход в кассе меняется вместе с ценой. Оплатили без расхода — цену сначала освобождает «Отменить оплату»
  const settled = Boolean(order?.paid && order.expenseId == null)
  const moneyField = money && !source && (
    <div className="lab-money">
      <label className="field"><span>Цена, сом <span className="hint">— необязательно</span></span>
        <input aria-label="Цена, сом" inputMode="numeric" value={price} disabled={settled} autoComplete="off" onChange={(e) => setPrice(e.target.value.replace(/\D/g, ''))} />
        {ownPrice == null && priced != null && <span className="hint small">По прайсу лаборатории</span>}
        {settled && <span className="hint small">Оплачено. Чтобы изменить цену, сначала отмените оплату.</span>}
        {order?.expenseId != null && <span className="hint small">{Number(price) > 0 ? 'Расход в кассе изменится вместе с ценой.' : 'Без цены расход в кассе удалится.'}</span>}</label>
      {asksPaid && (
        <>
          <label className="check"><input type="checkbox" checked={payLater} onChange={(e) => setPayLater(e.target.checked)} /><span>Заплатим позже</span></label>
          <p className="hint small">{payLater ? 'Расхода пока нет: сумма — в «Должны лабораториям», расход появится, когда оплатите.' : 'Расход сразу запишется в кассу, сегодняшним днём.'}</p>
        </>
      )}
    </div>
  )
  const quickDue = (
    <div className="chips-pick lab-quick" role="group" aria-label="Срок за">
      {[5, 7, 10, 14].map((d) => (
        <button key={d} type="button" className="chip" aria-pressed={dueOn === addDays(sentOn, d)} onClick={() => setDueOn(addDays(sentOn, d))}>
          {d === 7 ? 'неделя' : d === 14 ? '2 недели' : `${d} дней`}
        </button>
      ))}
    </div>
  )
  const dueField = (
    <label className="field"><span>Срок готовности</span>
      <DateInput aria-label="Срок готовности" value={dueOn} min={sentOn} onChange={(e) => setDueOn(e.target.value)} /></label>
  )
  const datesError = err('sentOn') ?? err('dueOn') ?? err('dueAt')
  const failed = save.error && !Object.keys(save.error.fieldErrors).length ? save.error.message
    : err('expenseId') ?? err('status') ?? err('appointmentId') ?? link.error?.fieldErrors.expenseId ?? link.error?.message

  return (
    <>
    <Sheet title={order ? `Заказ: ${order.work}` : 'Заказ в лабораторию'} onClose={onClose} dirty={dirty} full={!short} footer={footer}
      onSubmit={(e) => { e.preventDefault(); submit('save') }} className="lab-dialog">
      {patientField}
      {err('patientId') && <p className="error">{err('patientId')}</p>}
      {order && <LabMarks order={order} onRecord={() => setRecording(true)} onLink={() => setLinking(true)} />}
      {order?.labId != null && <OrderTalk order={order} />}
      {source && <FromExpense expense={source} match={match} busy={link.isPending}
        onLink={() => link.mutate({ id: match!.id, paid: true, expenseId: source.id }, { onSuccess: onClose })} />}
      {doctorField}
      {err('doctorId') && <p className="error">{err('doctorId')}</p>}

      {labPicker}
      {!short && labCode && <a className="link lab-site-link" href={labPath(labCode)} target="_blank" rel="noopener noreferrer" onClick={inTelegram(labUrl(labCode))}>Прайс и фото работ</a>}
      {err('labId') && <p className="error">{err('labId')}</p>}
      {!order && (!short || source) && <WherePick value={where} onChange={setWhere} />}
      {told}
      {short && worksField}

      {atLab && (short ? <>{dueField}{quickDue}</> : (
        <>
          <div className="row lab-dates">
            <label className="field"><span>Отправили</span>
              <DateInput aria-label="Дата отправки" value={sentOn} max={today} onChange={(e) => setSentOn(e.target.value)} /></label>
            {dueField}
          </div>
          <div className="row lab-when">
            {quickDue}
            <div className="field lab-hour"><span>Время</span>
              <TimeInput clearable hours={HOURS} aria-label="Время готовности" value={dueAt} onChange={setDueAt} /></div>
          </div>
        </>
      ))}
      {datesError && <p className="error">{datesError}</p>}
      {short && where !== 'FITTED' && futureVisit != null && fitting === futureVisit && (
        <p className="hint small">Примерка — на этом приёме, {fittingText(preset!.appointment!.startAt)}.</p>
      )}
      {short && moneyField}
      {short && err('priceSom') && <p className="error">{err('priceSom')}</p>}
      {short && <button type="button" className="link lab-details" onClick={() => setShort(false)}>Ещё: цвет, комментарий, примерка, несколько работ</button>}

      {!short && (
        <>
          {(order || where !== 'FITTED') && <FittingField patient={patient} order={order} visits={visits} value={fitting} onChange={setFitting} />}
          {err('fittingAppointmentId') && <p className="error">{err('fittingAppointmentId')}</p>}

          {/* Для лаборатории (V338): видно по ссылке наряда и в сообщении технику — свёрнуто, пока пусто. Пациента лаборатория не
              видит — только код наряда «П-0012»; пол и возраст — если впишете сами */}
          <div className="lab-for-lab">
            <button type="button" className="lab-fold-head" aria-expanded={forLab} onClick={() => setForLab(!forLab)}>
              <span>Комментарий для лаборатории</span>
              <span className="hint">{forLab ? '▾' : labNote.trim() ? `«${labNote.trim().slice(0, 18)}${labNote.trim().length > 18 ? '…' : ''}» ▸` : '▸'}</span>
            </button>
            {forLab && (
              <>
                <label className="field"><span className="sr-only">Комментарий для лаборатории</span>
                  <textarea aria-label="Комментарий для лаборатории" value={labNote} rows={2} maxLength={500} placeholder="Слепок верх, прикус в воске"
                    onChange={(e) => setLabNote(e.target.value)} /></label>
                <div className="row lab-for-lab-row">
                  <label className="field"><span>Пол, возраст <span className="hint">— необязательно</span></span>
                    <input value={patientHint} maxLength={20} placeholder="Ж, 40–50" autoComplete="off" onChange={(e) => setPatientHint(e.target.value)} /></label>
                  <div className="field"><span>Телефон врача для связи <span className="hint">— необязательно</span></span>
                    <PhoneInput label="Телефон врача для связи" value={contactPhone} onChange={setContactPhone} invalid={Boolean(err('contactPhone'))} /></div>
                </div>
                <p className="hint small">Имя, телефон и карту пациента лаборатория не видит — только код наряда.</p>
              </>
            )}
            {(err('labNote') ?? err('patientHint') ?? err('contactPhone')) && <p className="error">{err('labNote') ?? err('patientHint') ?? err('contactPhone')}</p>}
          </div>

          {worksField}
          {moneyField}
          {err('priceSom') && <p className="error">{err('priceSom')}</p>}

          <label className="field"><span>Заметка к заказу <span className="hint">— для клиники, технику не уходит</span></span>
            <textarea value={note} rows={2} maxLength={1000} placeholder="Оплата при сдаче, пациент просил позвонить" onChange={(e) => setNote(e.target.value)} /></label>
        </>
      )}

      {failed && <p className="error" role="alert">{failed}</p>}
    </Sheet>
    {/* Окна поверх — соседями, не внутри формы: их «Записать» не должен всплыть в onSubmit заказа */}
    {recording && order && <PayDialog order={order} fromLab onClose={() => setRecording(false)} />}
    {linking && order && <SendDialog order={order} me={me} onClose={() => setLinking(false)} />}
    </>
  )
}

/** Примерка — будущий приём пациента: его время уходит технику в заказ-наряд. Будущих записей нет — подсказка, что делать. */
function FittingField({ patient, order, visits, value, onChange }: {
  patient: TaskPatient | null
  order?: LabOrder
  visits: ReturnType<typeof useVisits>
  value: number | ''
  onChange: (id: number | '') => void
}) {
  const own = order?.fittingAppointmentId
  const list = visits.data ?? []
  if (!patient) return null
  if (!visits.isPending && !own && list.length === 0) {
    return (
      <div className="field"><span>Примерка</span>
        <p className="hint">У пациента нет будущих записей. Запишите его на примерку — потом откройте заказ и выберите приём здесь: время попадёт в сообщение технику.</p></div>
    )
  }
  return (
    <label className="field"><span>Примерка <span className="hint">— приём, на котором примерим работу</span></span>
      <Select value={value} onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))}>
        <option value="">Пока не выбрана</option>
        {own && order.fittingAt && !list.some((v) => v.appointmentId === own) && <option value={own}>{fittingText(order.fittingAt)}</option>}
        {list.map((v) => (
          <option key={v.appointmentId} value={v.appointmentId}>{fittingText(v.startAt)} — {v.doctorName}</option>
        ))}
      </Select></label>
  )
}

/** Переписка с лабораторией внутри наряда: свёрнута строкой, есть новое — открыта сразу. */
function OrderTalk({ order: o }: { order: LabOrder }) {
  const client = useQueryClient()
  const [open, setOpen] = useState(o.unread > 0)
  const phone = o.labWhatsapp ?? o.labPhone
  return (
    <section className="lab-marks" aria-label="Переписка с лабораторией">
      <button type="button" className="lab-talk-open" aria-expanded={open} onClick={() => setOpen(!open)}><span>Переписка с лабораторией{!open && <TalkBadge n={o.unread} lang="ru" />}</span><span className="hint">{open ? '▾' : '▸'}</span></button>
      {open && <LabTalk io={orderTalk(o.id)} lang="ru" side="clinic" onRead={() => void client.invalidateQueries({ queryKey: LAB })}
        tell={phone && whatsappUrl(phone, talkText('ru')('toldLab', { n: o.number }))} />}
    </section>
  )
}

/**
 * «От лаборатории» в карточке наряда: что отметила лаборатория по ссылке — статус, срок, сумма и когда; слова — в переписке. Сумма
 * есть, работа не оплачена — «Записать расход» (сумма подставлена, сотрудник подтверждает). «Новая ссылка» — прежняя
 * перестаёт открываться.
 */
function LabMarks({ order: o, onRecord, onLink }: { order: LabOrder; onRecord: () => void; onLink: () => void }) {
  const marked = Boolean(o.labStatus || o.labAt)
  return (
    <section className="lab-marks" aria-label="От лаборатории">
      <p className="lab-marks-head">
        <span>Наряд № {o.number} · {o.patientCode}</span>
        {o.labId != null && o.status !== 'FITTED' && <button type="button" className="link" onClick={onLink}>Новая ссылка для лаборатории</button>}
      </p>
      {o.labId == null ? <p className="hint small">Лаборатория не указана. Выберите её ниже — и наряд можно будет отправить технику.</p> : marked ? (
        <>
          <p>
            <span className="hint">Лаборатория: </span>
            {o.labStatus ? <strong className="lab-mark">{LAB_MARK[o.labStatus] ?? o.labStatus}</strong> : 'отметила'}
            {o.labDueOn && <> · готово к {dayText(o.labDueOn)}</>}
            {o.labPriceSom != null && <> · <span className="num">{somText(o.labPriceSom)}</span></>}
            {o.labAt && <span className="hint"> · {dayText(dateOf(o.labAt))}, {timeOf(o.labAt)}</span>}
          </p>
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
  /** 0 — не указана */
  value: number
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
          <Select aria-label="Лаборатория" value={value} searchFrom={5} onChange={(e) => onChange(Number(e.target.value))}>
            <option value={0}>Лаборатория не указана</option>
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
  return (
    <>
      {!lab && <TishLabPicks onAdded={onSaved} />}
      <DirectoryEntryForm entry={lab} words={LAB_WORDS} save={shared ?? own} onSaved={onSaved} onCancel={onCancel} primary={primary} onDraft={onDraft} />
    </>
  )
}

/** Окно по центру (компьютер) или лист снизу (телефон), как «Новая задача». */
export function Sheet({ title, onClose: leave, onSubmit, className, children, full = false, footer, dirty = false }: {
  title: string
  onClose: () => void
  onSubmit: (e: FormEvent) => void
  className?: string
  children: ReactNode
  /** Телефон: лист на весь экран (длинная форма — наряд), а не снизу по содержимому */
  full?: boolean
  /** Кнопки, закреплённые внизу листа: прокручивается только форма над ними */
  footer?: ReactNode
  /** В форме есть введённое — закрыть мимо кнопок (фон, Esc, свайп, ✕) можно только с вопросом */
  dirty?: boolean
}) {
  const onClose = useAskLeave(dirty, leave)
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
      <form ref={box} role="dialog" aria-modal="true" aria-labelledby={id} className={['confirm', 'lab-sheet', className, phone && 'sheet', full && 'full', footer != null && 'with-bar'].filter(Boolean).join(' ')}
        onSubmit={onSubmit} onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            onClose()
          }
        }}>
        <SheetHead id={id} title={title} onClose={onClose} />
        {children}
        {footer != null && <div className="lab-sheet-bar">{footer}</div>}
      </form>
    </div>,
    document.body,
  )
}
