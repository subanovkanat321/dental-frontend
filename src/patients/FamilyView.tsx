import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { Sheet } from '../layout/Sheet'
import { ageYears, yearsText } from '../lib/age'
import { seesAdvance, takesAdvance } from '../lib/roles'
import { dayMonth } from '../lib/debt'
import { dateOf, shortDate, shortDay, somText } from '../lib/time'
import { AdvanceForm } from './AdvanceBox'
import { AddRelative, FamilyPay } from './FamilyBox'
import { familyChipText, firstName, initials, kidAge, peopleText, useFamilyOverview, type FamilyMember, type FamilyOverview } from './family'
import type { BookPreset } from './ComebackTab'
import { RoleGuess, RolePick } from './FamilyWho'
import { generations, roleText } from './familyRoles'
import './family.css'

type Me = Schemas['BookingViewsMe']
type Patient = Schemas['PatientView']
type Entry = Schemas['FamilyOverviewsEntry']

const METHOD_TEXT: Record<string, string> = { CASH: 'наличными', TRANSFER: 'переводом', CARD: 'картой', ADVANCE: 'с аванса' }

/** Член семьи уже записан в этот день (по Бишкеку) — «следом» ему не предлагаем, только обычное «＋ Записать». */
function sameDay(m: FamilyMember, date?: string): boolean {
  return Boolean(date && m.next?.startAt && dateOf(m.next.startAt) === date)
}

