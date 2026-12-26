import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type FormEvent } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { SaveBar } from '../layout/SaveBar'
import { prevMonth, somText, todayIn } from '../lib/time'
import { useDirty } from '../lib/unsaved'
import { MonthPicker } from '../layout/MonthPicker'
import { HeadTools } from '../layout/PageHead'
import { Select } from '../layout/Select'
import { Loading } from '../layout/Loading'
import { EmptyState } from '../layout/EmptyState'
import { Timesheet } from './Timesheet'
import { CheckInQrButton } from './CheckInQr'
import { daysText } from './daysText'
import { DoctorExpenses } from './DoctorExpenses'
import { AFTER_COSTS_HINT, afterCostsLine } from './afterCosts'
import { AsDoctorLink } from '../earnings/AsDoctorLink'
import { DoctorEarnings } from '../earnings/EarningsTab'
import { salaryDoctorInHash } from '../lib/route'
import { MoneyTermsHint } from '../help/MoneyTermsHint'
import { SectionBreakdown, SectionPercentsField } from './SalarySections'
import { SalaryServicePercents } from './SalaryServicePercents'
import { ownSections, sectionsBody, type SectionDraft } from './sectionPercents'
import { monthOf, monthTitle, nextTerms, periodText } from './termsPeriod'

type Row = Schemas['SalaryControllerSalaryRow']
type Me = Schemas['BookingViewsMe']
type RentKind = 'none' | 'fixed' | 'percent'

const thisMonth = () => todayIn().slice(0, 7)
/** Прошлый месяц: зарплату обычно считают в начале следующего. */
const previousMonth = () => prevMonth(thisMonth())

/** Сотрудник, а не врач: ассистент, регистратура или админ без своего кресла. */
const isEmployee = (r: Row) => r.assistantId != null
const isAssistantRow = (r: Row) => r.position === 'ассистент'

/** От чьей выручки процент: врач — своей, ассистент — его врачей, регистратура и админ — всей клиники. */
function revenueOf(r: Row): string {
  return !isEmployee(r) ? 'выручки' : isAssistantRow(r) ? 'выручки его врачей' : 'выручки клиники'
}

/** Аренда кресла из условий: «30 000 сом в месяц» / «27 500 сом 10-го числа» / «10% от выручки»; нет — ''. */
function rentText(r: Row): string {
  if (r.rentFixedSom) return r.rentDay ? `${somText(r.rentFixedSom)} ${r.rentDay}-го числа` : `${somText(r.rentFixedSom)} в месяц`
  const p = Number(r.rentPercent ?? 0)
  return p ? `${String(p).replace('.', ',')}% от выручки` : ''
}

const hasRent = (r: Row) => !!r.rentFixedSom || Number(r.rentPercent ?? 0) > 0

/** «Техник и расходы врача»: кто платит — доля его расходов за месяц, которую вычитают из «К выплате». */
const LAB_OPTIONS = [
  { value: 100, label: 'Платит врач' },
  { value: 50, label: 'Пополам' },
  { value: 0, label: 'Платит клиника' },
] as const
/** В условиях врача — те же три варианта и четвёртый: «Процент от выручки после расходов» (V332 бэкенда). */
type LabChoice = 100 | 50 | 0 | 'after'
const LAB_CHOICES: readonly { value: LabChoice; label: string }[] = [...LAB_OPTIONS, { value: 'after', label: 'Процент от выручки после расходов' }]
const LAB_TEXT: Record<number, string> = { 100: 'платит врач', 50: 'пополам' }
const LAB_HINT = 'Расходы на врача в «Касса → Расходы» за месяц: техник, лаборатория (заказы, оплаченные с расходом) и другие его статьи, кроме «Зарплаты»'

const DAY_MONTH = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'long' })
/** «10 декабря» — день оплаты аренды в этом месяце. */
const dayOfMonth = (month: string, day: number) => DAY_MONTH.format(new Date(`${month}-${String(day).padStart(2, '0')}T00:00:00Z`))

function termsText(r: Row, independent = false): string {
  const percent = Number(r.percent ?? 0)
  // Независимая клиника: оплаты пациентов у врача, клинике — аренда (и доля по проценту меньше 100)
  if (independent && !isEmployee(r) && (percent === 100 || !percent) && !r.baseSom) {
    const rent = rentText(r)
    return `оплаты пациентов — у врача${rent ? `, аренда кресла клинике ${rent}` : ', клинике он ничего не платит'}`
  }
  const of = `от ${revenueOf(r)}`
  const rent = rentText(r)
  const lab = r.percentAfterCosts ? ', процент — от выручки после расходов (техник, лаборатория, материалы)'
    : LAB_TEXT[r.labPercent] ? `, техник и расходы — ${LAB_TEXT[r.labPercent]}` : ''
  const minusRent = (rent ? `, минус аренда кресла ${rent}` : '') + lab
  if (!isEmployee(r) && percent === 100 && !r.baseSom) return `вся выручка — врачу (100%)${minusRent}`
  const parts = [percent ? `${String(percent).replace('.', ',')}% ${of}` : '', r.baseSom ? `оклад ${somText(r.baseSom)}${r.byTimesheet ? ' по табелю' : ''}` : '']
  return (parts.filter(Boolean).join(' + ') || 'Условия не заданы') + minusRent
}

function errorText(e: ApiError | null): string | null {
  return e ? Object.values(e.fieldErrors)[0] ?? e.message : null
}

/**
 * «Касса → Зарплата»: к выплате врачу за месяц = оклад + процент от его выручки − аренда кресла (у
 * частного врача; с днём оплаты — в текущем месяце с этого дня) − доля «Техник и расходы врача» (не в клинике
 * «врачи работают независимо»); больше заработка — «врач должен клинике», без отрицательной выплаты; регистратуре и админу
 * без кресла — от выручки клиники; ассистенту — от выручки его врачей. Админ задаёт
 * условия и отмечает выплату (она же расход «Зарплата» — прибыль её учтёт); врач видит свою строку.
 * Считает сервер — здесь только показываем и отправляем.
 */
