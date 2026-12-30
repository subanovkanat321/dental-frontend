import { EmptyState } from '../../layout/EmptyState'
import { LineIcon } from '../../layout/LineIcon'
import { ageYears, yearsText } from '../../lib/age'
import { dateOf } from '../../lib/time'
import { dateYear, whenAt } from '../i18n'
import { AddRelative } from './AddRelative'
import { useInClinic, useSmile } from './data'
import { errorText, type Ctx } from './model'
import { callName } from './names'
import { familyTitle, peopleOf, relationKey, type Person } from './people'
import { PaAvatar, PaCard, PaPage, PaStatus } from './ui'

/**
 * «Семья»: у кого когда приём и пора ли на осмотр — и записать любого из них в одно нажатие. Люди — сам, родственники, которых
 * он записывает, и подопечные клиники (их записывает она). Взрослых со своим Telegram здесь нет: свои приёмы видят только они.
 */
export function Family({ ctx, add = false }: { ctx: Ctx; add?: boolean }) {
  const { me, t } = ctx
  const people = peopleOf(me, useSmile().data)
  if (add && me.hasCard) return <AddRelative ctx={ctx} />
  const count = (me.relatives ?? []).length
  const room = count < me.maxRelatives
  const openAdd = () => ctx.go({ name: 'family', add: true })
  // «Добавить» — одна: у одного — крупным приглашением под своей карточкой, в семье — кнопкой у заголовка
  const alone = people.length < 2
  return (
    <PaPage title={(!alone && ctx.lang === 'ru' && familyTitle(me.fullName ?? '')) || t('paFamily')} sub={t('paFamilySub')} className="pa-family-page"
      actions={me.hasCard && room && !alone && <button type="button" className="btn" onClick={openAdd}><LineIcon name="plus" size={18} />{t('paAdd')}</button>}>
      {!me.hasCard && alone ? (
        <EmptyState title={t('paFamilyHint')} action={me.bookingEnabled && <button type="button" className="btn primary" onClick={() => ctx.go({ name: 'book' })}>{t('paBook')}</button>}>{t('paAddFirst')}</EmptyState>
      ) : (
        <>
          <ul className="pa-family">{people.map((p, i) => <PersonCard key={p.key} ctx={ctx} p={p} n={i} />)}</ul>
          {me.hasCard && room && alone && <AddInvite ctx={ctx} />}
          {me.hasCard && !room && <p className="pa-hint">{t('paAddLimit', { n: count })}</p>}
        </>
      )}
    </PaPage>
  )
}

/** «Ребёнок · 8 лет» — кем приходится и сколько лет; дети — по дате рождения, у взрослых возраст не пишем. */
function noteOf(ctx: Ctx, p: Person): string {
  const { t, lang } = ctx
  const years = ageYears(p.birthDate)
  const age = p.kind !== 'self' && years != null && years < 18 ? (lang === 'ky' ? t('paYearsKy', { n: years }) : yearsText(years)) : ''
  const key = relationKey(p, (ageYears(ctx.me.birthDate) ?? 99) < 18)
  const who = p.kind === 'self' ? t('paYou') : p.kind === 'ward' ? t('profileWard') : key ? t(key) : ''
  return [who, age].filter(Boolean).join(' · ')
}

/** Записать этого человека: пора на осмотр — в ту клинику, где он лечится, иначе — в выбранную. Подопечных записывает клиника. */
function useBookPerson(ctx: Ctx, p: Person) {
  const open = useInClinic(ctx)
  const own = p.kind === 'self' || p.kind === 'relative'
  const c = p.checkup?.state === 'DUE' && p.checkup.canBook ? p.checkup : undefined
  const can = ctx.me.bookingEnabled && own
  return {
    can, busy: open.isPending, error: open.error,
    start: () => open.mutate({ clinicId: c?.clinicId, here: c?.current ?? true, to: { name: 'book', forName: p.kind === 'self' ? undefined : p.name } }),
    openVisit: () => p.next && open.mutate({ clinicId: p.next.clinicId, here: p.next.here, to: { name: 'booking', id: p.next.id } }),
  }
}

