import { useQuery } from '@tanstack/react-query'
import { useContext } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { seesAllMoney } from '../lib/roles'
import { somText, todayIn } from '../lib/time'
import { NavContext } from '../layout/useSection'
import { OneBanner, TodayBar, TodaySummary, TodayTop, type FeatureBanner, type TodayCard, type TodayStat } from '../layout/TodayTop'

type Me = Schemas['BookingViewsMe']
type Debt = Schemas['PaymentQueryDebt']

/** Ключ «Не сейчас» у подсказки о бонусах в «Настройках» (settings/BonusesPrompt.tsx): скрыли там — не зовём и здесь. */
const BONUS_KEY = 'tish.bonuses-prompt.dismissed'

/**
 * Верх «Касса → Деньги» (2026-12-10, по образцу «Моей связи» в банковском приложении): сводка — сегодня в кассе, цель месяца
 * полосой, долги; под ней — дела одним нажатием («К оплате у стойки», «Должники → Напомнить») и один баннер настройки,
 * которой в клинике ещё нет (QR банка, цель месяца, бонусы). Только тем, кто видит деньги (`money` в CashPage), суммы и
 * права — сервер: врач видит свою кассу, прогноз и настройки клиники — руководитель, видящий всех.
 *
 * Сигнала «расходы за сегодня не внесены» нет: в обычный день расходов может и не быть — карточка горела бы зря.
 */
export function CashToday({ me, doctorId, atDesk, debts, onToPay }: {
  me: Me
  /** Чья касса выбрана (null — вся клиника) — та же, что у сумм ниже */
  doctorId: number | null
  /** «К оплате на кассе» (null — этой роли не показываем) */
  atDesk: Debt[] | null
  debts: Debt[] | undefined
  /** Нажали «К оплате у стойки» — прокрутить к списку ниже */
  onToPay: () => void
}) {
  const nav = useContext(NavContext)
  const admin = seesAllMoney(me)
  const today = todayIn()
  const doctorQuery = doctorId == null ? {} : { doctorId }
  const day = useQuery({
    queryKey: ['revenue', today, today, doctorId],
    queryFn: () => unwrap(api.GET('/api/appointments/revenue', { params: { query: { from: today, to: today, ...doctorQuery } } })),
  })
  // Прогноз и цель месяца — по всей клинике; одного врача в фильтре — без цели (как плитки «Аналитики»)
  const month = useQuery({
    queryKey: ['appointments', 'month-forecast'],
    queryFn: () => unwrap(api.GET('/api/appointments/month-forecast')),
    retry: false,
    enabled: admin,
  })
  const qr = useQuery({ queryKey: ['clinic-bank-qr'], queryFn: () => unwrap(api.GET('/api/clinic/bank-qr')), retry: false, enabled: admin })
  const bonus = useQuery({ queryKey: ['cashback-settings'], queryFn: () => unwrap(api.GET('/api/clinic/cashback')), retry: false, enabled: admin })

  const f = admin && doctorId == null ? month.data : undefined
  const debtSum = (debts ?? []).reduce((s, d) => s + d.debtSom, 0)
  const debtors = new Set((debts ?? []).map((d) => d.patientId ?? d.patient)).size

  const stats: TodayStat[] = []
  if (day.data) stats.push({ label: 'сегодня в кассе', value: somText(day.data.cash?.totalSom ?? 0) })
  if (debts) stats.push({ label: 'долги пациентов', value: somText(debtSum), tone: debtSum > 0 ? 'bad' : undefined })
  const goal = f?.goalSom
  const summary = stats.length > 0 && (
    <TodaySummary title="Касса сегодня" stats={stats}>
      {goal != null && goal > 0 && (
        <TodayBar label="Цель месяца" percent={(f!.soFarSom / goal) * 100} text={`Цель месяца: ${Math.round((f!.soFarSom / goal) * 100)}%`}
          note={<><b className="num">{somText(f!.soFarSom)}</b> из {somText(goal)}</>} />
      )}
    </TodaySummary>
  )

  const visible = new Set((nav?.subs('cash') ?? []).map((s) => s.key))
  const cards: TodayCard[] = []
  if (atDesk && atDesk.length > 0) {
    cards.push({ key: 'to-pay', icon: '🧾', count: atDesk.length, loud: true,
      text: 'ждут оплаты у стойки', action: 'Принять', onClick: onToPay })
  }
  if (debtors > 0 && visible.has('debtors')) {
    cards.push({ key: 'debtors', icon: '💸', count: debtors, text: 'должников ждут напоминания', action: 'Напомнить',
      onClick: () => nav?.go('cash', 'debtors') })
  }

  // Один баннер за раз, по пользе: деньги проще принять → цель → бонусы. Только руководителю: настраивает он
  const banners: FeatureBanner[] = []
  if (qr.data && !qr.data.link) {
    banners.push({ id: 'bank-qr', icon: '📱', title: 'QR на оплату с суммой',
      text: 'Пациент оплатит по QR — сумма приёма уже вписана.', href: '#/clinic/about/payment', cta: 'Добавить QR' })
  }
  if (f && f.goalSom == null && f.newPatientsGoal == null) {
    banners.push({ id: 'goal', icon: '🎯', title: 'Цель месяца',
      text: 'Будет видно, успевает ли клиника за месяц.', href: '#/cash/analytics', cta: 'Поставить цель' })
  }
  if (bonus.data && !bonus.data.enabled) {
    banners.push({ id: 'bonus', storageKey: BONUS_KEY, icon: '🎁', title: 'Бонусы пациентам',
      text: 'Бонусы с оплаты — на следующий визит: пациенты возвращаются.', href: '#/settings/attract/cashback', cta: 'Включить' })
  }

  return <TodayTop label="Касса сегодня" summary={summary || undefined} cards={cards}
    banner={banners.length > 0 ? <OneBanner banners={banners} /> : undefined} />
}