/** @param independent клиника в режиме «врачи работают независимо»: аренду кабинета там обычно делят общим расходом */
export function SalaryTab({ seesAll, independent = false, me }: { seesAll: boolean; independent?: boolean; me?: Me }) {
  // «Как видит врач» (#/cash/salary/12): экран «Мой заработок» этого врача — только просмотр; «‹ Зарплата» — назад
  const [viewing, setViewing] = useState(salaryDoctorInHash)
  useEffect(() => {
    const onHash = () => setViewing(salaryDoctorInHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  if (seesAll && me && viewing != null) {
    return <DoctorEarnings key={viewing} me={me} doctorId={viewing} onAll={() => { window.location.hash = '/cash/salary' }} />
  }
  return <SalaryList seesAll={seesAll} independent={independent} me={me} />
}

function SalaryList({ seesAll, independent, me }: { seesAll: boolean; independent: boolean; me?: Me }) {
  const [month, setMonth] = useState(previousMonth)
  const list = useQuery({
    queryKey: ['salaries', month],
    queryFn: () => unwrap(api.GET('/api/salaries', { params: { query: { month } } })),
  })
  const rows = list.data ?? []
  const due = rows.reduce((s, r) => s + Math.max(0, r.dueSom - r.paidSom), 0)
  // Врачи должны клинике (аренда больше заработка; в независимой клинике — аренда кресла): сколько ещё не принесли
  const toReceive = rows.reduce((s, r) => s + Math.max(0, r.owesSom - r.rentReceivedSom), 0)
  return (
    <>
      {/* Месяц — «‹ Октябрь 2026 ›»; по умолчанию прошлый (его зарплату выплачивают), «Этот месяц» — одним нажатием */}
      <HeadTools>
        <div className="analytics-filter">
          <MonthPicker label="Месяц зарплаты" value={month} max={thisMonth()} onChange={setMonth} />
          <div className="day-quick" role="group" aria-label="Быстро">
            <button type="button" className="chip" aria-pressed={month === previousMonth()} onClick={() => setMonth(previousMonth())}>Прошлый месяц</button>
            <button type="button" className="chip" aria-pressed={month === thisMonth()} onClick={() => setMonth(thisMonth())}>Этот месяц</button>
          </div>
        </div>
        {seesAll && <CheckInQrButton />}
      </HeadTools>
      {/* Условия начинаются позже этого месяца — их уже задавали, подсказка сама не раскрывается */}
      <SalaryHowTo seesAll={seesAll} independent={independent} noTerms={rows.some((r) => !r.former && !Number(r.percent ?? 0) && !r.baseSom && !r.termsUntil)} />
      <SalaryCalc rows={rows.filter((r) => !r.former)} independent={independent} />
      {list.isPending ? <Loading />
        : list.error ? <p className="error">{list.error.message}</p>
          : rows.length === 0 ? <EmptyState fill title="Врачей пока нет">Добавьте врачей в «Клиника → Персонал» — здесь появится их зарплата.</EmptyState> : (
            <>
              {seesAll && rows.length > 1 && (
                <p className="total-line">
                  <span aria-label="Осталось выплатить">Осталось выплатить: <b className="num">{somText(due)}</b></span>
                  {toReceive > 0 && <span aria-label="Получить от врачей"> · Получить от врачей: <b className="num">{somText(toReceive)}</b></span>}
                  {' '}<MoneyTermsHint only={['Выручка', 'К выплате', 'Должен клинике', 'Чистыми', 'Прибыль']} />
                </p>
              )}
              {/* Ключ с месяцем: сменили месяц — открытая форма выплаты не переносит сумму прошлого */}
              {rows.map((r) => <SalaryCard key={`${month}-${r.doctorId != null ? `d${r.doctorId}` : `a${r.assistantId}`}`} row={r} month={month} seesAll={seesAll} independent={independent} me={me} />)}
            </>
          )}
    </>
  )
}

function SalaryCard({ row: r, month, seesAll, independent, me }: { row: Row; month: string; seesAll: boolean; independent: boolean; me?: Me }) {
  const client = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [paying, setPaying] = useState(false)
  const [receiving, setReceiving] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  // Форма условий после «Сохранить» закрывается — подтверждение показывает карточка
  const [termsSaved, setTermsSaved] = useState('')
  // Форма длинная: закрылась — карточка с подтверждением оказывалась выше экрана, а на глазах были чужие карточки
  const box = useRef<HTMLElement>(null)
  useEffect(() => { if (termsSaved) box.current?.scrollIntoView?.({ block: 'nearest' }) }, [termsSaved])
  const left = Math.max(0, r.dueSom - r.paidSom)
  const noTerms = !Number(r.percent ?? 0) && !r.baseSom && !hasRent(r)
  const period = periodText(r)
  // Аренда (и техник) больше заработка: врач должен клинике; сколько ещё не принёс
  const owes = r.owesSom
  const owesLeft = Math.max(0, owes - r.rentReceivedSom)
  // Врач клиники «врачи работают независимо»: оплаты пациентов у него, клиника ему не платит — он должен ей аренду
  const indep = independent && !isEmployee(r)
  // Врач смотрит свою строку: «вы должны», «вы отдали»; руководитель — «врач должен», «получено от врача»
  const you = !seesAll
  const owesTitle = you ? 'Вы должны клинике' : 'Врач должен клинике'
  const receivedTitle = you ? 'Вы уже отдали' : 'Получено от врача'
  const clinicShare = indep && Number(r.percent ?? 0) > 0 ? Math.max(0, r.revenueSom - r.earnedSom) : 0
  const cancelRent = useMutation<Row, ApiError>({
    mutationFn: () => unwrap(api.DELETE('/api/salaries/{doctorId}/rent', { params: { path: { doctorId: r.doctorId! }, query: { month } } })),
    onSuccess: () => refresh(),
  })
  const refresh = () => {
    void client.invalidateQueries({ queryKey: ['salaries'] })
    void client.invalidateQueries({ queryKey: ['expenses'] })
    // Выплата — расход: прибыль в «Расходах» пересчитывается
    void client.invalidateQueries({ queryKey: ['spending'] })
  }
  return (
    <section ref={box} className="card-block salary" aria-label={`Зарплата: ${r.doctor}`}>
      <div className="salary-head">
        <h2>{r.doctor}{isEmployee(r) && !r.former && r.position && <span className="hint"> · {r.position}</span>}
          {!seesAll && <> <MoneyTermsHint only={['Выручка', 'Заработок', 'К выплате', 'Должен клинике', 'Чистыми']} /></>}</h2>
        {left === 0 && r.dueSom > 0 && <span className="badge-ok">✅ Выплачено</span>}
        {owes > 0 && owesLeft === 0 && <span className="badge-ok">✅ Аренда получена</span>}
        {seesAll && r.doctorId != null && !r.former && <AsDoctorLink doctorId={r.doctorId} />}
      </div>
      <dl className="salary-sums">
        <div><dt>{indep ? (you ? 'Выручка — у вас' : 'Выручка — у врача') : !isEmployee(r) ? 'Выручка' : isAssistantRow(r) ? 'Выручка врачей' : 'Выручка клиники'}</dt><dd className="num">{somText(r.revenueSom)}</dd></div>
        {r.rentSom > 0 && <div><dt>Аренда кресла</dt><dd className="num">{indep ? '' : '−'}{somText(r.rentSom)}</dd></div>}
        {clinicShare > 0 && <div><dt>Клинике по проценту</dt><dd className="num">{somText(clinicShare)}</dd></div>}
        {r.labSom > 0 && <div><dt>Техник и расходы</dt><dd className="num" aria-label="Техник и расходы врача">−{somText(r.labSom)}</dd></div>}
        {owes > 0 || (indep && r.dueSom === 0 && r.paidSom === 0)
          ? <div><dt>{owesTitle}</dt><dd className={`num strong${owesLeft > 0 ? ' tone-bad' : ''}`} aria-label={owesTitle}>{somText(owes)}</dd></div>
          : <div><dt>К выплате</dt><dd className="num strong">{somText(r.dueSom)}</dd></div>}
        {owes > 0 || (indep && r.dueSom === 0 && r.paidSom === 0)
          ? <div><dt>{receivedTitle}</dt><dd className="num">{somText(r.rentReceivedSom)}</dd></div>
          : <div><dt>Выплачено</dt><dd className="num">{somText(r.paidSom)}</dd></div>}
      </dl>
      {/* Независимая клиника: «Выплатить» здесь не про врача — объясняем, что кому платит */}
      {indep && !r.former && (
        <p className="hint" aria-label="Кто кому платит">
          {you ? 'Оплаты пациентов вы получаете сами — клиника вам не выплачивает.' : 'Оплаты пациентов врач получает сам — клиника ему не выплачивает.'}
          {owes > 0 && ` Клинике за ${monthTitle(month)}: ${[r.rentSom > 0 ? `аренда кресла ${somText(r.rentSom)}` : '', clinicShare > 0 ? `доля по проценту ${somText(clinicShare)}` : ''].filter(Boolean).join(' + ')}.`}
          {owesLeft > 0 && (you ? ' Отдадите — руководитель отметит «Получено от врача».' : ' Принёс — нажмите «Получено от врача…».')}
        </p>
      )}
      {/* День оплаты аренды ещё впереди: аренду пока не вычитаем — тихая строка, а не «−27 500» */}
      {r.rentWaiting && !!r.rentFixedSom && !!r.rentDay && (
        <p className="hint" aria-label="Аренда позже">Аренда {somText(r.rentFixedSom)} — с {dayOfMonth(month, r.rentDay)}: {indep
          ? `в этот день ${you ? 'вы будете должны' : 'врач будет должен'} её клинике.` : 'до этого дня в «К выплате» не вычитается.'}</p>
      )}
      {/* «Процент от выручки после расходов»: расшифровка, от чего посчитан процент */}
      {r.percentAfterCosts && !r.former && (
        <p className="salary-preview" aria-label="Процент после расходов">
          {afterCostsLine(r)}{r.baseAccruedSom > 0 && ` + оклад ${somText(r.baseAccruedSom)}`}
        </p>
      )}
      {!r.former && <SectionBreakdown row={r} />}
      {(r.labPercent > 0 || r.percentAfterCosts) && r.labNoExpenseSom > 0 && (
        <p className="hint small">
          Ещё {somText(r.labNoExpenseSom)} оплачено технику в «Лаборатории» без расхода — не вычтено: если расход записали вручную на врача, он уже среди его расходов.
        </p>
      )}
      {owes > 0 && !indep && (
        <p className="tone-wait" role="note">
          {r.labSom > 0 ? `Аренда кресла и техник (${somText(r.rentSom + r.labSom)})` : `Аренда кресла (${somText(r.rentSom)})`} больше заработка
          врача за месяц ({somText(r.earnedSom)}) — выплаты нет,
          врач должен клинике {somText(owes)}.{r.rentReceivedSom > 0 && owesLeft > 0 && ` Осталось получить ${somText(owesLeft)}.`}
        </p>
      )}
      {r.former
        ? <p className="hint">Убран из «Персонала» — выплата за этот месяц сохранена в истории. Вернёте в клинику — она снова будет в его строке.</p>
        : noTerms && !editing
          ? <p className="tone-wait">{r.termsUntil ? `Условия действуют ${nextTerms(r.termsUntil)}, за этот месяц не заданы` : 'Условия не заданы'} — «К выплате»
            считается как 0. {you ? 'Их задаёт руководитель.' : 'Нажмите «Задать процент и оклад».'}</p>
          : !noTerms && <p className="hint">Условия{period && ` ${period}`}: {termsText(r, independent)}</p>}
      {/* «＋ Мой расход» и «Мои расходы −N сом» за месяц — у врача; руководитель видит и добавляет расходы любого врача */}
      {me && r.doctorId != null && !r.former && (
        <DoctorExpenses me={me} doctorId={r.doctorId} doctorName={r.doctor ?? ''} month={month}
          effect={indep ? 'Расходы вычитаются из «Чистыми за месяц».'
            : r.percentAfterCosts ? 'Вычитаются из выручки до процента («Процент от выручки после расходов»), вместе с материалами со склада.'
            : r.labPercent > 0 ? `Из «К выплате» вычитается ${r.labPercent === 100 ? 'вся сумма' : 'половина'} («Техник и расходы врача»)${hasRent(r) ? '; из «Чистыми за месяц» — вся' : ''}.`
              : hasRent(r) ? 'Из «К выплате» не вычитаются (платит клиника), из «Чистыми за месяц» — вычитаются.'
                : 'Платит клиника — из «К выплате» не вычитаются.'} />
      )}
      {/* Оклад по табелю: расшифровка «отработано 20 из 22 дней → 27 273 сом» */}
      {r.byTimesheet && !r.former && (
        <p className="salary-timesheet" aria-label="Оклад по табелю">
          📅 Отработано <b className="num">{r.workedDays}</b> из <b className="num">{r.normDays}</b> {daysText(r.normDays ?? 0)} →{' '}
          <b className="num">{somText(r.baseAccruedSom)}</b> из оклада {somText(r.baseSom)}
          {' '}<button type="button" className="link" aria-expanded={sheetOpen} onClick={() => setSheetOpen(!sheetOpen)}>
            {sheetOpen ? 'Скрыть табель' : seesAll ? 'Табель — отметить дни' : 'Табель'}</button>
        </p>
      )}
      {sheetOpen && r.byTimesheet && (
        <Timesheet whose={r.doctorId != null ? { doctorId: r.doctorId } : { telegramId: r.assistantId! }} month={month} name={r.doctor ?? ''}
          canEdit={seesAll} onChanged={refresh} showSum={false} />
      )}
      {seesAll && !r.former && !editing && !paying && !receiving && (
        <div className="actions">
          {left > 0 && <button type="button" className="btn primary" onClick={() => setPaying(true)}>Выплатить {somText(left)}</button>}
          {owesLeft > 0 && <button type="button" className="btn primary" onClick={() => setReceiving(true)}>Получено от врача…</button>}
          {r.rentReceivedSom > 0 && (
            <button type="button" className="btn quiet" disabled={cancelRent.isPending} onClick={() => cancelRent.mutate()}>Отменить «получено»</button>
          )}
          <button type="button" className={noTerms ? 'btn primary' : 'btn'} onClick={() => { setTermsSaved(''); setEditing(true) }}>
            {noTerms ? '⚙️ Задать процент и оклад' : '⚙️ Изменить условия'}</button>
        </div>
      )}
      {editing && <TermsForm row={r} month={month} independent={independent} onCancel={() => setEditing(false)} onDone={(since) => {
        setEditing(false)
        // Действуют позже открытого месяца — его «К выплате» не изменилось, так и говорим
        setTermsSaved(since === month ? 'Условия сохранены — «К выплате» пересчитано' : `Условия сохранены — действуют с ${monthOf(since)}`)
        refresh()
      }} />}
      <SaveBar dirty={false} saving={false} saved={termsSaved !== ''} savedText={termsSaved || undefined} />
      {paying && <PayForm row={r} month={month} left={left} onDone={() => { setPaying(false); refresh() }} onCancel={() => setPaying(false)} />}
      {receiving && <RentForm row={r} month={month} left={owesLeft} onDone={() => { setReceiving(false); refresh() }} onCancel={() => setReceiving(false)} />}
      {cancelRent.error && <p className="error" role="alert">{errorText(cancelRent.error)}</p>}
    </section>
  )
}

/**
 * «Действуют с»: условия меняются с выбранного месяца — открытого или сразу этого; раньше остаются прежние. Дальше уже
 * стоят другие (`later`) — меняется только открытый отрезок, выбирать нечего.
 */
function TermsSince({ row: r, month, later, value, onChange }: { row: Row; month: string; later?: string; value: string; onChange: (month: string) => void }) {
  const now = thisMonth()
  if (later) {
    return <p className="hint">Изменятся условия {periodText({ termsFrom: month, termsUntil: later })}: {nextTerms(later)} уже стоят другие.</p>
  }
  if (month === now) return <p className="hint">Действуют с {monthOf(now)}. Прошлые месяцы не изменятся.</p>
  const paid = r.paidSom || r.rentReceivedSom
  return (
    <div className="field">
      <span>Действуют с</span>
      <div className="segments" role="group" aria-label="С какого месяца действуют условия">
        {[month, now].map((m) => <button key={m} type="button" aria-pressed={value === m} onClick={() => onChange(m)}>{monthOf(m)}</button>)}
      </div>
      <span className="hint small">{value === month && paid > 0
        ? `За ${monthTitle(month)} уже ${r.paidSom ? 'выплачено' : 'получено'} ${somText(paid)} — сумма за него изменится.`
        : `До ${monthOf(value)} условия не изменятся.`}</span>
    </div>
  )
}

function TermsForm({ row: r, month, independent, onDone, onCancel }: { row: Row; month: string; independent: boolean; onDone: (since: string) => void; onCancel: () => void }) {
  // Запоминаем при открытии: особый процент сохраняется сразу и сам ставит границу — выбор месяца не должен пропасть
  const [later] = useState(r.termsUntil)
  // За открытый месяц уже выплатили — скорее всего, меняют на будущее
  const [since, setSince] = useState(!later && (r.paidSom > 0 || r.rentReceivedSom > 0) ? thisMonth() : month)
  const [percent, setPercent] = useState(String(Number(r.percent ?? 0) || ''))
  const [base, setBase] = useState(r.baseSom ? String(r.baseSom) : '')
  // Оклад по табелю: за отработанные дни (оклад × отработано / норма), а не весь
  const [byTimesheet, setByTimesheet] = useState(Boolean(r.byTimesheet))
  // Аренда кресла — только у врача: нет, сумма в месяц или процент от его выручки
  const [rentKind, setRentKind] = useState<RentKind>(r.rentFixedSom ? 'fixed' : Number(r.rentPercent ?? 0) ? 'percent' : 'none')
  const [rent, setRent] = useState(r.rentFixedSom ? String(r.rentFixedSom) : Number(r.rentPercent ?? 0) ? String(Number(r.rentPercent)) : '')
  // День оплаты аренды суммой: пусто — с 1-го
  const [rentDay, setRentDay] = useState(r.rentDay ? String(r.rentDay) : '')
  // «Техник и расходы врача» — только у врача и не в клинике «врачи работают независимо» (там врач платит технику сам)
  const [lab, setLab] = useState<LabChoice>(r.percentAfterCosts ? 'after' : (r.labPercent ?? 0) as LabChoice)
  const withLab = !isEmployee(r) && !independent
  // Свой процент по разделам прайса (V379) — только у врача и не с «после расходов»
  const [sections, setSections] = useState<SectionDraft[]>(ownSections(r))
  const { dirty } = useDirty({ percent, base, rentKind, rent, byTimesheet, rentDay, lab, sections })
  // Пример на выручке этого месяца — подсказка; настоящую сумму считает сервер после «Сохранить»
  const p = Number(percent.replace(',', '.') || 0)
  const revenue = r.revenueSom
  const after = withLab && lab === 'after'
  // Материалы склада сервер отдаёт, только когда вариант уже сохранён; до этого пример — без них
  const knownMaterials = r.percentAfterCosts ? r.materialsSom : 0
  const percentBase = after ? Math.max(0, revenue - r.expensesSom - knownMaterials) : revenue
  const bySections = !isEmployee(r) && !after && sectionsBody(sections).length > 0
  const initialSections = JSON.stringify(sectionsBody(ownSections(r)))
  const sectionsChanged = after ? initialSections !== '[]' : JSON.stringify(sectionsBody(sections)) !== initialSections
  // Пример по разделам — на разбивке, которую сервер прислал (она есть, когда разделы уже были сохранены)
  const known = r.sections ?? []
  const sectionSom = bySections && known.length
    ? known.reduce((sum, s) => {
      const own = sections.find((x) => x.group === s.group && x.percent !== '')
      return sum + Math.round(s.revenueSom * (own ? Number(own.percent.replace(',', '.')) : p) / 100)
    }, 0)
    : Math.round(percentBase * p / 100)
  const earned = Number(base || 0) + sectionSom
  const rentValue = Number(rent.replace(',', '.') || 0)
  const day = Number(rentDay || 0)
  // Текущий месяц, а день оплаты ещё впереди — аренду пока не вычитаем (как сервер)
  const today = todayIn()
  const rentLater = rentKind === 'fixed' && day > 0 && month === today.slice(0, 7) && Number(today.slice(8, 10)) < day
  const rentSom = rentLater ? 0 : rentKind === 'fixed' ? rentValue : rentKind === 'percent' ? Math.round(revenue * rentValue / 100) : 0
  const labSom = withLab && lab !== 'after' ? Math.round(r.expensesSom * lab / 100) : 0
  const preview = earned - rentSom - labSom
  const of = revenueOf(r)
  const privatePreset = p === 100 && !Number(base || 0) && rentKind !== 'none'
  const save = useMutation<Row, ApiError>({
    mutationFn: () => {
      const body = {
        percent: Number(percent.replace(',', '.') || 0), baseSom: Number(base || 0), byTimesheet: byTimesheet && Number(base || 0) > 0,
        ...(isEmployee(r) ? {} : {
          rentSom: rentKind === 'fixed' ? rentValue : 0, rentPercent: rentKind === 'percent' ? rentValue : 0,
          ...(rentKind === 'fixed' && day > 0 ? { rentDay: day } : {}),
          labPercent: withLab && lab !== 'after' ? lab : 0,
          percentAfterCosts: after,
          // Разделы — только если их поменяли: иначе сервер оставит как было
          ...(sectionsChanged ? { sections: after ? [] : sectionsBody(sections) } : {}),
        }),
      }
      return unwrap(r.assistantId != null
        ? api.PUT('/api/salaries/assistants/{telegramId}', { params: { path: { telegramId: r.assistantId }, query: { month: since } }, body })
        : api.PUT('/api/salaries/{doctorId}', { params: { path: { doctorId: r.doctorId! }, query: { month: since } }, body }))
    },
    onSuccess: () => onDone(since),
  })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    save.mutate()
  }
  return (
    <form className="form" aria-label={`Условия: ${r.doctor}`} onSubmit={submit}>
      <TermsSince row={r} month={month} later={later} value={since} onChange={setSince} />
      <p className="hint">Условия у каждого свои: только процент, только оклад или оба. Пусто — значит 0.</p>
      {/* Частые схемы одной кнопкой: частный врач (в том числе в клинике с другими врачами) забирает всё */}
      {!isEmployee(r) && (
        <div className="day-quick wrap terms-presets" role="group" aria-label="Как платить">
          <button type="button" className="chip" aria-pressed={p === 100 && !Number(base || 0) && rentKind === 'none'}
            onClick={() => { setPercent('100'); setBase(''); setRentKind('none'); setRent('') }}>Вся выручка — врачу (100%)</button>
          <button type="button" className="chip" aria-pressed={privatePreset}
            onClick={() => { setPercent('100'); setBase(''); if (rentKind === 'none') setRentKind('fixed') }}>Частный врач: вся выручка — врачу, минус аренда</button>
          <button type="button" className="chip" aria-pressed={p === 0 && Number(base || 0) > 0}
            onClick={() => setPercent('')}>Только оклад</button>
          <button type="button" className="chip" aria-pressed={p > 0 && p < 100 && Number(base || 0) > 0}
            onClick={() => { if (!p || p === 100) setPercent('30') }}>Оклад + процент</button>
        </div>
      )}
      <div className="row">
        <label className="field"><span>Процент от {of}, %</span>
          <input inputMode="decimal" value={percent} placeholder="например, 30" onChange={(e) => setPercent(e.target.value.replace(/[^\d.,]/g, ''))} /></label>
        <label className="field"><span>Оклад в месяц, сом</span>
          <input inputMode="numeric" value={base} placeholder="0 — без оклада" onChange={(e) => setBase(e.target.value.replace(/\D/g, ''))} /></label>
      </div>
      {Number(base || 0) > 0 && (
        <label className="check">
          <input type="checkbox" checked={byTimesheet} onChange={(e) => setByTimesheet(e.target.checked)} />
          <span>Оклад по табелю — за отработанные дни: оклад × отработано / норма (рабочие дни месяца по графику)</span>
        </label>
      )}
      {!isEmployee(r) && (
        <div className="row">
          <label className="field"><span>Аренда кресла</span>
            <Select aria-label="Аренда кресла" value={rentKind} onChange={(e) => { setRentKind(e.target.value as RentKind); setRent('') }}>
              <option value="none">Нет</option>
              <option value="fixed">Сумма в месяц</option>
              <option value="percent">Процент от выручки врача</option>
            </Select>
          </label>
          {rentKind !== 'none' && (
            <label className="field"><span>{rentKind === 'fixed' ? 'Аренда в месяц, сом' : 'Аренда, % от выручки'}</span>
              <input inputMode={rentKind === 'fixed' ? 'numeric' : 'decimal'} value={rent} placeholder={rentKind === 'fixed' ? 'например, 30000' : 'например, 20'}
                onChange={(e) => setRent(rentKind === 'fixed' ? e.target.value.replace(/\D/g, '') : e.target.value.replace(/[^\d.,]/g, ''))} /></label>
          )}
        </div>
      )}
      {rentKind === 'fixed' && (
        <label className="field rent-day"><span>Платит аренду: каждое</span>
          <span className="rent-day-input">
            <input inputMode="numeric" aria-label="День оплаты аренды" value={rentDay} placeholder="1" maxLength={2}
              onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 2); setRentDay(v && Number(v) > 28 ? '28' : v === '0' ? '' : v) }} />
            <span>число</span>
          </span>
          <span className="hint small">До этого дня аренда в «К выплате» не вычитается. Пусто — с 1-го.</span>
        </label>
      )}
      {rentKind !== 'none' && <p className="hint small">Аренду врач платит клинике: она вычитается из «К выплате». Сумма — за весь месяц, по дням не делится; процент — от той же выручки врача.</p>}
      {withLab && (
        <div className="field">
          <span>Техник и расходы врача</span>
          <div className="segments lab-share" role="group" aria-label="Техник и расходы врача">
            {LAB_CHOICES.map((o) => <button key={o.value} type="button" aria-pressed={lab === o.value} onClick={() => setLab(o.value)}>{o.label}</button>)}
          </div>
          <span className="hint small">{after ? AFTER_COSTS_HINT : `${LAB_HINT}. Платит врач — вычитается вся сумма, пополам — половина.`}</span>
        </div>
      )}
      {!isEmployee(r) && (after
        ? sections.length > 0 && <p className="hint small" role="note">Процент по разделам — только от выручки: с «после расходов» он не действует и сохранится пустым.</p>
        : <SectionPercentsField value={sections} onChange={setSections} basePercent={percent} />)}
      {!isEmployee(r) && !after && r.doctorId != null && <SalaryServicePercents doctorId={r.doctorId} month={since} basePercent={percent} />}
      {/* Аренда кабинета, поделённая общим расходом, и аренда кресла здесь — одно и то же дважды */}
      {independent && !isEmployee(r) && (
        <p className="hint small" role="note">
          Аренду кабинета, которую врачи делят между собой, записывайте общим расходом (Касса → Расходы → ＋ общий). Здесь — только
          если врач платит аренду клинике.
        </p>
      )}
      <div className="day-quick wrap percent-quick" role="group" aria-label="Быстро: процент">
        {(!isEmployee(r) ? [20, 25, 30, 35, 40, 50] : isAssistantRow(r) ? [5, 10, 15] : [1, 2, 3]).map((x) => (
          <button key={x} type="button" className="chip" aria-pressed={p === x} onClick={() => setPercent(String(x))}>{x}%</button>
        ))}
      </div>
      <p className="salary-preview" aria-label="Пример расчёта">
        {since === month ? 'За' : 'Пример на выручке за'} {monthTitle(month)}: {Number(base || 0) ? `${somText(Number(base))}${byTimesheet ? ' (по табелю — за отработанные дни)' : ''} + ` : ''}{String(p).replace('.', ',')}% от {after
          ? `(${somText(revenue)} − техник и расходы ${somText(r.expensesSom)}${knownMaterials ? ` − материалы ${somText(knownMaterials)}` : ''} = ${somText(percentBase)})`
          : somText(revenue)}
        {bySections && ' (по разделам — своим процентом)'}
        {rentSom > 0 && ` − аренда ${somText(rentSom)}`}{labSom > 0 && ` − техник и расходы ${somText(labSom)}`} = <b className="num">{preview < 0 ? `врач должен клинике ${somText(-preview)}` : somText(preview)}</b>
      </p>
      <div className="actions">
        <button type="button" className="btn ghost" onClick={onCancel}>Отмена</button>
      </div>
      <SaveBar dirty={dirty} saving={save.isPending} saved={false} error={errorText(save.error)} />
    </form>
  )
}

