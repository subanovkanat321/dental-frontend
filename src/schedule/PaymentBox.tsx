import { useQuery } from '@tanstack/react-query'
import { ask } from '../lib/confirm'
import { useState, type ReactNode } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { debtLine, seesPatientDebts, usePatientDebts } from '../lib/debt'
import { otherDebts, spreadPlan, spreadText } from '../lib/debtSpread'
import { DebtSumChips } from '../lib/DebtSumChips'
import { serviceEmoji } from '../lib/serviceEmoji'
import { dateOf, shortDate, somText, todayIn } from '../lib/time'
import { useAppointmentAction } from './useAppointmentAction'
import { servicesChanged } from './servicesChanged'
import { DateInput } from '../layout/DateInput'
import { Select } from '../layout/Select'
import { serviceOptions, usePopularServices } from '../clinic/serviceOptions'
import { useEarnings } from '../earnings/earnings'
import { canEditDoctor, mustSendToCashier, refundsAdvance, seesAdvance, seesOwnEarnings } from '../lib/roles'
import { useAdvance } from '../patients/advance'
import { GiftRedeemForm } from '../patients/GiftRedeem'
import { FamilyPayLine } from '../patients/FamilyView'
import { BonusNote } from './BonusNote'
import { GiftNote } from './GiftNote'
import { useCashback } from './cashback'
import { Loading } from '../layout/Loading'
import { discountText, givenByClinic, reasonText } from '../lib/discount'
import { discountText as promoDiscountText, expired, usePromoCodes } from '../lib/promo'
import { DiscountField } from './DiscountField'
import { DiscountApproval } from './DiscountApproval'
import { approvedSomOf, useDiscountRequest } from './discountRequest'
import { tagDiscount, usePatientTags, type TagDiscount } from '../tags/tags'
import { initialPayView, type PayView } from './payView'
import { draftOf, draftProblem, draftSom, giftDraft, useDiscountPolicy, type DiscountDraft } from './discountDraft'
import { EditButton } from '../layout/EditButton'
import { BirthdayGiftNote } from './BirthdayGiftNote'
import { prefillDraft, sameDraft, useBirthdayOffer } from '../patients/birthdayGift'
import { biggestCandidate, useReferralOffers, type Candidate } from '../refer/referral'
import { NoStackNote, ReferralNote } from '../refer/ReferralNote'
import { PayQrButton } from './PayQr'
import { PaidNotice, type PaidNote } from './PaidNotice'
import { useFollowing } from '../lib/useFollowing'
import { useClinicBank } from '../lib/bank'

type Me = Schemas['BookingViewsMe']
type Appointment = Schemas['AppointmentView']
type Method = NonNullable<Schemas['AppointmentControllerPayment']['method']>
type Entry = Schemas['PaymentQueryEntry']

const METHODS: [Method, string][] = [['CASH', 'Наличные'], ['TRANSFER', 'Перевод (Mbank и др.)'], ['CARD', 'Карта (терминал)']]
const METHOD_NAME: Record<Method, string> = { CASH: 'наличные', TRANSFER: 'перевод', CARD: 'карта', ADVANCE: 'с аванса' }
const methodName = (m?: Method) => (m ? METHOD_NAME[m] : '')
/** Платёж прошёл через MKassa или банк сообщил сам (V443) — приписка в истории оплат. */
const viaName = (v?: Entry['via']) => (v === 'MKASSA' ? ' · MKassa' : v === 'BANK' ? ' · банк сам' : '')

/**
 * «У нас MKassa» (V443, «Настройки → Интеграции → MKassa»): быстрые кнопки «MKassa (QR)» и «Карта (MKassa)» — это
 * обычные «Перевод» и «Карта», но в истории и кассе видно, что прошло через MKassa.
 */
type Mkassa = 'MKASSA_QR' | 'MKASSA_CARD'
const MKASSA: [Mkassa, string][] = [['MKASSA_QR', 'MKassa (QR)'], ['MKASSA_CARD', 'Карта (MKassa)']]
const mkassaMethod = (m: Mkassa): Method => (m === 'MKASSA_QR' ? 'TRANSFER' : 'CARD')
const isMkassa = (x: string): x is Mkassa => x === 'MKASSA_QR' || x === 'MKASSA_CARD'

/**
 * Сколько можно оплатить «С аванса» (V243) в этой форме: остаток аванса пациента (семьи) плюс то, что этот приём уже
 * оплатил с аванса, — «Изменить» оплату заменит прежние платежи, сервер их тоже не считает. 0 — кнопки нет.
 */
function useAdvanceFor(a: Appointment, me: Me, spentHere: number) {
  const advance = useAdvance(a.patient?.id, seesAdvance(me) && a.status === 'DONE')
  return { advance: (advance.data?.balanceSom ?? 0) + spentHere, gifts: advance.data?.gifts }
}

type View = PayView

/**
 * Оплата состоявшегося приёма — как paymentBox прежнего приложения:
 * - оплачен: сумма, «Изменить», долг со сроком или «Оплачено полностью», история платежей;
 *   была только предоплата — «Указать стоимость и принять остаток»; есть долг — «Принять доплату»;
 * - «На кассу» (в клинике есть регистратура, а я врач): «К оплате на кассе», врачу — «Изменить сумму»;
 * - форма по шагам: стоимость → «всё сразу» или «часть, остальное потом» → чем заплатил (или
 *   «разными способами»); «Снять отметку оплаты» — отдельной кнопкой.
 * После ответа сервера карточка пересоздаёт блок (ключ — версия приёма), он открывается в нужном виде.
 */