/** 660 → «11:00». */
function clock(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

/** Строка истории денег словами: «Аванс наличными · на брекеты», «Оплата приёма 01.03 с аванса», «Вернули аванс». */
function entryText(e: Entry): string {
  const how = e.method ? ` ${METHOD_TEXT[e.method] ?? ''}` : ''
  switch (e.kind) {
    case 'DEPOSIT': return `Аванс${how}${e.comment ? ` · ${e.comment}` : ''}`
    case 'REFUND': return `Вернули аванс${how}${e.comment ? ` · ${e.comment}` : ''}`
    case 'TRANSFER': return e.amountSom > 0 ? 'Перенос аванса в семье' : 'Ушёл из семьи — аванс остался семье'
    default: return `Оплата приёма${e.appointmentStartAt ? ` ${dayMonth(e.appointmentStartAt)}` : ''}${how}`
  }
}

/**
 * Шапка карточки пациента: чип «👨‍👩‍👧 Семья Маматовых · 4» (нажать — окно «Семья») и чипы остальных членов семьи —
 * имя, у ребёнка возраст: нажать — его карточка. Не в семье — неприметное «＋ Семья» (только тем, кто правит пациента).
 */
export function FamilyLine({ patientId, family, canEdit, onOpen, onOpenPatient }: {
  patientId: number
  family: FamilyOverview | null | undefined
  canEdit: boolean
  onOpen: () => void
  onOpenPatient?: (id: number) => void
}) {
  if (family === undefined) return null
  if (family === null) {
    return canEdit ? (
      <div className="family-line">
        <button type="button" className="link family-add" onClick={onOpen} title="Связать родственников: общий счёт и запись вместе">＋ Семья</button>
      </div>
    ) : null
  }
  const others = (family.members ?? []).filter((m) => m.id !== patientId)
  return (
    <div className="family-line" aria-label="Семья пациента">
      <button type="button" className="chip family-chip" onClick={onOpen} aria-label={`${familyChipText(family)} — открыть семью`}>
        <span aria-hidden="true">👨‍👩‍👧</span> {familyChipText(family)}</button>
      {onOpenPatient && others.map((m) => {
        const about = [roleText(m.role, family.members ?? []), kidAge(m.birthDate)].filter(Boolean).join(' · ')
        return (
          <button key={m.id} type="button" className="chip small family-member-chip" title={m.fullName}
            aria-label={`Карточка: ${m.fullName}`} onClick={() => onOpenPatient(m.id)}>
            <span className="family-initials" aria-hidden="true">{initials(m.fullName)}</span>
            <span>{firstName(m.fullName)}{about ? <span className="hint">, {about}</span> : null}</span>
          </button>
        )
      })}
    </div>
  )
}

/**
 * Общая карточка семьи: название, поколения (бабушки и дедушки, родители, дети) — кто есть кто, возраст, ближайшая запись, последний визит, «пора на осмотр», остаток плана, долг), деньги
 * семьи (аванс, долг, «Оплатить за семью», «Внести аванс семьи», история) и «Записать» — следом за записью этого пациента.
 * Всё считает сервер одним ответом; кого и какие деньги показать — тоже решает он (ассистенту — без денег и чужих).
 */
export function FamilySheet({ patient, whole = false, me, family, canEdit, onClose, onOpenPatient, onBook }: {
  patient: Pick<Patient, 'id'>
  /** Открыли семью из списка семей, а не из чьей-то карточки: «эта карточка» и «следом» ни к кому */
  whole?: boolean
  me: Me
  /** null — пациент ещё не в семье: окно сразу предлагает связать родственника */
  family: FamilyOverview | null
  canEdit: boolean
  onClose: () => void
  onOpenPatient?: (id: number) => void
  onBook?: (p: Patient, preset?: BookPreset) => void
}) {
  const client = useQueryClient()
  const [form, setForm] = useState<'pay' | 'advance' | 'add' | 'rename' | null>(family ? null : 'add')
  const [all, setAll] = useState(false)
  const refresh = () => {
    void client.invalidateQueries({ queryKey: ['family'] })
    void client.invalidateQueries({ queryKey: ['families'] })
  }
  if (!family) {
    return (
      <Sheet label="Семья" title="Семья" onClose={onClose}>
        <p className="hint">Мама платит за детей? Свяжите родственников: в карточке будет видна вся семья, долги и общий аванс — вместе,
          закрываются одной оплатой.</p>
        <AddRelative patient={patient} onDone={() => { refresh(); onClose() }} />
      </Sheet>
    )
  }
  const members = family.members ?? []
  const money = family.money
  const history = money?.history ?? []
  const shown = all ? history : history.slice(0, 6)
  const book = whole ? undefined : family.bookNext
  const doctorName = (id?: number) => (me.doctors ?? []).find((d) => d.id === id)?.fullName
  const current = members.find((m) => m.id === patient.id)
  const groups = generations(members)
  const kids = groups.find((g) => g.title === 'Дети')?.members.length ?? 0
  const debtors = members.filter((m) => (m.debtSom ?? 0) > 0)

  return (
    <Sheet label={family.name ?? 'Семья'} wide onClose={onClose}
      title={<span className="family-title">{family.name}<span className="hint">{peopleText(members.length)}{kids > 0 && kids < members.length ? `, детей: ${kids}` : ''}</span>
        {canEdit && form !== 'rename' && <button type="button" className="btn ghost small" aria-label="Переименовать семью" title="Переименовать"
          onClick={() => setForm('rename')}>✏️</button>}</span>}>
      <div className="family-view">
        {form === 'rename' && <RenameFamily family={family} onDone={() => { setForm(null); refresh() }} />}

        {book && onBook && current?.next && (
          <p className="hint family-book-hint">Пришли вместе? После записи этой карточки ({current.next.startAt ? shortDate(current.next.startAt, true) : ''})
            свободно <b className="num">{book.date ? `${shortDay(book.date)}, ` : ''}{clock(book.minutes)}</b>{doctorName(book.doctorId) ? ` у ${doctorName(book.doctorId)}` : ''} —
            «Записать в {clock(book.minutes)}» у того, кого записать.</p>
        )}
        {canEdit && <RoleGuess family={family} />}
        {groups.map((g) => (
        <section key={g.title} className="family-group" aria-label={g.title}>
        <h4>{g.title}</h4>
        <ul className="family-members-list">
          {g.members.map((m) => (
            <MemberCard key={m.id} m={m} family={family} canEdit={canEdit} current={!whole && m.id === patient.id} showMoney={money != null}
              onOpen={onOpenPatient && (whole || m.id !== patient.id) ? () => { onClose(); onOpenPatient(m.id) } : undefined}
              onBook={onBook && (whole || m.id !== patient.id) ? () => {
                onClose()
                onBook({ id: m.id, fullName: m.fullName ?? '', telegram: false, birthDate: m.birthDate },
                  book && !sameDay(m, book.date) ? { doctorId: book.doctorId, date: book.date, minutes: book.minutes } : undefined)
              } : undefined}
              bookLabel={book && !sameDay(m, book.date) ? `Записать в ${clock(book.minutes)}` : '＋ Записать'} />
          ))}
        </ul>
        </section>
        ))}
        {canEdit && form !== 'add' && <button type="button" className="link" onClick={() => setForm('add')}>＋ Добавить родственника</button>}
        {form === 'add' && <AddRelative patient={patient} onDone={() => { setForm(null); refresh() }} />}

        {money && (
          <section className="family-money" aria-label="Деньги семьи">
            <h4>Деньги семьи</h4>
            <div className="family-money-tiles">
              <div className="family-tile">
                <span className="hint">Аванс семьи</span>
                <b className={`num${money.advanceSom > 0 ? ' tone-ok' : ''}`}>{somText(money.advanceSom)}</b>
              </div>
              <div className="family-tile">
                <span className="hint">Долг семьи</span>
                <b className={`num${money.debtSom > 0 ? ' tone-bad' : ''}`}>{somText(money.debtSom)}</b>
                {debtors.length > 0 && (
                  <span className="hint small family-debtors">{debtors.map((m) => `${firstName(m.fullName)} ${somText(m.debtSom!)}`).join(' · ')}</span>
                )}
              </div>
            </div>
            {form !== 'pay' && form !== 'advance' && (
              <div className="actions">
                {money.debtSom > 0 && <button type="button" className="btn primary" onClick={() => setForm('pay')}>Оплатить за семью</button>}
                {takesAdvance(me) && <button type="button" className="btn" onClick={() => setForm('advance')}>＋ Внести аванс семьи</button>}
              </div>
            )}
            {form === 'pay' && <FamilyPay familyId={family.id} total={money.debtSom} advance={money.advanceSom} onDone={() => { setForm(null); refresh() }} />}
            {form === 'advance' && <AdvanceForm patientId={patient.id} kind="in" balance={money.advanceSom} onDone={() => { setForm(null); refresh() }} />}
            {history.length > 0 && (
              <>
                <h4>История денег</h4>
                <ul className="cash-day-list advance-history" aria-label="История денег семьи">
                  {shown.map((e, i) => (
                    <li key={`${e.at}-${i}`}>
                      <span className="when num">{e.at ? dayMonth(e.at) : ''}</span>
                      <span className="what">{entryText(e)}<span className="hint"> · {e.patient}</span>{e.by ? <span className="hint"> · {e.by}</span> : null}</span>
                      <span className={`sum num${e.kind === 'PAYMENT' || e.amountSom > 0 ? ' tone-ok' : ' tone-bad'}`}>
                        {e.kind === 'PAYMENT' ? '' : e.amountSom > 0 ? '+' : '−'}{somText(Math.abs(e.amountSom))}</span>
                    </li>
                  ))}
                </ul>
                {history.length > shown.length && <button type="button" className="link" onClick={() => setAll(true)}>Вся история ({history.length})</button>}
              </>
            )}
          </section>
        )}
      </div>
    </Sheet>
  )
}

/** Член семьи карточкой: кружок с инициалами, имя, роль и возраст, запись и визит, «пора на осмотр»; снизу — план, долг и запись. */
function MemberCard({ m, family, canEdit, current, showMoney, onOpen, onBook, bookLabel }: {
  m: FamilyMember
  family: FamilyOverview
  canEdit: boolean
  current: boolean
  showMoney: boolean
  onOpen?: () => void
  onBook?: () => void
  bookLabel: string
}) {
  const years = ageYears(m.birthDate)
  const kid = years != null && years < 18
  const role = roleText(m.role, family.members ?? [])
  const about = [canEdit ? null : role, years != null ? yearsText(years) : null, current ? 'эта карточка' : null].filter(Boolean).join(' · ')
  return (
    <li className={current ? 'family-member-row current' : 'family-member-row'}>
      <span className={kid ? 'family-avatar kid' : 'family-avatar'} aria-hidden="true">{initials(m.fullName)}</span>
      <div className="family-member-body">
        <div className="family-member-name">
          {onOpen ? <button type="button" className="link" onClick={onOpen}>{m.fullName}</button> : <b>{m.fullName}</b>}
        </div>
        <div className="family-member-who">{canEdit && <RolePick family={family} m={m} />}{about && <span className="hint">{about}</span>}</div>
        <div className="family-member-facts hint">
          {m.next ? <span className="tone-ok">Запись: <span className="num">{m.next.startAt ? shortDate(m.next.startAt, true) : ''}</span>{m.next.doctor ? ` · ${m.next.doctor}` : ''}</span>
            : <span>Не записан</span>}
          {m.lastVisit && <span> · был {shortDate(m.lastVisit)}</span>}
          {m.checkupDue && <span className="chip small family-checkup">Пора на осмотр{m.checkupOn ? ` с ${dayMonth(m.checkupOn)}` : ''}</span>}
        </div>
      </div>
      <div className="family-member-side">
        {showMoney && (m.planLeftSom ?? 0) > 0 && <span className="hint num" title="Осталось по плану лечения">план {somText(m.planLeftSom!)}</span>}
        {showMoney && (m.debtSom ?? 0) > 0 && <span className="num tone-bad">долг {somText(m.debtSom!)}</span>}
        {onBook && <button type="button" className="btn small" onClick={onBook}>{bookLabel}</button>}
      </div>
    </li>
  )
}

/** Переименовать семью: «Семья Маматовых» → «Маматовы (Бакыт)». */
function RenameFamily({ family, onDone }: { family: FamilyOverview; onDone: () => void }) {
  const [name, setName] = useState(family.name ?? '')
  const save = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.PUT('/api/families/{id}', { params: { path: { id: family.id } }, body: { name: name.trim() } })),
    onSuccess: onDone,
  })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    save.mutate()
  }
  return (
    <form className="form sub-form" aria-label="Название семьи" onSubmit={submit}>
      <label className="field"><span>Название семьи</span>
        <input value={name} maxLength={100} autoFocus onChange={(e) => setName(e.target.value)} /></label>
      {save.error && <p className="error" role="alert">{save.error.fieldErrors.name ?? save.error.message}</p>}
      <div className="actions">
        <button type="submit" className="btn primary" disabled={save.isPending || !name.trim()}>Сохранить</button>
        <button type="button" className="btn ghost" onClick={onDone}>Отмена</button>
      </div>
    </form>
  )
}