function PayForm({ row: r, month, left, onDone, onCancel }: { row: Row; month: string; left: number; onDone: () => void; onCancel: () => void }) {
  const [amount, setAmount] = useState(String(left))
  const pay = useMutation<Row, ApiError>({
    mutationFn: () => {
      const body = { month, amountSom: Number(amount || 0) }
      return unwrap(r.assistantId != null
        ? api.POST('/api/salaries/assistants/{telegramId}/pay', { params: { path: { telegramId: r.assistantId } }, body })
        : api.POST('/api/salaries/{doctorId}/pay', { params: { path: { doctorId: r.doctorId! } }, body }))
    },
    onSuccess: onDone,
  })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    pay.mutate()
  }
  return (
    <form className="form" aria-label={`Выплата: ${r.doctor}`} onSubmit={submit}>
      <label className="field"><span>Сумма выплаты, сом</span>
        <input inputMode="numeric" value={amount} autoFocus onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} /></label>
      <p className="hint">Запишется в «Расходы» как «Зарплата за {monthTitle(month)}» на сегодня. Ошиблись — удалите этот расход в «Расходах».</p>
      {pay.error && <p className="error" role="alert">{errorText(pay.error)}</p>}
      <div className="actions">
        <button type="submit" className="btn primary" disabled={pay.isPending || !Number(amount)}>Выплачено</button>
        <button type="button" className="btn ghost" onClick={onCancel}>Отмена</button>
      </div>
    </form>
  )
}