export function PaymentBox({ appointment: a, me, open, mainOutside = false, quiet = false, viaTransfer = false, onView, fresh, onPaid }: {
  appointment: Appointment
  me: Me
  /** Только что приняли оплату или доплату — вместо строки «✅ Оплачено …» крупное «Оплата принята» */
  fresh?: PaidNote
  /** Приняли деньги — что показать в «Оплата принята»; открыли форму (изменить, вернуть) — null: подтверждение больше не к месту */
  onPaid?: (note: PaidNote | null) => void
  /** Открыть сразу форму: нажали «Принять оплату» / «Принять доплату» в нижней панели телефона */
  open?: 'edit' | 'extra' | 'bill'
  /** Главная кнопка («Принять оплату», «Принять доплату») — в нижней панели телефона: здесь её нет, блок — сводка */
  mainOutside?: boolean
  /** Главное действие карточки другое («Записать на следующий визит») — здесь залитых кнопок нет */
  quiet?: boolean
  /** «✅ Подтвердить» у «Пациент сообщил об оплате»: форма сразу со способом «Перевод», как после окна QR */
  viaTransfer?: boolean
  /** Открыли или закрыли форму — карточка прячет нижнюю «Принять оплату», пока форма открыта */
  onView?: (view: PayView) => void
}) {
  // Регистратура открывает счёт с кассы — сразу форма оплаты с суммой счёта
  // Не оплачено — одной строкой с кнопкой: форма с подставленной ценой на полэкрана сбивала с толку
  const [view, setViewState] = useState<View>(open ?? initialPayView(a, me))
  // «Пересчитать» (услуги изменились после оплаты): форма «Изменить оплату» с новой суммой услуг
  const [prefill, setPrefill] = useState<number | undefined>()
  const setView = (v: View) => { setViewState(v); onView?.(v); if (v !== 'edit') setPrefill(undefined); if (v !== 'show') onPaid?.(null) }
  // «✅ Оплатил — отметить» в окне «QR на оплату»: та же форма оплаты (или доплаты), сразу со способом «Перевод»
  const [viaQr, setViaQr] = useState(viaTransfer)
  const qrMethod: Method | undefined = viaQr ? 'TRANSFER' : undefined
  // «✅ Подтвердить» у «Пациент сообщил об оплате»: в форме — сколько сообщил он, а не вся стоимость. Услугу могли поправить
  // уже после его перевода: заплатил 4 000, приём теперь 8 000 — остальное долг (2027-01-01)
  const reported = viaTransfer ? a.payReportSom ?? undefined : undefined
  const qr = (primary = false) => (
    <PayQrButton a={a} primary={primary} onPaid={() => { setViaQr(true); setView(a.paidSom != null ? 'extra' : 'edit') }} />
  )
  const mainClass = quiet ? 'btn' : 'btn primary'
  const history = useQuery({
    queryKey: ['payments', a.id, a.version, a.paidSom],
    queryFn: () => unwrap(api.GET('/api/appointments/{id}/payments', { params: { path: { id: a.id } } })),
    enabled: a.paidSom != null,
  })
  const back = () => setView(a.paidSom != null ? 'show' : a.chargeSom != null ? 'billed' : 'unpaid')
  // Сохранили, а деньги приёма те же (сменили только способ оплаты или тот же счёт) — блок не пересоздаётся (ключ — суммы
  // приёма), и форма оставалась открытой с «Оплата ещё не сохранена»: закрываем сами, по свежему приёму из ответа
  const saved = (updated: Appointment) => { setViewState(initialPayView(updated, me)); setPrefill(undefined) }
  // Этот приём уже оплачен с аванса — при «Изменить» эти деньги снова доступны (сервер сотрёт прежние платежи)
  const spentHere = (history.data ?? []).filter((e) => e.method === 'ADVANCE').reduce((sum, e) => sum + e.amountSom, 0)

  // «Оплату принимает только регистратор»: врач только пишет сумму и передаёт на кассу — ни оплаты, ни QR, ни «Бесплатно»
  const cashierOnly = mustSendToCashier(me)
  if (view === 'unpaid' && cashierOnly) {
    return (
      <div className="payment payment-unpaid">
        <span className="payment-unpaid-text"><span aria-hidden="true">💳</span> Не передано на кассу</span>
        {!mainOutside && <button type="button" className={quiet ? 'btn' : 'btn primary'} data-pay-main onClick={() => setView('bill')}>Передать на кассу</button>}
      </div>
    )
  }
  if (view === 'unpaid') return <Unpaid a={a} onPay={mainOutside ? undefined : () => setView('edit')} primary={!quiet} qr={qr()} />
  if (view === 'extra') return <div className="payment"><ExtraForm a={a} me={me} initialMethod={qrMethod} reportedSom={reported} onPaid={onPaid} onCancel={back} /></div>
  if (view === 'rest') return <div className="payment"><RestForm a={a} onCancel={back} /></div>
  if (view === 'refund') return <div className="payment"><RefundForm a={a} refundable={refundableOf(history.data ?? [], a)} onCancel={back} /></div>
  if (view === 'edit' || view === 'bill') {
    // «Изменить» оплату частями — подставить части; ждём историю, чтобы форма открылась уже заполненной
    const needParts = view === 'edit' && a.paidSom != null && a.chargeSom == null
    if (needParts && history.isPending) return <div className="payment"><Loading /></div>
    return (
      <div className="payment">
        {/* Регистратура со счётом с кассы открывает сразу форму — QR на сумму счёта здесь же, над ней */}
        {view === 'edit' && !viaQr && a.paidSom == null && a.chargeSom != null && <div className="pay-qr-row">{qr()}</div>}
        <PayForm a={a} me={me} billOnly={view === 'bill'} parts={needParts ? history.data ?? [] : []} spentHere={spentHere}
          prefillCost={view === 'edit' ? prefill : undefined} initialMethod={qrMethod} reportedSom={view === 'edit' ? reported : undefined}
          onPaid={onPaid} onSaved={saved} onCancel={back} />
      </div>
    )
  }
  if (view === 'billed') {
    const doctorSide = !me.reception
    return (
      <div className="payment">
        <p className="payment-done">
          <span>К оплате на кассе: {somText(a.chargeSom ?? 0)}</span>
          {doctorSide && <button type="button" className="link" onClick={() => setView('bill')}>Изменить сумму</button>}
        </p>
        {doctorSide && billDiffers(a) && <BillMismatch a={a} />}
        <p className="hint small">{doctorSide ? 'Регистратура примет оплату — ей пришло сообщение.' : 'Пациент платит здесь — отметьте, как заплатил.'}</p>
        {!mainOutside && !cashierOnly && <button type="button" className={mainClass} data-pay-main onClick={() => setView('edit')}>Принять оплату</button>}
        {!cashierOnly && qr()}
      </div>
    )
  }

  const debt = debtLine(a)
  const list = history.data ?? []
  // Запись на 0 сом («всё в долг», бесплатно) — не платёж: в истории её не показываем, но доплаты после неё считаем
  const shown = list.filter((e) => e.amountSom > 0)
  const split = list.length > 1 && a.chargeSom == null
  // Доплаты (платежи в разное время): «оплату заново» сервер не примет (409 has-installments) — меняют доплатой
  const installments = new Set(list.map((e) => e.paidAt)).size > 1
  // «Сейчас ничего — всё в долг»: 0 сом со стоимостью — не «Бесплатно» и без способа оплаты
  const allInDebt = a.paidSom === 0 && (a.chargeSom ?? 0) > 0
  // Оплачено полностью — одной строкой «✅ Оплачено 6 000 сом · наличные», без «6 000 из 6 000» и второй строки
  const fullyPaid = !debt && a.chargeSom != null && (a.paidSom ?? 0) > 0 && (a.paidSom ?? 0) >= a.chargeSom
  // После возврата (V366) оплата и стоимость уже меньше: «Услуги изменились» и «Изменить оплату» только сбили бы с толку
  const refunded = (a.refundedSom ?? 0) > 0
  const changed = refunded ? null : servicesChanged(a)
  const refundable = refundableOf(list, a)
  const editPay = !installments && !refunded && !cashierOnly
  return (
    <div className="payment">
      {/* Только что приняли: крупно — сколько, чем и что осталось; обычная строка вернётся, когда карточку откроют снова */}
      {fresh && <PaidNotice note={fresh} a={a} me={me}>
        {editPay && <EditButton label="Изменить оплату" onClick={() => setView('edit')} />}
      </PaidNotice>}
      {(!fresh || a.promoCode) && <p className="payment-done">
        {!fresh && <span>{refunded && a.paidSom === 0 && !a.chargeSom ? '↩ Деньги возвращены'
          : a.paidSom === 0 && !a.chargeSom ? (a.freeReason === 'PREPAID' ? '✅ Оплачено заранее'
            : a.discount?.reason === 'GIFT' ? '🎁 Оплачено сертификатом клиники' : '🎁 Бесплатно')
          : allInDebt ? `Всё в долг · ${somText(a.chargeSom ?? 0)}`
          : fullyPaid ? `✅ Оплачено ${somText(a.paidSom ?? 0)}${split || !a.paymentMethod ? '' : ` · ${methodName(a.paymentMethod)}`}`
          : a.chargeSom != null && !(a.discount && (a.paidSom ?? 0) >= a.chargeSom) ? `${somText(a.paidSom ?? 0)} из ${somText(a.chargeSom)}`
          : split ? somText(a.paidSom ?? 0) : `${somText(a.paidSom ?? 0)} · ${methodName(a.paymentMethod)}`}</span>}
        {a.promoCode && <span className="hint payment-promo">{fresh ? '' : ' · '}{`🎟 ${a.promoCode}`}</span>}
        {!fresh && editPay && <EditButton label="Изменить оплату" onClick={() => setView('edit')} />}
      </p>}
      {a.paidSom === 0 && !allInDebt && a.freeComment && <p className="hint small payment-note">{a.freeComment}</p>}
      {!fresh && shown.length === 1 && shown[0]!.via && <p className="hint small payment-via">{shown[0]!.via === 'MKASSA' ? 'Через MKassa' : 'Банк сообщил об оплате сам'}</p>}
      {a.discount && (
        <p className="payment-discount" aria-label="Скидка">
          🏷 {discountText(a.discount)} · {reasonText(a.discount.reason)}{a.discount.comment ? ` — ${a.discount.comment}` : ''}
          <span className="hint"> (цена {somText(a.discount.priceSom)})</span>
        </p>
      )}
      <EarningsGain a={a} me={me} />
      {changed != null && (
        <p className="tone-wait payment-changed" role="note">
          Услуги изменились: теперь {somText(changed.now)}, в оплате {somText(changed.was)}
          {installments ? ' — измените доплатой' : <> — <button type="button" className="link"
            onClick={() => { setView('edit'); setPrefill(changed.now) }}>Пересчитать</button></>}
        </p>
      )}
      {installments && <p className="hint small">Есть доплаты — сумму меняют доплатой; ошиблись в платеже — напишите в техподдержку.</p>}
      {/* Долг и «Оплачено полностью» уже сказаны в «Оплата принята» */}
      {fresh ? null : debt ? <p className={`tone-${debt.tone} payment-debt`}>{debt.text}</p>
        // «Бесплатно» и «Оплачено заранее» (стоимость 0) — уже сказано строкой выше, второе «Оплачено полностью» путало
        : (a.chargeSom ?? 0) > 0 && !fullyPaid ? <p className="tone-ok">✅ Оплачено полностью</p> : null}
      {shown.length > 1 && (
        <p className="hint payment-history">
          {split ? shown.map((e) => `${methodName(e.method)} ${somText(e.amountSom)}${viaName(e.via)}`).join(' + ')
            : shown.map((e) => `${e.paidAt ? shortDate(e.paidAt) : ''} — ${somText(e.amountSom)}, ${methodName(e.method)}${viaName(e.via)}`).join(' · ')}
        </p>
      )}
      {refunded && <Refunds a={a} />}
      {refundsAdvance(me) && refundable > 0 && !mainOutside && !cashierOnly && (
        <button type="button" className="link" onClick={() => setView('refund')}>Вернуть деньги</button>
      )}
      {a.depositStatus === 'RECEIVED' && a.chargeSom == null && !cashierOnly && (
        <button type="button" className={mainClass} onClick={() => setView('rest')}>Указать стоимость и принять остаток</button>
      )}
      {debt && !mainOutside && !cashierOnly && <button type="button" className={mainClass} data-pay-main onClick={() => setView('extra')}>Принять доплату</button>}
      {debt && !cashierOnly && qr()}
    </div>
  )
}