/**
 * Оплата приёма: пациент в семье, у которой есть аванс или долги, — строка «👨‍👩‍👧 Аванс семьи: N сом · Долг семьи: M сом»
 * и действия: «Оплатить с аванса семьи» (выбирает способ «С аванса» в форме ниже) и «Оплатить за всю семью» (одна сумма
 * закрывает долги родных, старые первыми). Долг семьи — без долга этого же приёма: его закрывает сама форма.
 */
export function FamilyPayLine({ patientId, me, enabled, ownDebt = 0, onFromAdvance }: {
  patientId: number
  me: Me
  enabled: boolean
  /** Долг этого приёма (доплата) — уже в форме, в «Долг семьи» его не считаем */
  ownDebt?: number
  onFromAdvance?: () => void
}) {
  const family = useFamilyOverview(patientId, enabled && seesAdvance(me))
  const [paying, setPaying] = useState(false)
  const f = family.data
  const money = f?.money
  if (!f || !money) return null
  const debt = Math.max(money.debtSom - ownDebt, 0)
  if (money.advanceSom <= 0 && debt <= 0) return null
  return (
    <div className="family-pay-line" role="note" aria-label="Деньги семьи">
      <p><span aria-hidden="true">👨‍👩‍👧</span> {f.name}:{' '}
        {money.advanceSom > 0 && <>аванс семьи <b className="num">{somText(money.advanceSom)}</b></>}
        {money.advanceSom > 0 && debt > 0 && ' · '}
        {debt > 0 && <>долг семьи <b className="num">{somText(debt)}</b></>}
      </p>
      {!paying && (
        <div className="actions">
          {money.advanceSom > 0 && onFromAdvance && <button type="button" className="link" onClick={onFromAdvance}>Оплатить с аванса семьи</button>}
          {debt > 0 && <button type="button" className="link" onClick={() => setPaying(true)}>Оплатить за всю семью</button>}
        </div>
      )}
      {paying && <FamilyPay familyId={f.id} total={money.debtSom} advance={money.advanceSom} onDone={() => setPaying(false)} />}
    </div>
  )
}