/**
 * «Получено от врача»: аренда больше его заработка — врач приносит разницу. Это доход клиники на
 * сегодня: прибыль в «Расходах» её учтёт (сервер отдаёт её в сводке как «аренда»).
 */
function RentForm({ row: r, month, left, onDone, onCancel }: { row: Row; month: string; left: number; onDone: () => void; onCancel: () => void }) {
  const [amount, setAmount] = useState(String(left))
  const receive = useMutation<Row, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/salaries/{doctorId}/rent', { params: { path: { doctorId: r.doctorId! } }, body: { month, amountSom: Number(amount || 0) } })),
    onSuccess: onDone,
  })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    receive.mutate()
  }
  return (
    <form className="form" aria-label={`Аренда от врача: ${r.doctor}`} onSubmit={submit}>
      <label className="field"><span>Сколько врач принёс, сом</span>
        <input inputMode="numeric" value={amount} autoFocus onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} /></label>
      <p className="hint">Аренда за {monthTitle(month)} — доход клиники на сегодня: прибыль в «Расходах» её учтёт.</p>
      {receive.error && <p className="error" role="alert">{errorText(receive.error)}</p>}
      <div className="actions">
        <button type="submit" className="btn primary" disabled={receive.isPending || !Number(amount)}>Получено</button>
        <button type="button" className="btn ghost" onClick={onCancel}>Отмена</button>
      </div>
    </form>
  )
}