/**
 * «+1 200 сом к вашему дню» — врачу в карточке своего оплаченного приёма: спокойно, одной строкой, без
 * конфетти. Сумма — его процент от оплаты (условия из GET /api/me/earnings, как считает сервер);
 * без условий — сама оплата (так же «Мой заработок» показывает выручку). Только оклад — строки нет.
 */
function EarningsGain({ a, me }: { a: Appointment; me: Me }) {
  const own = seesOwnEarnings(me) && a.doctorId === me.doctorId && (a.paidSom ?? 0) > 0
  const earnings = useEarnings(me, own)
  const e = earnings.data
  if (!own || !e) return null
  const percent = Number(e.percent ?? 0)
  if (e.hasTerms && percent <= 0) return null
  const gain = e.hasTerms ? Math.round((a.paidSom ?? 0) * percent / 100) : a.paidSom ?? 0
  if (gain <= 0) return null
  const today = a.startAt != null && dateOf(a.startAt) === todayIn()
  return <p className="earn-gain">+{somText(gain)} {today ? 'к вашему дню' : 'к вашему заработку'}</p>
}

function MethodButtons({ value, onChange, label = 'Как заплатили', advance = 0, mkassa = false }: {
  value: Method | Mkassa; onChange: (m: Method | Mkassa) => void; label?: string
  /** Остаток аванса: больше 0 — ещё кнопка «С аванса · …» */
  advance?: number
  /** «У нас MKassa» — ещё «MKassa (QR)» и «Карта (MKassa)» */
  mkassa?: boolean
}) {
  const base: [Method | Mkassa, string][] = mkassa ? [...MKASSA, ...METHODS] : METHODS
  const options: [Method | Mkassa, string][] = advance > 0 ? [...base, ['ADVANCE', `С аванса · ${somText(advance)}`]] : base
  return (
    <div className="segments wrap" role="group" aria-label={label}>
      {options.map(([code, name]) => (
        <button key={code} type="button" aria-pressed={value === code} onClick={() => onChange(code)}>{name}</button>
      ))}
    </div>
  )
}

function fieldError(e: { fieldErrors: Record<string, string>; message: string } | null): string {
  if (!e) return ''
  const f = e.fieldErrors
  return f.amountSom ?? f.otherDebtsSom ?? f.method ?? f.chargeSom ?? f.priceSom ?? f.discount ?? f.discountReason ?? f.discountComment ?? f.dueOn
    ?? f.freeReason ?? f.freeComment ?? e.message
}

/**
 * Цена из прайса — одним списком, а не кнопками на полэкрана. Выбрали — сумма в поле; выбрали ещё
 * одну — прибавится (лечение + пломба). Сумму в поле можно поправить руками.
 */
function PriceChips({ onPick }: { onPick: (price: number, add: boolean) => void }) {
  const services = useQuery({ queryKey: ['service-types'], queryFn: () => unwrap(api.GET('/api/service-types')), staleTime: 10 * 60_000 })
  const [picked, setPicked] = useState<string[]>([])
  const list = (services.data ?? []).filter((s) => s.active && s.priceSom != null)
  // Прайс длинный — сверху «Часто», дальше разделы; поиск в списке — с 9 пунктов (Select)
  const popularIds = usePopularServices(list.length > 8)
  if (!list.length) return null
  return (
    <div className="price-pick">
      <Select collapsible aria-label="Цена из прайса" value="" onChange={(e) => {
        const s = list.find((x) => String(x.id) === e.target.value)
        if (!s) return
        onPick(s.priceSom!, picked.length > 0)
        setPicked([...picked, s.name])
      }}>
        <option value="">{picked.length ? '＋ Прибавить ещё услугу…' : 'Выбрать из прайса…'}</option>
        {serviceOptions(list, popularIds, (s) => `${serviceEmoji(s.name)} ${s.name} · ${somText(s.priceSom!)}`)}
      </Select>
      {picked.length > 0 && <p className="hint small">Из прайса: {picked.join(' + ')}</p>}
    </div>
  )
}

/** Счёт на кассе ещё не оплачен, а по услугам выходит другая сумма (врач назвал свою или услуги с тех пор поменяли). */
function billDiffers(a: Appointment): boolean {
  return a.paidSom == null && a.chargeSom != null && Boolean(a.servicesTotalSom) && a.servicesTotalSom !== a.chargeSom
}

/** «По услугам 8 000 сом — Пересчитать»: одним нажатием сумма счёта становится суммой услуг, касса узнаёт новую. */
function BillMismatch({ a }: { a: Appointment }) {
  const action = useAppointmentAction(a)
  const total = a.servicesTotalSom ?? 0
  return (
    <>
      <p className="tone-wait payment-changed" role="note">
        По услугам {somText(total)} — <button type="button" className="link" disabled={action.isPending}
          onClick={() => action.mutate({ kind: 'bill', body: { chargeSom: total } })}>Пересчитать</button>
      </p>
      {action.error && <p className="error" role="alert">{fieldError(action.error)}</p>}
    </>
  )
}

/**
 * Оплата не отмечена — одной строкой: «Принять оплату» раскрывает форму, «Бесплатно» сразу отмечает
 * приём без оплаты (стоимость 0) — некоторым пациентам врач делает бесплатно. «Оплачено заранее» —
 * тоже 0 сом в кассу этого дня (деньги уже получены и учтены раньше, например на прошлом визите), но
 * приём показывается оплаченным; комментарий — по желанию («оплатил 12.10 вместе с лечением»).
 */
/**
 * Услуги приёма в форме оплаты (шаг 5А): «Профгигиена 3 000 · Лечение кариеса × 2 12 000 = 15 000» и «Подставить», если в
 * поле другая сумма. Одна услуга без количества — строки нет (цена и так подставлена); строка есть, если счёт на кассу
 * передали с другой суммой ({@link billDiffers}).
 */
function LinesSum({ a, cost, onUse }: { a: Appointment; cost: number | null; onUse: (sum: number) => void }) {
  const lines = a.services ?? []
  const total = a.servicesTotalSom
  // Скидки строк (V258): сумма строк уже с ними — показываем построчно и итогом, общая скидка (метка, промокод) — от неё
  const off = lines.reduce((sum, l) => sum + (l.discountSom ?? 0), 0)
  if (total == null || (lines.length < 2 && (lines[0]?.qty ?? 1) < 2 && off === 0 && !billDiffers(a))) return null
  return (
    <div className="pay-lines" aria-label="Услуги приёма">
      <ul>
        {lines.map((l) => (
          <li key={l.id}><span>{serviceEmoji(l.name)} {l.name}{l.teeth.length ? ` · ${l.teeth.join(', ')}` : ''}{l.qty > 1 ? `\u00a0×\u00a0${l.qty}` : ''}</span>
            <span className="num">{l.amountSom != null && l.netSom != null && l.discountSom
              ? <><s className="hint">{somText(l.amountSom)}</s> {somText(l.netSom)}</> : l.amountSom != null ? somText(l.amountSom) : '—'}</span></li>
        ))}
      </ul>
      {off > 0 && <p className="pay-lines-off" role="note">🏷 Скидка по услугам: −{somText(off)} — уже в сумме; общая скидка считается от неё</p>}
      <p className="pay-lines-total"><span>По услугам{off > 0 ? ' со скидкой' : ''}</span> <b className="num">{somText(total)}</b>
        {cost !== total && <button type="button" className="link" onClick={() => onUse(total)}>Подставить</button>}</p>
    </div>
  )
}