function PersonCard({ ctx, p, n }: { ctx: Ctx; p: Person; n: number }) {
  const { me, t, lang } = ctx
  const book = useBookPerson(ctx, p)
  const name = p.name || t('forMe')
  const due = p.checkup?.state === 'DUE'
  return (
    <li>
      <article className="pa-card pa-person" aria-label={name}>
        <header>
          <PaAvatar name={name} n={n} size="lg" />
          <div><h2>{name}</h2><p className="pa-hint">{noteOf(ctx, p)}</p></div>
        </header>
        {p.next ? (
          <button type="button" className="pa-person-next" aria-label={t('paOpenVisit', { name })} disabled={book.busy} onClick={book.openVisit}>
            <LineIcon name="calendar" size={20} />
            <span><strong>{whenAt(lang, p.next.startAt)}</strong><span className="pa-hint">{[p.next.serviceName || t('defaultService'), p.next.doctorName].filter(Boolean).join(' · ')}</span></span>
            <PaStatus status={p.next.status} t={t} />
          </button>
        // Приёмы подопечных сервер сюда не отдаёт — «Записи нет» было бы неправдой
        ) : p.kind !== 'ward' && <p className="pa-person-none"><LineIcon name="calendar" size={20} />{t('familyNoVisit')}</p>}
        <dl className="pa-facts">
          {p.last && <div><dt>{t('paLastVisit')}</dt><dd>{dateYear(lang, dateOf(p.last.startAt!))}</dd></div>}
          {p.checkup?.dueOn && (due || p.checkup.state === 'LATER') && (
            <div className={due ? 'is-due' : undefined}><dt>{t('paCheckup')}</dt><dd>{due ? t('paCheckupDue') : t('paCheckupOn', { date: dateYear(lang, p.checkup.dueOn) })}</dd></div>
          )}
        </dl>
        {(book.can || p.last) && (
          <div className="pa-person-actions">
            {book.can && <button type="button" className={due || !p.next ? 'btn primary' : 'btn'} disabled={book.busy} aria-label={t('paBookOf', { name })} onClick={book.start}>{p.kind === 'self' ? t('paBook') : t('familyBook')}</button>}
            {p.last && <button type="button" className="btn" aria-label={t('paHistoryOf', { name })} onClick={() => ctx.go({ name: 'visits', past: true, who: p.key })}>{t('paHistory')}</button>}
          </div>
        )}
        {book.error && <p className="error" role="alert">{errorText(t, book.error, me.clinicContact)}</p>}
      </article>
    </li>
  )
}

/** Приглашение добавить первого близкого: ребёнка или родителя, кого записывают со своего телефона. */
function AddInvite({ ctx }: { ctx: Ctx }) {
  return (
    <button type="button" className="pa-add is-tall" onClick={() => ctx.go({ name: 'family', add: true })}>
      <LineIcon name="family" size={24} /><span><strong>{ctx.t('paAdd')}</strong><span className="pa-hint">{ctx.t('paAddHint')}</span></span>
    </button>
  )
}

/** «Семья» на главной — коротко: кто и когда; нажатие — приём или запись. alone — семьи ещё нет: приглашение добавить. */
export function FamilyStrip({ ctx, people, alone }: { ctx: Ctx; people: Person[]; alone: boolean }) {
  const { me, t } = ctx
  if (alone) {
    return me.hasCard && me.bookingEnabled ? <AddInvite ctx={ctx} /> : null
  }
  return (
    <PaCard title={t('paFamily')} icon="family" tone="family" more={<button type="button" className="link" onClick={() => ctx.go({ name: 'family' })}>{t('paWholeFamily')}</button>}>
      <ul className="pa-strip">{people.map((p, i) => <StripRow key={p.key} ctx={ctx} p={p} n={i} />)}</ul>
    </PaCard>
  )
}

function StripRow({ ctx, p, n }: { ctx: Ctx; p: Person; n: number }) {
  const { t, lang } = ctx
  const book = useBookPerson(ctx, p)
  const name = p.name || t('forMe')
  const due = p.checkup?.state === 'DUE'
  return (
    <li>
      <PaAvatar name={name} n={n} />
      <span className="pa-row-text">
        <strong>{p.kind === 'self' ? t('forMe') : callName(name)}</strong>
        <span className={due && !p.next ? 'pa-hint is-due' : 'pa-hint'}>
          {p.next ? whenAt(lang, p.next.startAt) : p.kind === 'ward' ? t('paWardNote') : due ? t('smileDue') : t('familyNoVisit')}
        </span>
      </span>
      {p.next
        ? <button type="button" className="btn small" disabled={book.busy} aria-label={`${t('homeDetails')}: ${name}`} onClick={book.openVisit}>{t('homeDetails')}</button>
        : book.can && <button type="button" className="btn small" disabled={book.busy} aria-label={t('paBookOf', { name })} onClick={book.start}>{t('familyBook')}</button>}
    </li>
  )
}