/** «Как это работает»: три шага — условия, расчёт, выплата. Пока условий нет — открыто само. */
function SalaryHowTo({ seesAll, independent, noTerms }: { seesAll: boolean; independent: boolean; noTerms: boolean }) {
  return (
    <details className="card-block salary-howto" open={seesAll && noTerms}>
      <summary>Как работает зарплата</summary>
      <ol>
        {seesAll && <li><b>Условия</b> — у каждого врача и сотрудника (ассистента, регистратуры, руководителя) своя кнопка «⚙️ Задать процент и оклад»: процент от выручки, оклад в месяц или оба. Задаются один раз; поменяете — новые действуют с выбранного месяца, прошлые месяцы не пересчитываются. Настраивает и выплачивает только руководитель.</li>}
        <li><b>Расчёт сам</b> — «К выплате» = оклад + процент от выручки за месяц. Выручка врача — оплаты пациентов за его приёмы; ассистента — оплаты за приёмы врачей, которым он помогает; регистратуры и руководителя — всей клиники (им обычно ставят только оклад).</li>
        <li><b>Оклад по табелю</b> — галочка в условиях: оклад начисляется за отработанные дни, «Табель» в карточке — сетка дней месяца. Рабочие дни берутся из графика (часы врача, смены сотрудника), отпуск и выходные — из «Перерывов и выходных»; больничный и прогул отмечает руководитель. Пример: оклад 30 000, отработано 20 из 22 дней → 27 273 сом.</li>
        <li><b>Аренда кресла</b> — частный врач забирает выручку своих пациентов, но платит клинике аренду: сумму в месяц или процент от своей выручки. Она вычитается из «К выплате»; если аренда больше заработка — выплаты нет, а карточка покажет, сколько врач должен клинике. Сумме в месяц можно задать день оплаты («каждое 10 число»): в текущем месяце до этого дня аренда не вычитается, за прошлые месяцы — всегда целиком.</li>
        {!independent && <li><b>Техник и расходы врача</b> — кто платит технику: врач, пополам или клиника (по умолчанию). Это расходы на врача в «Касса → Расходы» за месяц — техник, лаборатория (заказы, оплаченные с расходом) и другие его статьи, кроме «Зарплаты». Доля врача вычитается из «К выплате» — плитка «Техник и расходы».</li>}
        {independent && <li><b>Врачи работают независимо</b> — оплаты пациентов врач получает сам, поэтому клиника ему не выплачивает: карточка врача показывает, сколько он должен клинике за аренду кресла (и долю клиники, если процент меньше 100). Отдал — «Получено от врача…»: это доход клиники. Без условий врач клинике ничего не должен.</li>}
        {seesAll && <li><b>Выплата</b> — в начале месяца выберите прошлый месяц и нажмите «Выплатить»{independent ? ' (у сотрудников: ассистента, регистратуры)' : ''}. Выплата сама запишется в «Расходы» как «Зарплата», прибыль её учтёт.</li>}
      </ol>
      <p className="hint">Пример: 30% + оклад 10 000 сом, выручка за месяц 200 000 сом → к выплате 10 000 + 60 000 = 70 000 сом.</p>
    </details>
  )
}