/**
 * Промокод в оплате (2026-11-20, владелец): рядом со скидкой — код может давать её. Выбор сразу сохраняется
 * (PUT …/promo-code, те же права, что раньше); у кода со скидкой в процентах — скидка подставляется в форму.
 */
function PromoField({ a, me, onDiscount }: { a: Appointment; me: Me; onDiscount: (percent: number) => void }) {
  const action = useAppointmentAction(a)
  const codes = usePromoCodes()
  const offered = (codes.data ?? []).filter((p) => p.code === a.promoCode || (p.active !== false && !expired(p, todayIn())))
  if (!canEditDoctor(me, a.doctorId) || (!a.promoCode && offered.length === 0)) return null
  return (
    <label className="field pay-promo"><span>Промокод</span>
      <Select aria-label="Промокод" value={a.promoCode ?? ''} disabled={action.isPending} onChange={(e) => {
        const code = e.target.value
        action.mutate({ kind: 'promo', body: { promoCode: code } }, {
          onSuccess: () => {
            const percent = offered.find((p) => p.code === code)?.discountPercent
            if (percent) onDiscount(percent)
          },
        })
      }}>
        <option value="">Без промокода</option>
        {offered.map((p) => <option key={p.id} value={p.code}>{`🎟 ${p.code}${promoDiscountText(p) ? ` · ${promoDiscountText(p)}` : ''}`}</option>)}
      </Select>
      {action.error && <span className="error small" role="alert">{action.error.message}</span>}
    </label>
  )
}

/** Приём целиком — продолжение: когда начали; есть обычная услуга или цена — null. */
function continuationOnly(a: Appointment): string | null {
  const lines = a.services ?? []
  return lines.length > 0 && lines.every((l) => l.continuedFrom) && !a.servicesTotalSom ? lines[0]!.continuedFrom! : null
}

function Unpaid({ a, onPay, primary, qr }: { a: Appointment; onPay?: () => void; primary: boolean; qr?: ReactNode }) {
  const action = useAppointmentAction(a)
  const [prepaid, setPrepaid] = useState(false)
  const [note, setNote] = useState('')
  const [other, setOther] = useState(false)
  const free = () => void ask('Отметить приём бесплатным? В кассу он попадёт с суммой 0 сом.', { ok: 'Бесплатно' })
    .then((ok) => ok && action.mutate({ kind: 'payment', body: { amountSom: 0, method: 'CASH', chargeSom: 0, freeReason: 'FREE' } }))
  const savePrepaid = () => void ask('Отметить приём оплаченным заранее? В кассу сегодня ничего не добавится — деньги уже учтены раньше.',
    { ok: 'Оплачено заранее' })
    .then((ok) => ok && action.mutate({
      kind: 'payment',
      body: { amountSom: 0, method: 'CASH', chargeSom: 0, freeReason: 'PREPAID', freeComment: note.trim() || undefined },
    }))
  // Весь приём — продолжение начатого лечения (V551): деньги считали в первом визите — отметить «0 сом» одним нажатием
  const started = continuationOnly(a)
  const saveContinuation = () => action.mutate({
    kind: 'payment',
    body: { amountSom: 0, method: 'CASH', chargeSom: 0, freeReason: 'PREPAID', freeComment: `Продолжение лечения, начали ${shortDate(started!)}` },
  })
  return (
    <div className="payment payment-unpaid">
      <span className="payment-unpaid-text"><span aria-hidden="true">💳</span> {started ? 'Продолжение лечения — сегодня доплаты нет' : 'Оплата не отмечена'}</span>
      {started && !prepaid && (
        <button type="button" className={primary ? 'btn primary' : 'btn'} disabled={action.isPending} onClick={saveContinuation}>✅ Сегодня без оплаты</button>
      )}
      {!prepaid && (
        <>
          {/* Всё про оплату — в одном месте (2026-11-21): «Принять оплату» (вся сумма, частями, в долг — в форме),
              под ней — без оплаты: «Бесплатно» и «Оплачено заранее» */}
          {/* «Принять оплату» и «QR на оплату» — одной строкой (на узком экране переносятся сами) */}
          <div className="payment-unpaid-actions">
            {onPay && <button type="button" className={primary && !started ? 'btn primary' : 'btn'} data-pay-main disabled={action.isPending} onClick={onPay}><span aria-hidden="true">💰</span> Принять оплату</button>}
            {qr}
          </div>
          {/* Продолжение: «без оплаты» уже сказано главной кнопкой — другие причины по нажатию, а не тремя кнопками об одном */}
          <span className="payment-unpaid-links">
            {started && !other ? <button type="button" className="link" onClick={() => setOther(true)}>Другая причина</button> : <>
              <span className="hint small">Без оплаты:</span>
              <button type="button" className="link" disabled={action.isPending} onClick={free}>Бесплатно</button>
              <button type="button" className="link" disabled={action.isPending} onClick={() => setPrepaid(true)}>Оплачено заранее</button>
            </>}
          </span>
        </>
      )}
      {prepaid && (
        <form className="pay-form" aria-label="Оплачено заранее" onSubmit={(e) => { e.preventDefault(); savePrepaid() }}>
          <p className="hint small">Деньги уже получены раньше — в кассу этого дня ничего не добавится, приём будет оплаченным.</p>
          <label className="field"><span>Комментарий (можно не писать)</span>
            <input value={note} maxLength={200} autoComplete="off" autoFocus placeholder="Оплатил 12.10 вместе с лечением"
              onChange={(e) => setNote(e.target.value)} /></label>
          <button type="submit" className="btn primary" disabled={action.isPending}>Отметить «Оплачено заранее»</button>
          <button type="button" className="link" onClick={() => setPrepaid(false)}>Отмена</button>
        </form>
      )}
      {action.error && <p className="error" role="alert">{fieldError(action.error)}</p>}
    </div>
  )
}

/** Как заплатил: один способ или «разными» — тогда сумма по каждому. */
type How = Method | Mkassa | 'SPLIT'
type Split = Record<Method, string>
const NO_SPLIT: Split = { CASH: '', TRANSFER: '', CARD: '', ADVANCE: '' }
const SPLIT_LABEL: Record<Method, string> = { CASH: 'Наличными, сом', TRANSFER: 'Переводом, сом', CARD: 'Картой, сом', ADVANCE: 'С аванса, сом' }

/**
 * Оплата приёма по шагам — как говорят на кассе:
 * 1) сколько стоит приём (цены услуг кнопками, ещё раз — прибавить);
 * 2) заплатил всё сразу или часть — тогда сколько сейчас, остальное долгом (и до какого числа);
 * 3) чем заплатил: наличные, перевод, карта или «разными способами» — сумма по каждому.
 * Одна сумма вводится один раз: «всё сразу» — оплачено = стоимость; части считаются от «заплатил».
 */
