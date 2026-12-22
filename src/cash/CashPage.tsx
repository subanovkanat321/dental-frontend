import { useQueries, useQuery } from '@tanstack/react-query'
import { useCallback, useState } from 'react'

import { canShareExpenses, seesToPay, seesAllMoney, takesAdvance } from '../lib/roles'
import { ExpenseDialog } from './ExpenseDialog'
import { EarningsTab } from '../earnings/EarningsTab'
import { api, unwrap, type Schemas } from '../api/client'
import { changeOf, datesText, periodText, previousRange } from '../lib/compare'
import { addDays, dateOf, periodOf, shortDate, somText, todayIn } from '../lib/time'
import { OpenedAppointment } from '../schedule/OpenedAppointment'
import { AnalyticsTab } from './Analytics'
import { MonthReportTab } from './MonthReport'
import { SalaryTab } from './SalaryTab'
import { ExpensesTab, ReportTab } from './MoreTabs'
import { PaymentsTable } from './PaymentsTable'
import { CashEntries } from './CashEntries'
import { CashDayTab } from './CashDayTab'
import { MkassaStatement } from './MkassaStatement'
import { useClinicBank } from '../lib/bank'
import { CashToday } from './CashToday'
import { GiftCertificatesTab } from './GiftCertificates'
import { SortTh } from '../layout/SortTh'
import { useSort } from '../lib/useSort'
import { HeadSlotProvider, HeadTools, PageHead } from '../layout/PageHead'
import { useHeadSlot } from '../layout/headSlot'
import { EmptyState } from '../layout/EmptyState'
import { DateInput } from '../layout/DateInput'
import { DoctorFilter } from '../layout/DoctorFilter'
import { doctorOptions } from '../layout/doctorOptions'
import { DebtorsTab } from './DebtorsTab'
import { InstallmentsDue } from './InstallmentsDue'
import { Loading } from '../layout/Loading'
import { HelpHint } from '../help/HelpHint'
import { SectionTitle } from '../layout/section'
import { useSection } from '../layout/useSection'
import { rowOpen } from '../lib/rowClick'

type Me = Schemas['BookingViewsMe']
type Debt = Schemas['PaymentQueryDebt']

/** Месяцы периода 'YYYY-MM' — не больше 12 (отчёт сервер отдаёт помесячно). */
function monthsOf(from: string, to: string): string[] {
  const out: string[] = []
  let m = from.slice(0, 7)
  while (m <= to.slice(0, 7) && out.length < 12) {
    out.push(m)
    const [y, mm] = m.split('-').map(Number)
    m = mm === 12 ? `${y! + 1}-01` : `${y}-${String(mm! + 1).padStart(2, '0')}`
  }
  return out
}

const METHODS: Record<string, string> = { CASH: 'Наличные', TRANSFER: 'Перевод', CARD: 'Карта', ADVANCE: 'С аванса' }

type Period = 'day' | 'week' | 'month' | 'custom'
type Tab = 'money' | 'day' | 'earnings' | 'analytics' | 'expenses' | 'debtors' | 'gifts' | 'salary' | 'report' | 'month'


/**
 * «Касса»: за период рядом две суммы — касса (деньги, полученные в эти дни, по дате платежа) и
 * выручка (по дню приёма; до 2026-12-06 подписана «По приёмам») — словарь денег: «Помощь → Касса → Слова о деньгах»; (оплачено за состоявшиеся приёмы периода), по способам и по дням, «К оплате на кассе» и долги — таблицами.
 * Нажать на строку — карточка приёма справа с оплатой, как в «Расписании». Права — как на
 * сервере: всю клинику видит админ (если врачи не независимы), врач — свою; «К оплате» —
 * регистратура и клиники с регистратурой.
 */