const digits = (v: string) => v.replace(/\D/g, '')
const percentText = (p: number) => `${String(p).replace('.', ',')}%`

/**
 * «Калькулятор зарплаты» — только подсказка: «сколько выйдет, если…». Ничего не сохраняет и
 * никуда не отправляет. Врачам часто платят процент от выручки минус материалы или техника —
 * это поле есть здесь, но «К выплате» в карточках считает сервер от всей выручки (без вычета),
 * об этом — подсказка под итогом. Выручку и условия можно взять из строки сотрудника: только
 * те строки, что этот человек уже видит на вкладке (врач — свою), доступ не шире.
 */
function SalaryCalc({ rows, independent }: { rows: Row[]; independent: boolean }) {
  const [from, setFrom] = useState('')
  const [revenue, setRevenue] = useState('')
  const [percent, setPercent] = useState('')
  const [base, setBase] = useState('')
  const [materials, setMaterials] = useState('')
  // «Техник и расходы врача»: сумма его расходов и кто платит — как в условиях карточки
  const [tech, setTech] = useState('')
  const [techShare, setTechShare] = useState(0)
  const keyOf = (r: Row) => (r.doctorId != null ? `d${r.doctorId}` : `a${r.assistantId}`)
  const pick = (key: string) => {
    setFrom(key)
    const r = rows.find((x) => keyOf(x) === key)
    if (!r) return
    setRevenue(r.revenueSom ? String(r.revenueSom) : '')
    setPercent(Number(r.percent ?? 0) ? String(Number(r.percent)) : '')
    setBase(r.baseSom ? String(r.baseSom) : '')
    setTech(r.expensesSom ? String(r.expensesSom) : '')
    setTechShare(r.labPercent ?? 0)
  }
  const rev = Number(revenue || 0)
  const p = Number(percent.replace(',', '.') || 0)
  const b = Number(base || 0)
  const m = Number(materials || 0)
  const net = Math.max(0, rev - m)
  const techSom = independent ? 0 : Math.round((Number(tech || 0) * techShare) / 100)
  const result = b + Math.round((net * p) / 100) - techSom
  const of = m ? `(${somText(rev)} − ${somText(m)})` : somText(rev)
  return (
    <details className="card-block salary-calc">
      <summary>Калькулятор зарплаты</summary>
      <p className="hint">Посчитать «а сколько выйдет, если…». Ничего не сохраняется.</p>
      {rows.length > 0 && (
        <label className="field"><span>Взять выручку и условия</span>
          <Select aria-label="Взять выручку и условия" value={from} onChange={(e) => pick(e.target.value)}>
            <option value="">Свои цифры</option>
            {rows.map((r) => <option key={keyOf(r)} value={keyOf(r)}>{`${r.doctor} · ${somText(r.revenueSom)}`}</option>)}
          </Select>
        </label>
      )}
      <div className="calc-grid">
        <label className="field"><span>Выручка, сом</span>
          <input inputMode="numeric" value={revenue} placeholder="например, 200000" onChange={(e) => setRevenue(digits(e.target.value))} /></label>
        <label className="field"><span>Процент, %</span>
          <input inputMode="decimal" value={percent} placeholder="например, 30" onChange={(e) => setPercent(e.target.value.replace(/[^\d.,]/g, ''))} /></label>
        <label className="field"><span>Оклад, сом</span>
          <input inputMode="numeric" value={base} placeholder="0 — без оклада" onChange={(e) => setBase(digits(e.target.value))} /></label>
        <label className="field"><span>Вычесть материалы/техника, сом</span>
          <input inputMode="numeric" value={materials} placeholder="необязательно" onChange={(e) => setMaterials(digits(e.target.value))} /></label>
        {!independent && (
          <label className="field"><span>Техник и расходы врача, сом</span>
            <input inputMode="numeric" value={tech} placeholder="необязательно" onChange={(e) => setTech(digits(e.target.value))} /></label>
        )}
      </div>
      {!independent && Number(tech || 0) > 0 && (
        <div className="segments lab-share" role="group" aria-label="Калькулятор: кто платит технику">
          {LAB_OPTIONS.map((o) => <button key={o.value} type="button" aria-pressed={techShare === o.value} onClick={() => setTechShare(o.value)}>{o.label}</button>)}
        </div>
      )}
      <p className="salary-preview" aria-label="Результат калькулятора">
        {b ? `${somText(b)} + ` : ''}{percentText(p)} × {of}{techSom > 0 && ` − техник ${somText(techSom)}`} = <b className="num">{result < 0 ? `врач должен клинике ${somText(-result)}` : somText(result)}</b>
      </p>
      {m > rev && <p className="tone-wait small">Материалы больше выручки — процент считается от 0.</p>}
      <p className="hint small">
        Это подсказка, а не начисление. «К выплате» в карточках считает сервер: оклад + процент от всей выручки (материалы до процента
        он не вычитает) − аренда{independent ? '' : ' − доля «Техник и расходы врача», если она задана в условиях'}.
      </p>
    </details>
  )
}