function PayForm({ a, me, billOnly, parts: initialParts, spentHere = 0, prefillCost, initialMethod, reportedSom, onPaid, onSaved, onCancel }: {
  a: Appointment
  me: Me
  billOnly: boolean
  /** Приняли новую оплату — что показать в «Оплата принята» (при «Изменить» оплату подтверждения нет) */
  onPaid?: (note: PaidNote) => void
  /** Сервер сохранил оплату или счёт — закрыть форму (свежий приём — из ответа) */
  onSaved: (updated: Appointment) => void
  /** Способ по умолчанию: после «QR на оплату» — «Перевод» */
  initialMethod?: Method
  /** Пациент сообщил, что перевёл столько: меньше стоимости — форма сразу «Часть, остальное потом» с этой суммой */
  reportedSom?: number
  parts: Entry[]
  /** «Пересчитать»: стоимость — новая сумма услуг (как «Подставить»), а не прежняя из оплаты */
  prefillCost?: number
  /** Этот приём уже оплачен с аванса на столько — при «Изменить» доступно снова */
  spentHere?: number
  onCancel?: () => void
}) {
  const action = useAppointmentAction(a)
  // «С аванса» (V243): кнопка способа и поле в «Разными способами» — когда на авансе пациента (семьи) что-то есть
  const { advance, gifts } = useAdvanceFor(a, me, spentHere)
  const splitMethods: [Method, string][] = advance > 0 || initialParts.some((e) => e.method === 'ADVANCE')
    ? [...METHODS, ['ADVANCE', 'С аванса']] : METHODS
  const mkassa = Boolean(useClinicBank().data?.mkassa)
  // MKassa — первыми: у таких клиник почти все безналичные идут через неё
  const how3: [How, string][] = [...(mkassa ? MKASSA : []), ...METHODS,
    ...(advance > 0 ? [['ADVANCE', `С аванса · ${somText(advance)}`] as [How, string]] : []), ['SPLIT', 'Разными способами']]
  const hadDebt = a.debtSom > 0
  // Со скидкой «стоимость» в форме — цена до скидки, к оплате — её посчитанный остаток
  // Услуги строками (шаг 5А): цена до скидки по умолчанию — сумма строк (цена × количество), её считает сервер
  // Услугу поменяли при открытой форме — цена идёт за ней, пока её не вписали руками
  const [cost, setCost] = useFollowing(String(prefillCost ?? a.discount?.priceSom ?? a.chargeSom ?? a.paidSom ?? a.servicesTotalSom ?? a.servicePriceSom ?? ''))
  const priceNum = cost === '' ? null : Number(cost)
  const [draft, setDiscount] = useState<DiscountDraft | null>(() => draftOf(a.discount))
  // Сертификат клиники (V576) — сколько выйдет: не больше цены и остатка. Цену поправили — сумма пересчиталась сама
  const giftHere = a.discount?.reason === 'GIFT' ? a.discount.som : 0
  const giftMax = Math.min((gifts?.leftSom ?? 0) + giftHere, priceNum ?? 0)
  const discount = draft?.reason === 'GIFT' ? { ...draft, value: String(giftMax) } : draft
  const policy = useDiscountPolicy()
  const approvedSom = approvedSomOf(useDiscountRequest(a.id).data)
  // Скидка по метке (V255 бэкенда): у пациента «Друг» со скидкой 10 % — подставим её в новую оплату (ещё нет ни оплаты,
  // ни скидки), если сотруднику можно давать такую скидку («Настройки → Пациенты и скидки → Скидки»). Больше его предела — не подставляем и не
  // урезаем молча, а подсказываем: решает руководитель. Деньги меняются, только когда сотрудник сохранит оплату
  const tagList = usePatientTags((a.patient?.tagIds?.length ?? 0) > 0)
  const offer = tagDiscount(a.patient?.tagIds, tagList.data)
  const offerFits = offer != null && Boolean(policy.data?.canGive) && offer.percent <= (policy.data?.myMaxPercent ?? 100)
  // Подарок на день рождения (2026-11-24): с меткой не складываем — подставляем бо́льшую, подсказываем обе
  const birthday = useBirthdayOffer(a)
  // Подарок на выбор (2026-12-18): два варианта — выбирает пациент, сами не подставляем; один — как раньше
  const giftOne = birthday.offers.length === 1 ? birthday.offers[0]! : null
  // «Приведи друга» (2026-11-24): бонус новому пациенту и пригласившему — с подарком и меткой тоже не складываем
  const referral = useReferralOffers(a)
  // «Бонусы пациентам» (V288): остаток и предел — кнопка «🎁 Списать бонусы»; при «Изменить» уже списанное доступно снова
  const cashback = useCashback(a.patient?.id, seesAdvance(me) && a.status === 'DONE')
  const bonusHere = a.discount?.reason === 'BONUS' ? a.discount.som : 0
  const candidates: Candidate[] = [
    ...(giftOne ? [{ label: 'подарок', draft: giftOne.draft }] : []),
    ...(offer ? [{ label: `по метке «${offer.tag.name}»`, draft: tagDraft(offer) }] : []),
    ...referral.hints.map((h) => ({ label: h.short, draft: h.draft })),
  ]
  const tagsReady = !(a.patient?.tagIds?.length) || tagList.isFetched
  const [offerChecked, setOfferChecked] = useState(false)
  if (!offerChecked && candidates.length > 0 && policy.data && tagsReady && birthday.ready && referral.ready) {
    // Один раз, когда метки, подарок, «Приведи друга» и политика загрузились (состояние по ходу рендера — без лишнего прохода эффекта)
    setOfferChecked(true)
    const first = referral.hints.length
      ? biggestCandidate(candidates, Number(cost) || null, policy.data)?.draft ?? null
      : prefillDraft(giftOne, offer && tagDraft(offer), Number(cost) || null, policy.data)
    if (first && !a.discount && a.paidSom == null && !discount) setDiscount(first)
  }
  const reportedPart = !hadDebt && reportedSom != null && reportedSom < (Number(cost) || 0)
  const [whole, setWhole] = useState(!hadDebt && !reportedPart)
  const [paidNow, setPaidNow] = useState(hadDebt ? String(a.paidSom ?? '') : reportedPart ? String(reportedSom) : '')
  const [due, setDue] = useState(a.dueOn ?? '')
  const startSplit = initialParts.length > 1
  const [how, setHow] = useState<How>(startSplit ? 'SPLIT' : initialMethod ?? a.paymentMethod ?? 'CASH')
  const [split, setSplit] = useState<Split>(() => {
    if (!startSplit) return NO_SPLIT
    const sums = { ...NO_SPLIT }
    for (const e of initialParts) if (e.method) sums[e.method] = String((Number(sums[e.method]) || 0) + e.amountSom)
    return sums
  })
  const [problem, setProblem] = useState('')
  // «🎁 Есть сертификат»: код проданного (V465) → сумма в аванс пациента → способ «С аванса»; бесплатного от клиники
  // (V576) → сумма вычитается скидкой в шаге 1
  const [redeeming, setRedeeming] = useState(false)
  const toCashier = (me.hasReception || mustSendToCashier(me)) && !me.reception
  // Долг пациента по другим визитам (2026-12-10): при первой оплате приёма — «＋ Принять и его» одним нажатием, тем же
  // способом и одной транзакцией (сервер: otherDebtsSom, старые первыми). Только те долги, что сервер отдал этому сотруднику
  const patientDebts = usePatientDebts(a.patient?.id, seesPatientDebts(me) && a.paidSom == null && !billOnly)
  const others = otherDebts(patientDebts.data, a.id)
  const otherSom = others.reduce((sum, d) => sum + d.debtSom, 0)
  const [withOthers, setWithOthers] = useState(false)

  const off = draftSom(priceNum, discount)
  // К оплате: цена минус скидка (подсказка — итог считает и проверяет сервер)
  const costNum = priceNum == null ? null : Math.max(priceNum - off, 0)
  const paid = whole ? costNum : paidNow === '' ? null : Number(paidNow)
  const rest = costNum != null && paid != null ? costNum - paid : null
  const splitSum = splitMethods.reduce((sum, [m]) => sum + (Number(split[m]) || 0), 0)
  // «Сейчас ничего — всё в долг»: шаг «Чем заплатил» не нужен
  const nothingNow = !whole && paid === 0
  // Скидка (сертификат клиники, 100 %) закрыла весь счёт: платить нечего — шагов «сколько» и «чем» нет
  const covered = costNum === 0 && off > 0 && whole
  // Долг по другим визитам — к оплате «всё сразу» одним способом (не «разными» и не «часть, остальное потом»)
  const othersOffered = otherSom > 0 && a.paidSom == null && whole && how !== 'SPLIT'
  const othersNow = othersOffered && withOthers && !covered ? otherSom : 0

  const pick = (price: number, add: boolean) => setCost(String(add ? (Number(cost) || 0) + price : price))

  const save = () => {
    setProblem('')
    if (priceNum == null || priceNum < 1) {
      setProblem('Впишите, сколько стоит приём')
      return
    }
    const discountError = draftProblem(priceNum, discount, policy.data, approvedSom)
    if (discountError) {
      setProblem(discountError)
      return
    }
    if (costNum == null) return
    if (!whole) {
      // 0 — «сейчас ничего, всё в долг»
      if (paid == null || paid < 0) {
        setProblem('Впишите, сколько заплатил сейчас')
        return
      }
      if (paid >= costNum) {
        setProblem('Заплатил всё — выберите «Всё сразу»')
        return
      }
    }
    const amount = paid!
    // Подсказка до сервера (он проверит сам): с аванса — не больше остатка
    const fromAdvance = how === 'ADVANCE' ? amount : how === 'SPLIT' ? Number(split.ADVANCE) || 0 : 0
    if (!nothingNow && fromAdvance > advance) {
      setProblem(advance > 0 ? `На авансе только ${somText(advance)} — остальное другим способом («Разными способами»)` : 'На авансе нет денег')
      return
    }
    let parts: { amountSom: number; method: Method }[] | undefined
    let method: Method = how === 'SPLIT' ? 'CASH' : isMkassa(how) ? mkassaMethod(how) : how
    const via = isMkassa(how) ? 'MKASSA' as const : undefined
    if (how === 'SPLIT' && !nothingNow) {
      parts = splitMethods.filter(([m]) => Number(split[m]) > 0).map(([m]) => ({ amountSom: Number(split[m]), method: m }))
      if (splitSum !== amount) {
        setProblem(`По способам вышло ${somText(splitSum)}, а заплатил ${somText(amount)} — поправьте суммы`)
        return
      }
      if (parts.length < 2) {
        // Одним способом — не «разными»
        method = parts[0]?.method ?? 'CASH'
        parts = undefined
      } else method = parts[0]!.method
    }
    // Скидка: цена до скидки и сама скидка — стоимость со скидкой сервер посчитает сам (chargeSom не шлём)
    const withDiscount = discount ? {
      priceSom: priceNum,
      discount: {
        ...(discount.kind === 'percent' ? { percent: Number(discount.value) } : { som: Number(discount.value) }),
        reason: discount.reason || undefined,
        comment: discount.comment.trim() || undefined,
      },
    } : {}
    // Счёт с кассы, а пришло меньше — остаток долгом (стоимость = сумма счёта)
    const charge = discount ? undefined : !whole || (a.chargeSom != null && amount < a.chargeSom) ? costNum : undefined
    const sent = action.mutateAsync({
      kind: 'payment',
      // Всё в долг — денег не было: способ не отправляем (сервер его и не спросит)
      body: nothingNow ? { amountSom: 0, chargeSom: discount ? undefined : costNum, dueOn: due || undefined, ...withDiscount }
        : { amountSom: amount, method, chargeSom: charge, dueOn: !whole && due ? due : undefined, parts, ...withDiscount,
          otherDebtsSom: othersNow || undefined, via },
    })
    // «Оплата принята» — только когда деньги приняли впервые: не «Изменить», не «всё в долг» и не счёт, закрытый скидкой.
    // Сколько легло на приём — из ответа сервера; ошибку покажет сама форма (action.error)
    const firstPay = a.paidSom == null && !nothingNow
    sent.then((updated) => {
      const here = updated.paidSom ?? 0
      if (firstPay && here + othersNow > 0) {
        onPaid?.({ id: updated.id, paidSom: here, amountSom: here + othersNow, othersSom: othersNow, via,
          parts: parts ?? [{ method, amountSom: here + othersNow }] })
      }
      onSaved(updated)
    }, () => undefined)
  }
  const unmark = async () => {
    if (!await ask(`Снять отметку оплаты ${somText(a.paidSom ?? 0)}? Сумма пропадёт из «Кассы» и отчёта.`)) return
    action.mutate({ kind: 'payment', body: { method: a.paymentMethod ?? 'CASH' } })
  }
  const bill = () => {
    setProblem('')
    if (priceNum == null || priceNum < 1) {
      setProblem('Впишите, сколько вышло за приём')
      return
    }
    // На кассу — цена без скидки: скидку даёт тот, кто принимает оплату
    action.mutate({ kind: 'bill', body: { chargeSom: priceNum } }, { onSuccess: onSaved })
  }

  const error = problem || fieldError(action.error)
  const cashierButton = toCashier && (
    <button type="button" className={billOnly ? 'btn primary' : 'btn'} disabled={action.isPending} onClick={bill}>
      {mustSendToCashier(me) ? 'Передать на кассу' : 'На кассу — оплатит в регистратуре'}
    </button>
  )
  const cancel = onCancel && <button type="button" className="link" onClick={onCancel}>Отмена</button>
  const costField = (title: string) => (
    <label className="field"><span>{title}</span>
      <input type="number" min={0} inputMode="numeric" placeholder="Сумма, сом" aria-label="Сумма, сом"
        value={cost} onChange={(e) => setCost(e.target.value)} />
    </label>
  )

  if (billOnly) {
    return (
      <form className="pay-form" aria-label="Сумма на кассу" onSubmit={(e) => { e.preventDefault(); bill() }}>
        {costField('Сколько вышло за приём, сом')}
        <PriceChips onPick={pick} />
        {error && <p className="error" role="alert">{error}</p>}
        {cashierButton}
        {cancel}
      </form>
    )
  }
  const waiting = a.paidSom == null && a.chargeSom != null
  return (
    <>
    {/* Пациент в семье с авансом или долгами родных — «Аванс семьи · Долг семьи» и действия в одно нажатие (вне формы:
        «Оплатить за всю семью» — своя форма) */}
    {a.patient?.id != null && <FamilyPayLine patientId={a.patient.id} me={me} enabled={a.status === 'DONE'} ownDebt={a.debtSom + otherSom}
      onFromAdvance={advance > 0 ? () => setHow('ADVANCE') : undefined} />}
    <form className="pay-form" aria-label="Оплата" onSubmit={(e) => { e.preventDefault(); save() }}>
      {waiting && <p className="payment-done">К оплате на кассе: {somText(a.chargeSom!)}</p>}
      {/* Сумма и способ подставлены заранее — без этой строки казалось, что оплата уже отмечена */}
      <p className="pay-unsaved" role="note">Оплата ещё не сохранена — проверьте сумму и нажмите кнопку «Сохранить» ниже</p>
      <div className="pay-step">
        <span className="pay-step-n" aria-hidden="true">1</span>
        <div className="pay-step-body">
          <LinesSum a={a} cost={priceNum} onUse={(sum) => setCost(String(sum))} />
          {costField(discount ? 'Цена приёма до скидки, сом' : 'Стоимость приёма, сом')}
          <PriceChips onPick={pick} />
          {/* Есть «Приведи друга» — сравнение всех скидок одной строкой ниже (NoStackNote), у подарка — без своей */}
          {birthday.offers.length > 0 && policy.data && <BirthdayGiftNote offers={birthday.offers} tag={referral.hints.length ? null : offer && tagDraft(offer)}
            tagName={offer?.tag.name} price={priceNum} policy={policy.data} discount={discount} onChange={setDiscount} />}
          {policy.data && referral.hints.map((h) => <ReferralNote key={h.key} hint={h} price={priceNum} policy={policy.data}
            discount={discount} onChange={setDiscount} />)}
          {policy.data && referral.hints.length > 0 && <NoStackNote candidates={candidates} price={priceNum} policy={policy.data} />}
          {offer && policy.data && <TagDiscountNote offer={offer} fits={offerFits} canGive={Boolean(policy.data.canGive)}
            max={policy.data.myMaxPercent} discount={discount} onApply={() => setDiscount(tagDraft(offer))} />}
          <GiftNote gifts={gifts} spentHere={giftHere} max={giftMax} discount={discount} onChange={setDiscount} />
          {cashback.data && <BonusNote account={cashback.data} price={priceNum} spentHere={bonusHere} discount={discount} onChange={setDiscount} />}
          {/* Подставленная по метке — без фокуса в поле: на телефоне не выскочит клавиатура; бонусы и сертификат — своей строкой выше */}
          {!givenByClinic(discount?.reason) && <DiscountField price={priceNum} value={discount} onChange={setDiscount} policy={policy.data} approvedSom={approvedSom}
            autoFocus={!(offer && sameDiscount(discount, offer)) && !birthday.offers.some((o) => sameDraft(discount, o.draft))
              && !referral.hints.some((h) => sameDraft(discount, h.draft))} />}
          <DiscountApproval appointmentId={a.id} price={priceNum} policy={policy.data} discount={discount}
            onUse={(som) => setDiscount({ kind: 'som', value: String(som), reason: '', comment: '' })} />
          <PromoField a={a} me={me} onDiscount={(percent) => {
            // Код со скидкой в процентах — подставим её, если скидку ещё не вписали (решает сотрудник: можно убрать)
            if (!discount && policy.data?.canGive) setDiscount({ kind: 'percent', value: String(percent), reason: 'PROMO', comment: '' })
          }} />
        </div>
      </div>

      {!covered && <div className="pay-step">
        <span className="pay-step-n" aria-hidden="true">2</span>
        <div className="pay-step-body">
          <span className="pay-step-title">Сколько заплатил</span>
          {reportedSom != null && costNum != null && reportedSom !== costNum && (
            <p className="tone-wait small pay-reported-sum" role="note">Пациент сообщил, что перевёл {somText(reportedSom)}, а приём стоит {somText(costNum)}.
              {' '}Проверьте в банке, сколько пришло.</p>
          )}
          <div className="segments" role="group" aria-label="Сколько заплатил">
            <button type="button" aria-pressed={whole} onClick={() => setWhole(true)}>
              Всё сразу{costNum ? ` · ${somText(costNum)}` : ''}</button>
            <button type="button" aria-pressed={!whole} onClick={() => setWhole(false)}>Часть, остальное потом</button>
          </div>
          {othersOffered && (
            <div className="pay-other-debt" role="note">
              <p>Ещё долг по другим визитам: <b className="num">{somText(otherSom)}</b></p>
              <button type="button" className="chip" aria-pressed={withOthers} onClick={() => setWithOthers(!withOthers)}>
                {withOthers ? '✓ ' : '＋ '}Принять и его · <span className="num">{somText(otherSom)}</span></button>
              {withOthers && costNum != null && (
                <p className="pay-spread hint small" aria-label="Куда ляжет">
                  {spreadText(spreadPlan(costNum + otherSom, costNum, others))}</p>
              )}
            </div>
          )}
          {!whole && (
            <div className="payment-part">
              <label className="field"><span>Заплатил сейчас, сом</span>
                <input type="number" min={0} inputMode="numeric" value={paidNow} onChange={(e) => setPaidNow(e.target.value)} /></label>
              {!nothingNow && (
                <button type="button" className="link" onClick={() => setPaidNow('0')}>Сейчас ничего — всё в долг</button>
              )}
              {rest != null && rest > 0 && <p className="pay-rest">Остальное потом: <b className="num">{somText(rest)}</b> — станет долгом пациента</p>}
              <label className="field"><span>Доплатит до (можно не указывать)</span>
                <DateInput min={todayIn()} value={due} onChange={(e) => setDue(e.target.value)} /></label>
            </div>
          )}
        </div>
      </div>}

      {!nothingNow && !covered && <div className="pay-step">
        <span className="pay-step-n" aria-hidden="true">3</span>
        <div className="pay-step-body">
          <span className="pay-step-title">Чем заплатил</span>
          <div className="segments wrap" role="group" aria-label="Как заплатили">
            {how3.map(([code, name]) => (
              <button key={code} type="button" aria-pressed={how === code} onClick={() => setHow(code)}>{name}</button>
            ))}
          </div>
          {a.patient?.id != null && seesAdvance(me) && (redeeming
            ? <GiftRedeemForm patientId={a.patient.id} onDone={() => setRedeeming(false)}
                onRedeemed={(free) => (free ? setDiscount(giftDraft()) : setHow('ADVANCE'))} />
            : <button type="button" className="link" onClick={() => setRedeeming(true)}>🎁 Есть сертификат</button>)}
          {how === 'SPLIT' && (
            <div className="payment-split">
              {splitMethods.map(([m]) => (
                <label key={m} className="field"><span>{m === 'ADVANCE' ? `${SPLIT_LABEL[m]} (есть ${somText(advance)})` : SPLIT_LABEL[m]}</span>
                  <input type="number" min={0} inputMode="numeric" placeholder="0" value={split[m]}
                    onChange={(e) => setSplit({ ...split, [m]: e.target.value })} /></label>
              ))}
              {paid != null && (
                <p className={splitSum === paid ? 'tone-ok' : 'hint'}>
                  {splitSum === paid ? `✓ Сходится: ${somText(paid)}` : `Распределено ${somText(splitSum)} из ${somText(paid)}`}</p>
              )}
            </div>
          )}
        </div>
      </div>}

      {error && <p className="error" role="alert">{error}</p>}
      <button type="submit" className="btn primary" disabled={action.isPending}>
        {nothingNow ? `Сохранить — всё в долг${costNum ? ` · ${somText(costNum)}` : ''}`
          : `${waiting || othersNow ? 'Принять оплату' : 'Сохранить оплату'}${paid ? ` · ${somText(paid + othersNow)}` : ''}`}</button>
      {cashierButton && <p className="hint small">Пациент платит в регистратуре? Впишите стоимость и передайте на кассу:</p>}
      {cashierButton}
      {a.paidSom != null && <button type="button" className="link danger-link" disabled={action.isPending} onClick={unmark}>Снять отметку оплаты</button>}
      {cancel}
    </form>
    </>
  )
}