export function CashPage({ me, onOpenPatient, initialMonth }: {
  me: Me
  onOpenPatient?: (patientId: number) => void
  /** «📊 Открыть отчёт» из бота (?screen=month-report&month=2026-11) — месяц «Отчёта за месяц» */
  initialMonth?: string
}) {
  const seesAll = seesAllMoney(me)
  const doctors = (me.doctors ?? []).filter((d) => d.active !== false)
  // Чья касса: админ выбирает (пусто — вся клиника), врач — всегда своя
  const [doctorId, setDoctorId] = useState<number | null>(seesAll ? null : me.doctorId ?? null)
  const money = seesAll || me.doctorId != null
  // «Ждут оплаты на кассе»: «независимому» админу без своего кресла сервер его не отдаст (403)
  const toPayShown = seesToPay(me)

  // Подраздел (бывшие вкладки) — в меню слева, адрес #/cash/<подраздел>; права — layout/nav.ts
  // («Мой заработок» — только у врача со своим креслом). Без денег — один экран «К оплате»
  const { sub, subTitle } = useSection('cash', me)
  const tab = (sub ?? 'money') as Tab
  const [period, setPeriod] = useState<Period>('month')
  const [custom, setCustom] = useState(periodOf('month'))
  // «День» — любой день: по умолчанию сегодня, можно выбрать вчера или любую дату
  const [day, setDay] = useState(todayIn())
  const range = period === 'custom' ? custom : period === 'day' ? { from: day, to: day } : periodOf(period)
  const prev = previousRange(period, range)
  const [opened, setOpened] = useState<number | null>(null)
  const close = useCallback(() => setOpened(null), [setOpened])

  const doctorQuery = doctorId == null ? {} : { doctorId }
  const revenue = useQuery({
    queryKey: ['revenue', range.from, range.to, doctorId],
    queryFn: () => unwrap(api.GET('/api/appointments/revenue', { params: { query: { ...range, ...doctorQuery } } })),
    enabled: money && range.from <= range.to,
  })
  // С чем сравнить: тот же день прошлой недели, прошлая неделя, те же числа прошлого месяца
  const before = useQuery({
    queryKey: ['revenue', prev.from, prev.to, doctorId],
    queryFn: () => unwrap(api.GET('/api/appointments/revenue', { params: { query: { from: prev.from, to: prev.to, ...doctorQuery } } })),
    enabled: money && tab === 'money' && range.from <= range.to,
  })
  const debts = useQuery({
    queryKey: ['debts', 'cash', doctorId],
    queryFn: () => unwrap(api.GET('/api/appointments/debts', { params: { query: doctorQuery } })),
    enabled: money,
  })
  const toPay = useQuery({
    queryKey: ['to-pay'],
    queryFn: () => unwrap(api.GET('/api/appointments/to-pay')),
    enabled: toPayShown,
  })
  // Сервер делит сам (DebtRule бэкенда): «к оплате» — приёмы сегодня, пациент у стойки; переданные на кассу в прошлые дни
  // без оплаты — уже долг («Долги», «Должники», пометка unpaidAtDesk). Списки не пересекаются, итоги не задваиваются
  const atDesk = toPay.data ?? []
  const debtRows = debts.data
  const missedCount = (debtRows ?? []).filter((d) => d.unpaidAtDesk).length
  // Регистратура «Должников» не видит — «Не оплатили в день приёма» ей отдельным списком (те же строки долгов)
  const unpaidAtDesk = useQuery({
    queryKey: ['debts', 'unpaid-at-desk'],
    queryFn: () => unwrap(api.GET('/api/appointments/unpaid-at-desk')),
    enabled: !money && toPayShown,
  })
  const missed = unpaidAtDesk.data ?? []

  // Приёмы с оплатой за период — новые сверху. Отчёт сервер отдаёт по месяцам: берём месяцы периода
  const months = monthsOf(range.from, range.to)
  const reports = useQueries({
    queries: months.map((month) => ({
      queryKey: ['report', month, doctorId],
      queryFn: () => unwrap(api.GET('/api/appointments/report', { params: { query: { month, ...doctorQuery } } })),
      enabled: money && tab === 'money',
    })),
  })
  const payments = reports.flatMap((q) => q.data ?? [])
    .filter((x) => x.startAt && dateOf(x.startAt) >= range.from && dateOf(x.startAt) <= range.to)
    .filter((x) => x.paidSom != null || (x.debtSom ?? 0) > 0)

  // Расходы за тот же период — приход, расход и итог рядом; «＋ Расход» — окном, не уходя из кассы
  const [adding, setAdding] = useState(false)
  const spent = useQuery({
    queryKey: ['expenses', 'period', range.from, range.to, doctorId],
    queryFn: () => unwrap(api.GET('/api/expenses', { params: { query: { ...range, ...doctorQuery } } })),
    enabled: money && tab === 'money' && range.from <= range.to,
  })
  // Касса одного врача: его доля общих расходов (вся клиника — они уже в списке расходов)
  const shareOf = doctorId ?? (seesAll ? null : me.doctorId ?? null)
  const shared = useQuery({
    queryKey: ['expenses', 'shared', 'period', range.from, range.to],
    queryFn: () => unwrap(api.GET('/api/expenses/shared', { params: { query: range } })),
    enabled: money && tab === 'money' && shareOf != null && canShareExpenses(me) && range.from <= range.to,
  })
  const ownSpent = (spent.data ?? []).filter((x) => !(shareOf != null && x.splitKey)).reduce((sum, x) => sum + x.amountSom, 0)
  const shareSpent = shareOf == null ? 0 : (shared.data ?? [])
    .reduce((sum, x) => sum + (x.shares ?? []).filter((d) => d.doctorId === shareOf).reduce((a, d) => a + d.amountSom, 0), 0)
  const outSom = spent.data ? ownSpent + shareSpent : null

  // Врач видит только свою кассу — выбора нет; на месте «Вся клиника» — чья это касса, словами
  const ownName = seesAll ? null : (doctors.find((d) => d.id === me.doctorId)?.fullName ?? me.fullName ?? null)

  // «У нас MKassa» (V443): сверка с выпиской — руководителю и регистратуре в «Кассе дня»
  const mkassa = Boolean(useClinicBank(tab === 'day' && Boolean(me.admin || me.reception)).data?.mkassa)
  const [slot, setSlot] = useHeadSlot()
  const r = revenue.data
  const max = Math.max(1, ...(r?.days ?? []).map((d) => d.totalSom))

  return (
    <div className={opened ? 'schedule with-panel' : 'schedule'}>
      <HeadSlotProvider slot={slot}>
      <section className="schedule-main cash">
        <PageHead slotRef={setSlot} title={<SectionTitle page="cash" title="Касса" subTitle={subTitle} hint={<HelpHint hint="cash" />} />}>
          {/* «Мой заработок» и «Зарплата» от выбора врача не зависят — там выбора нет, а не пустой список в шапке; «Сертификаты» —
              общие на клинику (2026-12-18), выбор врача там ничего не менял */}
          {seesAll && doctors.length > 1 && tab !== 'earnings' && tab !== 'salary' && tab !== 'day' && tab !== 'month' && tab !== 'gifts' && (
            <DoctorFilter label="Чья касса" value={doctorId} onChange={setDoctorId} options={doctorOptions(doctors, { me })}
              all={{ label: 'Вся клиника', icon: '🏥' }} />
          )}
          {!seesAll && money && ownName && tab !== 'earnings' && tab !== 'salary' && tab !== 'gifts' && (
            <span className="own-cash" aria-label="Чья касса">🧑‍⚕️ {ownName} — ваша касса</span>
          )}
        </PageHead>

        {tab === 'day' && <CashDayTab me={me} />}
        {tab === 'day' && mkassa && (me.admin || me.reception) && <MkassaStatement />}
        {tab === 'earnings' && <EarningsTab me={me} />}
        {tab === 'analytics' && <AnalyticsTab me={me} doctorId={doctorId} seesAll={seesAll} onOpenPatient={onOpenPatient} />}
        {tab === 'expenses' && <ExpensesTab me={me} doctorId={doctorId} seesAll={seesAll} />}
        {/* «Платежи по рассрочке» — руководителю сверху «Должников» (число просрочивших — у пункта меню) */}
        {tab === 'debtors' && seesAll && <InstallmentsDue me={me} enabled onOpenPatient={onOpenPatient} />}
        {tab === 'debtors' && <DebtorsTab rows={debts.data} pending={debts.isPending} error={debts.error?.message} onOpen={setOpened}
          onOpenPatient={onOpenPatient} />}
        {tab === 'gifts' && takesAdvance(me) && <GiftCertificatesTab me={me} />}
        {tab === 'salary' && <SalaryTab seesAll={seesAll} independent={Boolean(me.clinic?.independentDoctors)} me={me} />}
        {tab === 'month' && seesAll && <MonthReportTab initialMonth={initialMonth} />}
        {tab === 'report' && <ReportTab doctorId={doctorId} doctors={me.doctors} onOpen={setOpened} active={opened} />}
        {tab === 'money' && <>

        {/* Сводка дня, дела и одна подсказка настройки — тем, кто видит деньги (CashToday) */}
        {money && <CashToday me={me} doctorId={doctorId} atDesk={toPayShown ? atDesk : null} debts={debts.data}
          onToPay={() => document.getElementById('cash-to-pay')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} />}

        {toPayShown && (
          <section className="card-block" id="cash-to-pay">
            <h2>К оплате на кассе {atDesk.length ? `· ${somText(atDesk.reduce((s, d) => s + d.chargeSom, 0))}` : ''}</h2>
            <p className="hint small cash-list-hint">Приём сегодня, пациент ещё у стойки — примите оплату. Не оплатили до конца дня — строка уйдёт в долги.</p>
            <DebtTable rows={atDesk} pending={toPay.isPending} error={toPay.error?.message} empty="Никто не ждёт оплаты"
              money="chargeSom" onOpen={setOpened} active={opened} label="К оплате на кассе" />
          </section>
        )}

        {money && (
          <section className="card-block" aria-label="Касса и выручка">
            {/* Период и его даты — в строку шапки «Кассы», не отдельными строками над карточкой */}
            <HeadTools>
              <button type="button" className="btn primary add-expense" onClick={() => setAdding(true)}>＋ Расход</button>
              <div className="segments" role="group" aria-label="Период">
                {([['day', 'День'], ['week', 'Неделя'], ['month', 'Месяц'], ['custom', 'Период']] as const).map(([key, title]) => (
                  <button key={key} type="button" aria-pressed={period === key} onClick={() => setPeriod(key)}>{title}</button>
                ))}
              </div>
              {period !== 'custom' && <span className="head-note" aria-label="Даты периода">{periodText(period, range, todayIn())}</span>}
            </HeadTools>
            {period === 'day' && (
              <div className="day-pick">
                <label className="field"><span>День</span>
                  <DateInput weekday value={day} max={todayIn()} onChange={(e) => e.target.value && setDay(e.target.value)} /></label>
                <div className="day-quick" role="group" aria-label="Быстро">
                  <button type="button" className="chip" aria-pressed={day === todayIn()} onClick={() => setDay(todayIn())}>Сегодня</button>
                  <button type="button" className="chip" aria-pressed={day === addDays(todayIn(), -1)} onClick={() => setDay(addDays(todayIn(), -1))}>Вчера</button>
                </div>
              </div>
            )}
            {period === 'custom' && (
              <div className="row dates">
                <label className="field"><span>С</span>
                  <DateInput value={custom.from} max={custom.to} onChange={(e) => e.target.value && setCustom({ ...custom, from: e.target.value })} />
                </label>
                <label className="field"><span>По</span>
                  <DateInput value={custom.to} min={custom.from} onChange={(e) => e.target.value && setCustom({ ...custom, to: e.target.value })} />
                </label>
              </div>
            )}
            {revenue.error && <p className="error">{revenue.error.message}</p>}
            {r && (
              <>
                <div className="money-pair">
                  <div className="money-cell">
                    <h3>Касса</h3>
                    <p className="total" aria-label="Касса за период">{somText(r.cash?.totalSom ?? 0)}</p>
                    <p className="hint small">Касса — деньги, полученные за период (по дню оплаты)</p>
                    <p className="hint">
                      Поступлений: {r.cash?.paymentsCount ?? 0}
                      {Object.entries(r.cash?.byMethod ?? {}).filter(([, v]) => v).map(([k, v]) => ` · ${METHODS[k] ?? k}: ${somText(v)}`).join('')}
                      {r.cash?.depositsSom ? ` · из них предоплаты: ${somText(r.cash.depositsSom)}` : ''}
                      {r.cash?.advancesSom ? ` · из них авансы: ${somText(r.cash.advancesSom)}` : ''}
                      {r.cash?.giftsSom ? ` · из них сертификаты: ${somText(r.cash.giftsSom)}` : ''}
                    </p>
                    {(r.cash?.refundsSom ?? 0) > 0 && (
                      <p className="hint" aria-label="Возвраты за период">
                        Возвращено пациентам: −{somText(r.cash!.refundsSom)} · чистыми <b className="num">{somText((r.cash?.totalSom ?? 0) - r.cash!.refundsSom)}</b>
                      </p>
                    )}
                    <CashEntries from={range.from} to={range.to} doctorId={doctorId} count={r.cash?.paymentsCount ?? 0}
                      onOpen={setOpened} onOpenPatient={onOpenPatient} active={opened} />
                  </div>
                  <div className="money-cell">
                    <h3>Выручка</h3>
                    <p className="total" aria-label="Выручка за период">{somText(r.totalSom)}</p>
                    <p className="hint small">Выручка — оплачено за состоявшиеся приёмы периода (по дню приёма). От неё считают процент врача и «Чистыми»</p>
                    <p className="hint">
                      Оплачено приёмов: {r.paidCount}
                      {/* Каждый приём — в одном счётчике: частичная оплата — «оплачен, из них с долгом», «всё в долг» — отдельно */}
                      {r.partialCount ? <span className="tone-wait"> · из них с долгом: <span className="nowrap">{r.partialCount} ({somText(r.partialDebtSom)})</span></span> : null}
                      {r.debtCount ? <span className="tone-wait"> · в долг: <span className="nowrap">{r.debtCount} ({somText(r.debtSom)})</span></span> : null}
                      {r.unpaidCount ? <span className="tone-wait"> · без оплаты: {r.unpaidCount}</span> : null}
                      {r.freeCount ? ` · бесплатно: ${r.freeCount}` : ''}
                      {r.prepaidCount ? ` · оплачено заранее: ${r.prepaidCount}` : ''}
                      {r.discountCount ? ` · со скидкой: ${r.discountCount} (${somText(r.discountSom)})` : ''}
                      {Object.entries(r.byMethod ?? {}).filter(([, v]) => v).map(([k, v]) => ` · ${METHODS[k] ?? k}: ${somText(v)}`).join('')}
                    </p>
                  </div>
                </div>
                {outSom != null && (() => {
                  const income = r.cash?.totalSom ?? 0
                  const left = income - outSom
                  return (
                    <div className="methods cash-flow" aria-label="Приход и расход за период">
                      <div>Касса<b>{somText(income)}</b></div>
                      <div>Расход<b>−{somText(outSom)}</b>
                        <span className="hint">{shareSpent > 0 ? `свои ${somText(ownSpent)} + доля общих ${somText(shareSpent)}` : 'записанные в «Расходы»'}</span></div>
                      <div className={left < 0 ? 'tone-bad' : 'tone-ok'}>Касса минус расходы<b aria-label="Итог за период">{left < 0 ? '−' : ''}{somText(Math.abs(left))}</b></div>
                    </div>
                  )
                })()}
                {(r.cash?.openingDebtsSom ?? 0) > 0 && (
                  <p className="hint small">Из кассы — погашенные долги из прежней программы: {somText(r.cash!.openingDebtsSom)}</p>
                )}
                {before.data && (() => {
                  const c = changeOf(r.totalSom, before.data.totalSom)
                  // Период включает сегодня — день ещё идёт, а сравниваем с полным: утром «▼ 80%»
                  // не тревога, поэтому без красного и с пометкой
                  const ongoing = range.to >= todayIn()
                  return (
                    <p className="compare" aria-label="Сравнение выручки">
                      Выручка: <b className={`tone-${ongoing && c.tone === 'bad' ? 'quiet' : c.tone}`}>{c.text}</b> {prev.label}
                      {ongoing && <span className="hint"> (сегодня ещё идёт)</span>}
                      <span className="hint"> ({datesText(prev)}) · было {somText(before.data.totalSom)}, оплат {before.data.paidCount}</span>
                    </p>
                  )
                })()}
                {(r.days?.length ?? 0) > 1 && (
                  <div className="bars" role="img" aria-label="Выручка по дням">
                    {r.days!.map((d) => (
                      <div key={d.date} className="bar" title={`${shortDate(`${d.date}T12:00:00Z`)}: ${somText(d.totalSom)}`}>
                        <span style={{ height: `${(d.totalSom / max) * 100}%` }} />
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {money && (
          <section className="card-block">
            <h2>Последние оплаты</h2>
            {reports.some((q) => q.isPending) ? <Loading />
              : <PaymentsTable rows={payments} doctors={me.doctors} label="Последние оплаты" onOpen={setOpened} active={opened} />}
          </section>
        )}

        {money && (
          <section className="card-block">
            <h2>Долги пациентов {debtRows?.length ? `· ${somText(debtRows.reduce((s, d) => s + d.debtSom, 0))}` : ''}</h2>
            <p className="hint small cash-list-hint">Всё неоплаченное, кроме сегодняшних «К оплате»: остаток после частичной оплаты, «в долг» и не оплаченное на кассе в прошлые дни.</p>
            {debtRows?.length ? (
              <p className="hint">
                Пациентов: {new Set(debtRows.map((d) => d.patientId ?? d.patient)).size}
                {missedCount > 0 && <span> · не оплатили на кассе: {missedCount}</span>}
                {debtRows.some((d) => d.dueOn && d.dueOn < todayIn()) && (
                  <span className="tone-bad"> · просрочено: {debtRows.filter((d) => d.dueOn && d.dueOn < todayIn()).length}</span>
                )}
              </p>
            ) : null}
            <DebtTable rows={debtRows} pending={debts.isPending} error={debts.error?.message} empty="Долгов нет"
              money="debtSom" onOpen={setOpened} active={opened} label="Долги пациентов" />
          </section>
        )}

        {/* Регистратура долгов не видит — прошлые «на кассу» без оплаты ей показываем отдельно, чтобы не потерялись */}
        {!money && toPayShown && missed.length > 0 && (
          <section className="card-block">
            <h2>Не оплатили в день приёма · {somText(missed.reduce((s, d) => s + d.debtSom, 0))}</h2>
            <p className="hint small cash-list-hint">Передали на кассу в прошлые дни, оплаты нет — пациент уже ушёл. Придёт — примите оплату в карточке приёма.</p>
            <DebtTable rows={missed} pending={false} empty="" money="debtSom" onOpen={setOpened} active={opened} label="Не оплатили в день приёма" />
          </section>
        )}

        {/* Регистратуре — на её экране «Кассы»: кто просрочил платёж по графику и у кого он на этой неделе */}
        {!money && me.reception && <InstallmentsDue me={me} enabled onOpenPatient={onOpenPatient} />}

        {/* Подарочные сертификаты (V465): у регистратуры без своего кресла подразделов нет — блок на её экране «Кассы» */}
        {!money && me.reception && <GiftCertificatesTab me={me} />}

        {!money && !toPayShown && (
          <p className="hint">{me.clinic?.independentDoctors
            ? 'В клинике выбрано «Врачи работают отдельно»: каждый врач видит свою кассу, всю кассу клиники — руководитель без своего кресла (хозяин кабинета).'
            : 'Касса — у руководителя и врачей.'}</p>
        )}
        </>}
      </section>
      </HeadSlotProvider>
      {opened && <OpenedAppointment id={opened} me={me} onClose={close} onOpenPatient={onOpenPatient} />}
      {adding && <ExpenseDialog me={me} doctorId={seesAll ? doctorId : null} onClose={() => setAdding(false)} />}
    </div>
  )
}

type DebtKey = 'patient' | 'when' | 'doctor' | 'service' | 'sum' | 'due'

/** Долги и «К оплате» таблицей: новые сверху, сортировка по любой колонке, поиск по пациенту. */
function DebtTable({ rows, pending, error, empty, money, onOpen, active, label }: {
  rows?: Debt[]
  pending: boolean
  error?: string
  empty: string
  money: 'chargeSom' | 'debtSom'
  onOpen: (id: number) => void
  active: number | null
  label: string
}) {
  const [query, setQuery] = useState('')
  const value = useCallback((d: Debt, key: DebtKey) => ({
    patient: d.patient, when: d.startAt, doctor: d.doctor, service: d.service, sum: d[money], due: d.dueOn,
  })[key], [money])
  const text = query.trim().toLowerCase()
  const filtered = (rows ?? []).filter((d) => !text || (d.patient ?? '').toLowerCase().includes(text))
  const { sorted, sort, toggle } = useSort<Debt, DebtKey>(filtered, value, { key: 'when', desc: true })
  if (pending) return <Loading />
  if (error) return <p className="error">{error}</p>
  if (!rows?.length) return <EmptyState compact title={empty} />
  const today = todayIn()
  return (
    <>
      {rows.length > 5 && (
        <div className="filters">
          <input type="search" aria-label={`Пациент: ${label}`} placeholder="Пациент" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
      )}
      <table className="table" aria-label={label}>
        <thead>
          <tr>
            <SortTh k="patient" title="Пациент" sort={sort} onSort={toggle} />
            <SortTh k="when" title="Приём" sort={sort} onSort={toggle} desc />
            <SortTh k="doctor" title="Врач" sort={sort} onSort={toggle} />
            <SortTh k="service" title="Услуга" sort={sort} onSort={toggle} />
            <SortTh k="sum" title={money === 'debtSom' ? 'Долг' : 'Сумма'} sort={sort} onSort={toggle} desc right />
            {money === 'debtSom' && <SortTh k="due" title="Доплатит до" sort={sort} onSort={toggle} />}
          </tr>
        </thead>
        <tbody>
          {sorted.map((d) => (
            <tr key={d.appointmentId} {...rowOpen(() => onOpen(d.appointmentId), d.appointmentId === active && 'active')}>
              <td><button type="button" className="row-link" onClick={() => onOpen(d.appointmentId)}>{d.patient}</button>
                {money === 'debtSom' && d.unpaidAtDesk && <span className="chip small s-cashier missed-chip">не оплатил на кассе</span>}</td>
              <td className="nowrap">{d.startAt ? shortDate(d.startAt, true) : ''}</td>
              <td>{d.doctor}</td>
              <td className="hint">{d.service ?? '—'}</td>
              <td className="nowrap strong num r">{somText(d[money] ?? 0)}</td>
              {money === 'debtSom' && (
                <td className={`nowrap${d.dueOn && d.dueOn < today ? ' tone-bad' : ''}`}>
                  {d.dueOn ? shortDate(`${d.dueOn}T12:00:00Z`) : '—'}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {!sorted.length && <EmptyState compact title="По поиску никого" />}
    </>
  )
}