/** Скидка по метке — в черновик формы: процент, причина и комментарий «Метка «Друг»». */
function tagDraft(offer: TagDiscount): DiscountDraft {
  return { kind: 'percent', value: String(offer.percent), reason: offer.reason, comment: offer.comment }
}

/** В форме — та самая скидка по метке (процент и причина). */
function sameDiscount(d: DiscountDraft | null, offer: TagDiscount): boolean {
  return d?.kind === 'percent' && d.value === String(offer.percent) && d.reason === offer.reason
}

/**
 * Строка над скидкой: «🏷 Скидка по метке «Друг» — 10 %», пока в форме она и стоит; убрали — «Скидка по метке … · Подставить»;
 * давать скидку нельзя или предел меньше — только подсказка, решает руководитель.
 */
function TagDiscountNote({ offer, fits, canGive, max, discount, onApply }: {
  offer: TagDiscount; fits: boolean; canGive: boolean; max?: number; discount: DiscountDraft | null; onApply: () => void
}) {
  const what = `Скидка по метке «${offer.tag.name}» — ${offer.percent} %`
  if (!fits) {
    const why = !canGive ? 'скидку даёт руководитель' : `больше вашего предела (${max} %) — решает руководитель`
    return <p className="pay-tag-note muted" role="note">🏷 {what}: {why}</p>
  }
  if (sameDiscount(discount, offer)) return <p className="pay-tag-note" role="note">🏷 {what}</p>
  if (discount) return null
  return (
    <p className="pay-tag-note muted" role="note">🏷 {what} · <button type="button" className="link" onClick={onApply}>Подставить</button></p>
  )
}

/**
 * Доплата долга: сумма (под полем — «Весь долг» и «Половина») и способ. Есть долг и по другим визитам пациента
 * (2026-12-10) — строка «Ещё долг по другим визитам», «Весь долг» — за все визиты, а сумма больше долга приёма сама
 * раскладывается: этот приём, дальше старые (подсказка «2 000 — этот приём · 3 000 — приём 12 нояб»). Долги — только те,
 * что сервер отдал сотруднику (врачу — свои), их он и может принять.
 */
function ExtraForm({ a, me, initialMethod, reportedSom, onPaid, onCancel }: {
  a: Appointment; me: Me; initialMethod?: Method; reportedSom?: number; onPaid?: (note: PaidNote) => void; onCancel: () => void
}) {
  const action = useAppointmentAction(a)
  const { advance } = useAdvanceFor(a, me, 0)
  const debts = usePatientDebts(a.patient?.id, seesPatientDebts(me))
  const others = otherDebts(debts.data, a.id)
  const otherSom = others.reduce((sum, d) => sum + d.debtSom, 0)
  const total = a.debtSom + otherSom
  // Пациент сообщил о переводе меньше долга — его сумма, а не весь долг
  const [amount, setAmount] = useFollowing(String(Math.min(reportedSom ?? a.debtSom, a.debtSom)))
  const [problem, setProblem] = useState('')
  // Прошлый платёж был с аванса, а он кончился — по умолчанию наличные
  const [choice, setMethod] = useState<Method | Mkassa>(initialMethod ?? (a.paymentMethod && a.paymentMethod !== 'ADVANCE' ? a.paymentMethod : 'CASH'))
  const mkassa = Boolean(useClinicBank().data?.mkassa)
  const method: Method = isMkassa(choice) ? mkassaMethod(choice) : choice
  const via = isMkassa(choice) ? 'MKASSA' as const : undefined
  const sum = amount === '' ? null : Number(amount)
  const spreads = sum != null && sum > a.debtSom && otherSom > 0
  const [redeeming, setRedeeming] = useState(false)
  const [giftSaved, setGiftSaved] = useState(false)
  return (
    <form className="pay-form" aria-label="Доплата" onSubmit={(e) => {
      e.preventDefault()
      setProblem('')
      if (sum != null && sum > total) {
        setProblem(otherSom > 0 ? `Больше всего долга: ${somText(total)}` : `Больше долга: осталось ${somText(a.debtSom)}`)
        return
      }
      const before = a.paidSom ?? 0
      const sent = spreads && a.patient ? action.mutateAsync({ kind: 'payDebts', patientId: a.patient.id, body: { amountSom: sum, method } })
        : action.mutateAsync({ kind: 'extra', body: { amountSom: sum ?? undefined, method, via } })
      // «Оплата принята»: на этот приём легло столько, на сколько выросла его оплата (ответ сервера); остальное — другим визитам
      sent.then((updated) => {
        const here = Math.max((updated.paidSom ?? 0) - before, 0)
        const all = spreads ? Math.max(sum, here) : here
        if (all > 0) onPaid?.({ id: updated.id, paidSom: updated.paidSom ?? 0, amountSom: all, othersSom: all - here,
          via: spreads ? undefined : via, parts: [{ method, amountSom: all }] })
      }, () => undefined)
    }}>
      <label className="field"><span>Доплата (долг {somText(a.debtSom)})</span>
        <input type="number" min={1} inputMode="numeric" aria-label="Доплата, сом" autoFocus
          value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      {otherSom > 0 && <p className="pay-other-debt" role="note">Ещё долг по другим визитам: <b className="num">{somText(otherSom)}</b></p>}
      <DebtSumChips debt={a.debtSom} total={total} value={amount} onPick={setAmount} />
      {spreads && <p className="pay-spread hint small" aria-label="Куда ляжет">{spreadText(spreadPlan(sum, a.debtSom, others))}</p>}
      {/* За несколько визитов сразу через MKassa не отметить: показываем обычный способ, которым и запишется */}
      <MethodButtons value={spreads ? method : choice} onChange={setMethod} advance={advance} mkassa={mkassa && !spreads} />
      {/* Долг — тоже сертификатом (V465): код → сумма в аванс → «С аванса» */}
      {a.patient?.id != null && seesAdvance(me) && (redeeming
        ? <GiftRedeemForm patientId={a.patient.id} onDone={() => setRedeeming(false)}
            onRedeemed={(free) => (free ? setGiftSaved(true) : setMethod('ADVANCE'))} />
        : <button type="button" className="link" onClick={() => setRedeeming(true)}>🎁 Есть сертификат</button>)}
      {/* Бесплатный сертификат — скидка в счёте, а не деньги: долгом его не закрыть */}
      {giftSaved && <p className="pay-tag-note" role="status">🎁 Сертификат клиники записан за пациентом — вычтется из счёта за следующий приём.
        Чтобы вычесть из этого, вернитесь и измените оплату.</p>}
      {(problem || action.error) && <p className="error" role="alert">{problem || fieldError(action.error)}</p>}
      <button type="submit" className="btn primary" disabled={action.isPending}>
        {spreads ? `Принять ${somText(sum)}` : 'Сохранить доплату'}</button>
      <button type="button" className="link" onClick={onCancel}>Отмена</button>
    </form>
  )
}

/** После предоплаты: сколько стоил приём — остаток станет долгом, дальше «Принять доплату». */
function RestForm({ a, onCancel }: { a: Appointment; onCancel: () => void }) {
  const action = useAppointmentAction(a)
  const [cost, setCost] = useFollowing(String(a.servicesTotalSom ?? a.servicePriceSom ?? ''))
  return (
    <form className="pay-form" aria-label="Стоимость приёма" onSubmit={(e) => {
      e.preventDefault()
      action.mutate({ kind: 'charge', body: { chargeSom: Number(cost) || undefined } })
    }}>
      <label className="field"><span>Сколько стоил приём, сом (предоплата {somText(a.paidSom ?? 0)} уже есть)</span>
        <input type="number" min={a.paidSom} inputMode="numeric" autoFocus value={cost} onChange={(e) => setCost(e.target.value)} /></label>
      {action.error && <p className="error" role="alert">{fieldError(action.error)}</p>}
      <button type="submit" className="btn primary" disabled={action.isPending}>Дальше — остаток</button>
      <button type="button" className="link" onClick={onCancel}>Отмена</button>
    </form>
  )
}

/**
 * Сколько можно вернуть (V366): пришедшее деньгами (без «С аванса» — его снимают отметкой) минус уже возвращённое и не
 * больше оплаты. Сервер проверяет то же.
 */
function refundableOf(entries: Entry[], a: Appointment): number {
  const money = entries.filter((e) => e.method !== 'ADVANCE').reduce((sum, e) => sum + e.amountSom, 0)
  return Math.max(0, Math.min(money - (a.refundedSom ?? 0), a.paidSom ?? 0))
}

/** Возвраты денег за приём: «↩ 12.12 — вернули 4 000 сом, наличные · Отказался от коронки». */
function Refunds({ a }: { a: Appointment }) {
  const refunds = useQuery({
    queryKey: ['refunds', a.id, a.refundedSom],
    queryFn: () => unwrap(api.GET('/api/appointments/{id}/refunds', { params: { path: { id: a.id } } })),
  })
  const list = refunds.data ?? []
  if (list.length === 0) return <p className="hint small payment-refund">↩ Вернули {somText(a.refundedSom ?? 0)}</p>
  return (
    <ul className="hint small payment-refund" aria-label="Возвраты">
      {list.map((r) => (
        <li key={r.id}>↩ {r.at ? shortDate(r.at) : ''} — вернули {somText(r.amountSom)}, {methodName(r.method)} · {r.reason}{r.by ? ` · ${r.by}` : ''}</li>
      ))}
    </ul>
  )
}

/**
 * «Вернуть деньги» (V366, руководитель): сумма, как вернули, причина. Оплата и стоимость приёма станут меньше (долг тот же),
 * выручка и процент врача — тоже; расход — в «Кассе дня» сегодня.
 */
function RefundForm({ a, refundable, onCancel }: { a: Appointment; refundable: number; onCancel: () => void }) {
  const action = useAppointmentAction(a)
  const [amount, setAmount] = useState(String(refundable))
  const [method, setMethod] = useState<Method>(a.paymentMethod && a.paymentMethod !== 'ADVANCE' ? a.paymentMethod : 'CASH')
  const [reason, setReason] = useState('')
  return (
    <form className="pay-form" aria-label="Вернуть деньги" onSubmit={async (e) => {
      e.preventDefault()
      const som = Number(amount)
      if (!(await ask(`Вернуть пациенту ${somText(som)}? Оплата и выручка приёма станут меньше на эту сумму.`))) return
      action.mutate({ kind: 'refund', body: { amountSom: amount === '' ? undefined : som, method, reason: reason.trim() } })
    }}>
      <label className="field"><span>Сколько вернуть (можно до {somText(refundable)})</span>
        <input type="number" min={1} max={refundable} inputMode="numeric" aria-label="Сумма возврата, сом" autoFocus
          value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      <MethodButtons value={method} onChange={(m) => { if (!isMkassa(m)) setMethod(m) }} label="Как вернули" />
      <label className="field"><span>Причина</span>
        <input type="text" maxLength={200} required placeholder="Отказался от коронки" value={reason}
          onChange={(e) => setReason(e.target.value)} /></label>
      {action.error && <p className="error" role="alert">{fieldError(action.error)}</p>}
      <button type="submit" className="btn primary" disabled={action.isPending || reason.trim() === '' || !(Number(amount) > 0)}>Вернуть деньги</button>
      <button type="button" className="link" onClick={onCancel}>Отмена</button>
    </form>
  )
}
