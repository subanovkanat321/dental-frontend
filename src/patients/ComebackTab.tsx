import { sourceText, useSources } from '../lib/sources'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { EditButton } from '../layout/EditButton'
import { EmptyState } from '../layout/EmptyState'
import { OneBanner } from '../layout/TodayTop'
import { Loading, Spinner } from '../layout/Loading'
import { HeadTools, SubHelp } from '../layout/PageHead'
import { Segments, type SegmentOption } from '../layout/Segments'
import { DoctorFilter } from '../layout/DoctorFilter'
import { doctorOptions } from '../layout/doctorOptions'
import { Sheet } from '../layout/Sheet'
import { ask } from '../lib/confirm'
import { plural } from '../lib/plural'
import { haptic, openLink } from '../lib/telegram'
import { agoText, recentlyInvited, whatsappUrl } from '../lib/texts'
import { comebackCardInHash, setComebackCardInHash } from '../lib/route'
import { myDoctorDefault } from '../lib/roles'
import { useMedia } from '../lib/useMedia'
import { useSectionActive } from '../lib/section'
import { addDays, shortDate, somText, todayIn } from '../lib/time'
import { dueText, monthsText } from '../clinic/services'
import { ContactMenu } from '../schedule/ContactMenu'
import { talkItems } from '../schedule/contactItems'
import { TaskDialog } from '../tasks/TaskDialog'
import { usePatientTags } from '../tags/tags'
import { CalmRow, RowMenu } from './CalmList'
import { doctorPreset } from './doctorPreset'
import { AutoInvitesLine, AutoInvitesSheet } from './AutoInvites'
import { useAutoInvites } from './autoInvitesQuery'
import { DroppedList } from './DroppedList'
import { GroupCall, MessageProgress } from './GroupCall'
import { GroupEditor } from './GroupEditor'
import {
  GROUPS, READY_HINT, filterText, patientsText, useGroups, useMembers, type GroupItem, type Members,
} from './groupsModel'
import { COMEBACK_CARDS, keyOfSlug, refOfCard, slugOf, sourceOf, type BoardFilter, type CardKey, type FixedCard } from './comebackCards'
import { daysSince, planPatients, seesPlans, usePlanBoard, usePlanTotals } from './planWaiting'
import './comeback.css'
import './groups.css'
import { whenHistorySettled } from '../lib/back'

type Me = Schemas['BookingViewsMe']
type Candidate = Schemas['ComebacksCandidate']
type Reason = NonNullable<Candidate['reason']>
type Patient = Schemas['PatientView']
type Cancelled = NonNullable<Candidate['cancelled']>
type Member = Schemas['SegmentServiceMember']

/** «Записать» из «Отменили»: тот же врач, та же услуга и длительность, что у отменённой записи. */
/** date и minutes — «Записать ещё одного члена семьи»: свободное время сразу после записи пациента (окно «Семья») */
export type BookPreset = { doctorId?: number; serviceId?: number; duration?: number; date?: string; minutes?: number }

const REASONS: Record<Reason, string> = {
  PLAN: 'Лечение не закончено',
  CANCELLED: 'Отменил запись',
  NO_SHOW: 'Неявка',
  RECALL: 'Пора на осмотр',
}

/** «отменил пациент в боте · 3 дня назад» — кто и когда (V160). */
function cancelledText(c: Cancelled): string {
  const who = c.source === 'PATIENT' ? 'отменил пациент в боте'
    : c.source === 'STAFF' ? `отменили в клинике${c.by ? ` (${c.by})` : ''}`
      : c.source === 'SYSTEM' ? 'отменено автоматически' : 'отменено'
  return c.at ? `${who} · ${agoText(c.at)}` : who
}

/**
 * «позвали автоматически» — последнее приглашение отправил сам Tish («Настройки → Привлечение пациентов → Позвать снова», V268);
 * иначе — «звали» (у отменивших — «напоминали»).
 */
function invitedVerb(c: Candidate): string {
  if (c.invitedAuto) return 'позвали автоматически'
  return c.reason === 'CANCELLED' ? 'напоминали' : 'звали'
}

/** «звали 3 дня назад · всего 2 раза» / «ещё не звали»: когда последний раз и сколько раз (comeback_invite). */
function invitedText(c: Candidate, plain: 'звали' | 'напоминали'): string {
  if (!c.invitedAt) return `ещё не ${plain}`
  const verb = c.invitedAuto ? 'позвали автоматически' : plain
  const n = c.invites ?? 0
  const times = n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'раза' : 'раз'
  return `${verb} ${agoText(c.invitedAt)}${n > 1 ? ` · всего ${n} ${times}` : ''}`
}

function errorText(e: ApiError | null): string | null {
  return e ? Object.values(e.fieldErrors)[0] ?? e.message : null
}

/** Сколько пациентов за раз. */
const PAGE = 50

/** Телефон — как у `Segments`: карточки — одной строкой с листом снизу. */
const PHONE = '(max-width: 640px)'

/** Адрес листа «Кого позвал Tish»: #/patients/comeback/tish (ссылка из «Настройки → Позвать снова»). */
const TISH = 'tish'

/** Последняя карточка — не отбор, а действие: «＋ Своя группа». */
const NEW_GROUP = 'NEW'

/** Карточка «кого звать»: значок, название, пояснение и число; `keep` — показывать и пустой (свои группы). */
type Card = { key: CardKey; icon: string; name: string; hint: string; count?: string; n?: number; keep?: boolean }

/**
 * «Пациенты → Позвать снова» — одна вкладка вместо трёх (2026-11-24, владелец: «есть позвать снова, есть бросили
 * лечение и есть группы — это же одни и те же люди»). Сверху — карточки «кого звать» с числом (comebackCards.ts), под
 * ними — пациенты выбранной карточки: в строке «Пригласить» (готовый текст в Telegram или WhatsApp) или «📞 Связаться»,
 * в «⋯» — то, что подходит строке. «Позвать всех N» — задачи на обзвон или сообщение группе (GroupCall). Внизу свёрнуто —
 * «вернулись после приглашения» и «Что уже делали». Права — как были: считает и решает сервер.
 */
/** Подсказка руководителю там, где зовут руками: пусть Tish зовёт сам. Пока автоматика выключена. */
function AutoInviteHint() {
  const settings = useQuery({ queryKey: ['comeback-auto'], queryFn: () => unwrap(api.GET('/api/clinic/comeback-auto')), retry: false })
  if (!settings.data?.settings || settings.data.settings.enabled) return null
  return <OneBanner banners={[{ id: 'comeback-auto', icon: '📨', title: 'Пусть Tish зовёт сам',
    text: 'Раз в день напишет в бот тем, кого пора позвать.', href: '#/settings/attract/comeback-auto', cta: 'Настроить' }]} />
}

export function ComebackTab({ me, onOpen, onBook, canEditServices = false }: {
  me: Me
  onOpen: (patientId: number) => void
  onBook: (p: Patient, preset?: BookPreset) => void
  canEditServices?: boolean
}) {
  const client = useQueryClient()
  const phone = useMedia(PHONE)
  // Карточка — из адреса (#/patients/comeback/dropped: старые ссылки «Бросили лечение», закладки); без неё — «💎 План есть,
  // не записались», если там кто-то есть (2026-12-05, владелец: «их — первыми»), иначе «Все»
  const [picked, choose] = useState<CardKey | null>(() => keyOfSlug(comebackCardInHash()) ?? (doctorPreset() != null ? 'PLAN' : null))
  const totals = usePlanTotals(me)
  const planned = totals.data?.allPatients ?? 0
  const filter: CardKey = picked ?? (planned > 0 ? 'PLAN' : 'ALL')
  // Карточку не выбирали и в адресе её нет — показываем только карточки (список — после выбора)
  const overview = picked == null
  // Отборы карточки «План есть»: врач (кто видит всю клинику), давно ли был, звали ли, остаток плана
  // Врач у «План есть» — по умолчанию вся клиника (руководитель видит, сколько стоит вернуть всем; врачу сервер и так даёт своих)
  const [planDoctor, setPlanDoctor] = useState<number | null>(() => doctorPreset() ?? null)
  // «📨 Отправлен» внутри «План есть» (2026-12-10: бывшая карточка «План отправлен») — только кому отправили план
  const [planSent, setPlanSent] = useState(false)
  const [limit, setLimit] = useState(PAGE)
  // Врач в своих группах — по умолчанию свой (руководитель-врач), «Все врачи» — выбором
  const myDoctor = me.admin || me.reception ? myDoctorDefault(me) : null
  const [doctorId, setDoctorId] = useState<number | null>(myDoctor)
  const [editing, setEditing] = useState<GroupItem | 'new' | null>(null)
  const [calling, setCalling] = useState(false)
  const [message, setMessage] = useState<number | null>(null)
  // «Кого позвал Tish» — лист поверх; из «Настроек» — адресом #/patients/comeback/tish (карточка при этом прежняя)
  const [tishList, setTishList] = useState(() => comebackCardInHash() === TISH)
  const autoInvites = useAutoInvites()
  // Вкладка жила скрытой (открыты «Настройки»), и по ссылке «Кого позвал Tish ›» раздел просто стал видимым — открыть лист
  const active = useSectionActive()
  const [wasActive, setWasActive] = useState(active)
  if (active !== wasActive) {
    setWasActive(active)
    if (active && comebackCardInHash() === TISH) setTishList(true)
  }
  const closeTish = () => {
    setTishList(false)
    whenHistorySettled(() => { if (comebackCardInHash() === TISH) setComebackCardInHash(picked ? slugOf(picked) : null) })
  }
  const setFilter = (f: CardKey) => {
    choose(f)
    setLimit(PAGE)
    setDoctorId(myDoctor)
    // Адрес — после того, как лист выбора на телефоне снимет свою запись истории: иначе его шаг «назад» возвращал
    // прежний адрес, и hashchange ставил карточку обратно («Все») — фильтр будто не работал (2026-11-26)
    whenHistorySettled(() => setComebackCardInHash(slugOf(f)))
  }
  // Карточку сменили адресом, пока вкладка открыта (совет «Бросили лечение», ссылка «Открыть список») — показать её
  // (QA 2026-11-25: список оставался прежним, а в адресе — другая карточка)
  useEffect(() => {
    const onHash = () => {
      const [name, item] = window.location.hash.replace(/^#\/?/, '').split('/')
      if (name !== 'patients' || item !== 'comeback') return
      if (comebackCardInHash() === TISH) {
        setTishList(true)
        return
      }
      const next = keyOfSlug(comebackCardInHash()) ?? (doctorPreset() != null ? 'PLAN' : null)
      if (next === picked) return
      choose(next)
      setLimit(PAGE)
      setDoctorId(myDoctor)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [picked, myDoctor])
  const source = sourceOf(filter)
  const ref = refOfCard(filter)

  // Ни у одной услуги нет своего срока профосмотра — подсказать, где он задаётся
  const services = useQuery({ queryKey: ['service-types'], queryFn: () => unwrap(api.GET('/api/service-types')), enabled: canEditServices })
  const noServiceTerms = services.isSuccess && services.data.length > 0 && !services.data.some((s) => s.recallMonths != null)
  const today = todayIn()
  const result = useQuery({
    queryKey: ['comebacks', 'result', today],
    queryFn: () => unwrap(api.GET('/api/comebacks/result', { params: { query: { from: addDays(today, -29), to: today } } })),
  })
  // Список «Позвать снова» — и для чисел на карточках: у других карточек — первая страница «Все» (тот же ключ кэша)
  const boardFilter: BoardFilter = source === 'board' ? (filter as BoardFilter) : 'ALL'
  const boardLimit = source === 'board' ? limit : PAGE
  const board = useQuery({
    queryKey: ['comebacks', 'board', boardFilter, boardLimit],
    queryFn: () => unwrap(api.GET('/api/comebacks', { params: { query: { filter: boardFilter, limit: boardLimit } } })),
    // Сменили отбор или «Показать ещё» — прежний список на экране, пока грузится новый
    placeholderData: keepPreviousData,
  })
  const plans = usePlanBoard({ doctorId: planDoctor, limit, sent: planSent },
    source === 'plans' && seesPlans(me))
  const groups = useGroups()
  // Группа карточки: у «Не были 6+», «Долга», «Дня рождения» и своих — сам список; у остальных — число и тексты для «Позвать всех»
  // У «План есть» — врач её отбора: «Позвать всех» зовёт тех же, кого видно (без «Отправлен» — группа шире, это видно по числу)
  const members = useMembers(ref, source === 'plans' ? planDoctor : doctorId, source === 'group' ? limit : 0)
  const tags = usePatientTags()
  // «Не звать» — только в группе «Отменили и не записались»: убрать до новой отмены
  const skip = useMutation<unknown, ApiError, number>({
    mutationFn: (patientId) => unwrap(api.POST('/api/comebacks/{patientId}/skip', { params: { path: { patientId } } })),
    onSuccess: () => {
      haptic('success')
      void client.invalidateQueries({ queryKey: ['comebacks'] })
      void client.invalidateQueries({ queryKey: GROUPS })
    },
    onError: () => haptic('error'),
  })

  const sources = useSources()

  if (board.isPending || (picked == null && totals.isPending && seesPlans(me))) return <Loading />
  if (board.error) return <p className="error">{board.error.message}</p>
  const b = board.data
  const everyone = b.planPatients + b.noShows + b.recalls + b.cancelled
  const ready = (key: string) => groups.data?.ready.find((g) => g.ready === key)?.count
  const doctorName = (id?: number) => me.doctors?.find((d) => d.id === id)?.fullName
  const tagName = (id?: number) => tags.data?.find((t) => t.id === id)?.name
  const sourceName = (id?: number) => (id == null ? undefined : sourceText(sources.data, id))
  const custom = groups.data?.custom ?? []
  const group = filter.startsWith('group-') ? custom.find((g) => `group-${g.groupId}` === filter) : undefined

  const num = (n: number | undefined) => (n == null ? {} : { n, count: String(n) })
  // Значки и названия — COMEBACK_CARDS (их же показывает лист подразделов); здесь — пояснения и числа
  const extra: Record<FixedCard, Pick<Card, 'hint' | 'count' | 'n' | 'keep'>> = {
    PLAN: { hint: 'План лечения не закончен, не записались: давно не были или план отправлен. Дороже остаток — выше', ...num(planned || undefined) },
    ALL: { hint: b.planSom > 0 ? `Все, кого стоит позвать · в планах ${somText(b.planSom)}` : 'Все, кого стоит позвать', ...num(everyone), keep: true },
    DROPPED: { hint: READY_HINT.DROPPED, ...num(ready('DROPPED')) },
    CANCELLED: { hint: READY_HINT.CANCELLED, ...num(b.cancelled) },
    NO_SHOW: { hint: READY_HINT.NO_SHOW, ...num(b.noShows) },
    RECALL: { hint: READY_HINT.RECALL, ...num(b.recalls) },
    LAPSED_6: { hint: READY_HINT.LAPSED_6, ...num(ready('LAPSED_6')) },
    DEBT: { hint: READY_HINT.DEBT, ...num(ready('DEBT')) },
  }
  const cards: Card[] = [
    ...COMEBACK_CARDS.map((c): Card => ({ ...c, ...extra[c.key] })),
    ...custom.map((g): Card => ({ key: `group-${g.groupId!}`, icon: '⭐', name: g.name,
      hint: filterText(g.filter, { doctor: doctorName(g.filter?.doctorId), tag: tagName(g.filter?.tagId), source: sourceName(g.filter?.sourceId) }) || 'Своя группа', ...num(g.count), keep: true })),
  ]
  // Пустые карточки не показываем (кроме выбранной и своих групп); ещё не посчитанные — тоже
  const shown = cards.filter((c) => c.key === filter || c.keep || (c.n ?? 0) > 0)
  const current = cards.find((c) => c.key === filter)
  const pick = (key: string) => {
    if (key === NEW_GROUP) setEditing('new')
    else setFilter(!overview && key === filter && key !== 'ALL' ? 'ALL' : key as CardKey)
  }
  const book = (c: Candidate) => onBook({ id: c.patientId, fullName: c.fullName ?? '', phone: c.phone, telegram: c.telegram },
    c.cancelled ? { doctorId: c.cancelled.doctorId, serviceId: c.cancelled.serviceId, duration: c.cancelled.minutes } : undefined)
  const m = members.data
  // «Позвать всех N»: число — по группе на сервере (то же правило, что у списка карточки)
  const callAll = m && m.total > 0 && (
    <button type="button" className="btn primary group-call-btn" onClick={() => setCalling(true)}>Позвать всех {m.total}</button>
  )
  const r = result.data
  const history = m?.history ?? []
  const doctors = (me.doctors ?? []).filter((d) => d.active !== false)
  // «Врач: …» — у списков групп тем, кто видит всю клинику (врачу сервер и так отдаёт только его пациентов)
  const pickDoctor = (source === 'group' || source === 'plans') && doctors.length > 1 && (me.admin || me.reception)
  const p = plans.data

  const help = (
    <SubHelp title="Позвать снова">Кого стоит позвать — карточками: план есть, а не записались (у кого план отправлен — с датой), бросили лечение, отменили или не пришли и не перезаписались, кому
      пора на осмотр, давно не были, долг и ваши группы. «Пригласить» — готовый текст в Telegram или WhatsApp; записать,
      задача и «Не звать» — в «⋯». «Позвать всех» — задачи на обзвон или сообщение сразу всем (одному пациенту — не чаще раза в неделю).</SubHelp>
  )
  // Карточки «кого звать»: телефон — одна строка с выбранной (лист), компьютер — плитки; пока ничего не выбрано — плитки везде
  const cardsView = (
    <>
      {phone && !overview ? (
        <HeadTools>
          {/* Телефон: одна строка с выбранной карточкой, нажали — лист со всеми (layout/Segments → ChoicePick) */}
          <Segments className="comeback-filter" label="Кого позвать" value={filter as string} onChange={pick}
            options={[...phoneOrder(shown).map((c): SegmentOption<string> => ({ value: c.key, label: c.name, text: c.name, icon: c.icon, name: c.name, hint: c.hint, count: c.count })),
              { value: NEW_GROUP, label: 'Своя группа', icon: '＋', name: 'Своя группа', hint: 'Свои условия: врач, метка, услуга, давность визита' }]} />
        </HeadTools>
      ) : (
        <div className="cb-cards" role="group" aria-label="Кого позвать">
          {shown.map((c) => (
            <button key={c.key} type="button" className="cb-card" aria-pressed={!overview && c.key === filter} title={c.hint} onClick={() => pick(c.key)}>
              <span className="cb-card-icon" aria-hidden="true">{c.icon}</span>
              <span className="cb-card-name">{c.name}</span>
              {c.count != null && <span className="cb-card-count num">{c.count}</span>}
            </button>
          ))}
          <button type="button" className="cb-card cb-card-new" onClick={() => setEditing('new')}>
            <span className="cb-card-icon" aria-hidden="true">＋</span><span className="cb-card-name">Своя группа</span></button>
        </div>
      )}

    </>
  )
  // Зашли в «Позвать снова» без карточки в адресе (2026-12-21, владелец): сначала карточки, а какой-то один список — только после выбора
  if (overview) {
    return (
      <div className="comeback calm-stack">
        {help}
        {cardsView}
        <AutoInvitesLine data={autoInvites.data} onShow={() => setTishList(true)} />
      {me.admin && Boolean(everyone) && <AutoInviteHint />}
        <p className="hint" role="status">Выберите, кого позвать.</p>
        {tishList && <AutoInvitesSheet onClose={closeTish} onOpen={onOpen} />}
        {editing === 'new' && (
          <GroupEditor me={me} onClose={() => setEditing(null)} onSaved={(g) => g.groupId != null && setFilter(`group-${g.groupId}`)} />
        )}
      </div>
    )
  }

  return (
    <div className="comeback calm-stack">
      {help}
      {cardsView}

      <AutoInvitesLine data={autoInvites.data} onShow={() => setTishList(true)} />

      {source === 'board' && (
        <>
          {filter !== 'ALL' && (
            <div className="cb-tools">
              {current && <span className="head-note">{current.hint}</span>}
              {callAll}
            </div>
          )}
          {!everyone ? <EmptyState fill title="Звать некого" />
            : !(b.patients ?? []).length ? <EmptyState fill title="По этому отбору никого" /> : (
              <BoardRows rows={b.patients ?? []} onOpen={onOpen} onBook={book} skip={skip} />
            )}
          {skip.error && <p className="error" role="alert">{errorText(skip.error)}</p>}
          {(b.patients ?? []).length < (b.total ?? 0) && (
            <MoreButton shown={(b.patients ?? []).length} total={b.total ?? 0} busy={board.isFetching} onMore={() => setLimit(limit + PAGE)} />
          )}
          {noServiceTerms && b.recalls > 0 && (filter === 'ALL' || filter === 'RECALL') && (
            <p className="calm-note">Пора на осмотр — по сроку клиники. Сроки по услугам — в{' '}
              <a href="#/clinic/services">Клиника → Услуги и цены</a>.</p>
          )}
        </>
      )}

      {source === 'plans' && (
        <>
          <div className="cb-tools cb-plan-tools">
            {pickDoctor && (
              <DoctorFilter label="Врач" value={planDoctor} onChange={(id) => { setPlanDoctor(id); setLimit(PAGE) }} options={doctorOptions(doctors, { me })} />
            )}
            {p && (p.sent > 0 || planSent) && (
              <button type="button" className="chip cb-sent-chip" aria-pressed={planSent} title="Только кому отправили план с ценами"
                onClick={() => { setPlanSent(!planSent); setLimit(PAGE) }}>📨 Отправлен <span className="num">{p.sent}</span></button>
            )}
            {p && p.total > 0 && (
              <span className="head-note" aria-label="В отборе">
                <b className="num">{planPatients(p.total)}</b> · в планах <b className="num">{somText(p.totalSom)}</b>
              </span>
            )}
            {!planSent && callAll}
          </div>
          {plans.isPending && <Loading />}
          {plans.error && <p className="error">{plans.error.message}</p>}
          {p && p.total === 0 && (
            <EmptyState fill title={p.allPatients === 0 ? 'Все с планом записаны' : 'Никого'}>
              {p.allPatients === 0 ? 'Здесь появятся те, кто получил план лечения и не записался: не был больше 30 дней или ему отправили план.'
                : planSent ? 'Отправленных планов без записи здесь нет.' : 'У этого врача таких нет.'}
            </EmptyState>
          )}
          {p && (p.patients ?? []).length > 0 && <BoardRows rows={p.patients ?? []} onOpen={onOpen} onBook={book} skip={skip} plan />}
          {p && (p.patients ?? []).length < p.total && (
            <MoreButton shown={(p.patients ?? []).length} total={p.total} busy={plans.isFetching} onMore={() => setLimit(limit + PAGE)} />
          )}
        </>
      )}

      {source === 'dropped' && (
        <DroppedList me={me} onOpen={onOpen} onBook={onBook} callAll={(days) => (days === '30' ? callAll : null)} />
      )}

      {source === 'group' && (
        <>
          <div className="cb-tools">
            {pickDoctor && (
              <DoctorFilter label="Врач" value={doctorId} onChange={(id) => { setDoctorId(id); setLimit(PAGE) }} options={doctorOptions(doctors, { me })} />
            )}
            {m && (
              <span className="head-note" aria-label="В группе">
                <b className="num">{patientsText(m.total)}</b>{m.total > 0 && <> · в боте <span className="num">{m.inBot}</span></>}
              </span>
            )}
            {group?.canEdit && <EditButton label={`Изменить группу: ${group.name}`} onClick={() => setEditing(group)} />}
            {callAll}
          </div>
          {members.isPending && <Loading />}
          {members.error && <p className="error">{members.error.message}</p>}
          {m && m.total === 0 && (
            <EmptyState fill title="Сейчас никого">{group ? 'Под условия группы никто не подходит — загляните позже или измените условия.' : 'Загляните позже.'}</EmptyState>
          )}
          {m && m.patients.length > 0 && <MemberRows members={m} onOpen={onOpen} onBook={onBook} />}
          {m && m.patients.length < m.total && (
            <MoreButton shown={m.patients.length} total={m.total} busy={members.isFetching} onMore={() => setLimit(limit + PAGE)} />
          )}
        </>
      )}

      {/* Внизу, свёрнуто: итог приглашений за 30 дней и что уже делали с этой карточкой */}
      {((r && (r.invited > 0 || r.returned > 0)) || history.length > 0) && (
        <details className="cb-more">
          <summary>{history.length > 0 ? 'Что уже делали и кто вернулся' : 'Кто вернулся после приглашения'}</summary>
          {/* То же правило, что «Пациенты от Tish → Вернули»: записались за эти 30 дней не позже 30 дней после приглашения
              (позвать могли и раньше) — поэтому не «X из Y», а два числа рядом */}
          {r && (r.invited > 0 || r.returned > 0) && (
            <p className="calm-note" aria-label="Tish вернул">
              Tish вернул за 30 дней: <b>{r.returned} {plural(r.returned, 'пациента', 'пациентов', 'пациентов')}</b>
              {' '}— записались не позже 30 дней после приглашения · позвали <b>{r.invited}</b>
              {r.returnedPlanSom > 0 && <> · в их планах <b className="num">{somText(r.returnedPlanSom)}</b></>}
              {r.paidSom > 0 && <> · уже оплачено <b className="num">{somText(r.paidSom)}</b></>}
            </p>
          )}
          {history.length > 0 && (
            <section className="calm-day" aria-label="Что уже делали">
              <h3>Что уже делали: {current?.name ?? m?.name}</h3>
              <ul className="calm-list">
                {history.map((h) => (
                  <CalmRow key={h.id} open={h.kind === 'MESSAGE' ? () => setMessage(h.id) : null}
                    name={h.kind === 'MESSAGE' ? 'Сообщение' : 'Задачи на обзвон'}
                    sub={`${shortDate(h.at, true)} · ${h.by}${h.skipped ? ` · пропущено ${h.skipped}` : ''}`}
                    meta={(
                      <>
                        <span className="calm-meta-strong">{h.kind === 'MESSAGE' ? 'дошло' : 'задач'} <span className="num">{h.reached}</span></span>
                        <span>записались <span className="num">{h.booked}</span></span>
                      </>
                    )} />
                ))}
              </ul>
              <p className="calm-note">«Записались» — сколько из них записались в течение 30 дней после сообщения или задачи.</p>
            </section>
          )}
        </details>
      )}

      {calling && m && ref && (
        <GroupCall group={{ ...ref, doctorId: (source === 'group' ? doctorId : source === 'plans' ? planDoctor : null) ?? undefined }} members={m} onClose={() => setCalling(false)} />
      )}
      {tishList && <AutoInvitesSheet onClose={closeTish} onOpen={onOpen} />}
      {message != null && (
        <Sheet label="Сообщение группе" title="Сообщение группе" onClose={() => setMessage(null)} wide>
          <MessageProgress id={message} />
        </Sheet>
      )}
      {editing === 'new' && (
        <GroupEditor me={me} onClose={() => setEditing(null)} onSaved={(g) => g.groupId != null && setFilter(`group-${g.groupId}`)} />
      )}
      {editing && editing !== 'new' && (
        <GroupEditor me={me} group={editing} onClose={() => setEditing(null)} onDeleted={() => setFilter('ALL')} />
      )}
    </div>
  )
}

function MoreButton({ shown, total, busy, onMore }: { shown: number; total: number; busy: boolean; onMore: () => void }) {
  return (
    <button type="button" className="btn comeback-more" disabled={busy} onClick={onMore}>
      {busy ? <><Spinner />Загрузка…</> : `Показать ещё (${Math.min(PAGE, total - shown)} из ${total - shown})`}</button>
  )
}

/** Список «Позвать снова»: «Пригласить» / «Напомнить» в строке; «Записать» и «Не звать» (у отменивших) — в «⋯». */
function BoardRows({ rows, onOpen, onBook, skip, plan = false }: {
  rows: Candidate[]
  onOpen: (patientId: number) => void
  onBook: (c: Candidate) => void
  skip: ReturnType<typeof useMutation<unknown, ApiError, number>>
  /** «💎 План есть, не записались»: справа — остаток плана, сколько дней не был и звали ли после визита; кнопка — «Позвать» */
  plan?: boolean
}) {
  const [inviting, setInviting] = useState<number | null>(null)
  return (
    <ul className="calm-list" aria-label="Кого вернуть">
      {rows.map((c) => (
        <CalmRow key={c.patientId} open={inviting !== c.patientId && (() => onOpen(c.patientId))} name={c.fullName}
          flags={(c.planAgreedAt || (c.urgent ?? 0) > 0 || (plan && c.planSentAt)) && (
            <>
              {/* Срочность (V267): в плане остались «🔴 Срочно» — такие пациенты сверху (сортирует сервер) */}
              {(c.urgent ?? 0) > 0 && <span className="chip calm-flag s-bad" title="В плане несделанные срочные этапы — их лучше не откладывать">🔴 есть срочное</span>}
              {/* «План есть»: кому отправили план — дата (2026-12-10, бывшая карточка «📨 План отправлен») */}
              {plan && c.planSentAt && <span className="chip calm-flag s-quiet">{sentText(c.planSentAt)}</span>}
              {c.planAgreedAt && <span className="chip calm-flag s-ok">План согласован</span>}
            </>
          )}
          sub={reasonLine(c)}
          meta={plan ? <PlanMeta c={c} /> : (c.planSom > 0 || c.invitedAt) && (
            <>
              {c.planSom > 0 && <span className="num calm-meta-strong">{somText(c.planSom)}</span>}
              {c.invitedAt && <span>{invitedVerb(c)} {agoText(c.invitedAt)}</span>}
            </>
          )}
          action={inviting !== c.patientId && (
            <button type="button" className="btn" onClick={() => void again(c).then((ok) => ok && setInviting(c.patientId))}>
              {plan ? 'Позвать' : c.reason === 'CANCELLED' ? 'Напомнить' : 'Пригласить'}</button>
          )}
          menu={inviting !== c.patientId && (
            <RowMenu label={`Ещё: ${c.fullName ?? 'пациент'}`} items={[
              { label: c.planAgreedAt ? 'Записать на первый этап' : 'Записать', onSelect: () => onBook(c) },
              ...(c.reason === 'CANCELLED' ? [{ label: 'Не звать', disabled: skip.isPending && skip.variables === c.patientId, onSelect: () => skip.mutate(c.patientId) }] : []),
            ]} />
          )}>
          {inviting === c.patientId && <InviteForm candidate={c} onDone={() => setInviting(null)} />}
        </CalmRow>
      ))}
    </ul>
  )
}

/** Звали после последнего визита — то же правило, что у отбора «Звали — не записались» на сервере. */
function invitedSinceVisit(c: Candidate): boolean {
  return Boolean(c.invitedAt && (!c.lastVisit || new Date(c.invitedAt).getTime() > new Date(c.lastVisit).getTime()))
}

/** «8 дек» — день отправки плана, без года. */
const SENT_DAY = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Bishkek', day: 'numeric', month: 'short' })

/** «📨 план отправлен 8 дек» — то, что раньше показывала карточка «План отправлен» (2026-12-10, одна карточка). */
function sentText(iso: string): string {
  return `📨 план отправлен ${SENT_DAY.format(new Date(iso)).replace(/\./g, '')}`
}

/** Справа в строке «План есть»: остаток плана (главное), сколько дней не был, звали ли после визита (дата плана — значком у имени). */
function PlanMeta({ c }: { c: Candidate }) {
  const invited = invitedSinceVisit(c) && c.invitedAt
  return (
    <>
      <span className="num calm-meta-strong">{somText(c.planSom)}</span>
      {c.lastVisit && <span>без визита {daysSince(c.lastVisit)} дн.</span>}
      <span className={invited ? undefined : 'cb-not-invited'}>{invited ? `${invitedVerb(c)} ${agoText(invited)}` : 'ещё не звали'}</span>
    </>
  )
}

/** Пациенты группы («Не были 6+», «Долг», «День рождения», свои): «📞 Связаться» в строке, «Записать» и «＋ Задача» — в «⋯». */
function MemberRows({ members, onOpen, onBook }: { members: Members; onOpen: (patientId: number) => void; onBook: (p: Patient) => void }) {
  const [task, setTask] = useState<Member | null>(null)
  return (
    <>
      <ul className="calm-list" aria-label={members.name}>
        {members.patients.map((p) => (
          <CalmRow key={p.patientId} open={() => onOpen(p.patientId)} name={p.fullName}
            flags={p.optedOut ? <span className="chip calm-flag s-quiet" title="Нажал в боте «Не присылать такие сообщения»">без сообщений</span> : undefined}
            sub={[p.reason, p.doctor].filter(Boolean).join(' · ')}
            meta={<span>{p.lastVisit ? `визит ${shortDate(p.lastVisit)}` : 'визитов не было'}</span>}
            action={<ContactMenu items={talkItems({ phone: p.phone })} />}
            menu={(
              <RowMenu label={`Ещё: ${p.fullName}`} items={[
                ...(p.booked ? [] : [{ label: '＋ Записать', onSelect: () => onBook({ id: p.patientId, fullName: p.fullName, phone: p.phone, telegram: p.inBot }) }]),
                { label: '＋ Задача', onSelect: () => setTask(p) },
              ]} />
            )} />
        ))}
      </ul>
      {task && (
        <TaskDialog patient={{ id: task.patientId, fullName: task.fullName }} draft={{ kind: 'TASK', title: members.taskTitle }}
          onClose={() => setTask(null)} />
      )}
    </>
  )
}

/** Одна серая строка под именем: причина и главное по ней (план, что отменил, с какого дня пора). */
function reasonLine(c: Candidate): string {
  const reason = REASONS[c.reason!]
  if (c.reason === 'PLAN') return [reason, ...(c.plan ?? [])].join(' · ')
  if (c.reason === 'CANCELLED' && c.cancelled) {
    return [reason, c.cancelled.service, c.cancelled.startAt && shortDate(c.cancelled.startAt, true)].filter(Boolean).join(' · ')
  }
  if (c.reason === 'RECALL' && c.recallDueOn) return [`Пора на осмотр с ${dueText(c.recallDueOn)}`, c.recallService].filter(Boolean).join(' · ')
  return [reason, c.lastVisit ? `визит ${agoText(c.lastVisit)}` : null].filter(Boolean).join(' · ')
}

/** Подробности — в форме приглашения, где они нужны: кто и когда отменил, звали ли, статус плана, срок осмотра. */
function details(c: Candidate): string[] {
  const lines: string[] = []
  if (c.reason === 'CANCELLED' && c.cancelled) {
    lines.push(`${cancelledText(c.cancelled)} · был записан: ${[c.cancelled.service, c.cancelled.doctor, c.cancelled.startAt && shortDate(c.cancelled.startAt, true)].filter(Boolean).join(' · ')}`)
  }
  if (c.reason === 'RECALL' && c.recallDueOn) {
    lines.push(`последний визит: ${c.lastVisit ? shortDate(c.lastVisit) : '—'}${c.recallService ? ` · ${c.recallService}` : ''}`
      + ` · пора с ${dueText(c.recallDueOn)}${c.recallMonths ? ` (через ${monthsText(c.recallMonths)})` : ''}`)
  }
  if (c.planSentAt) {
    lines.push(`план отправлен ${shortDate(c.planSentAt)}${c.planAgreedAt ? ` · согласован ${shortDate(c.planAgreedAt)} — запишите на первый этап` : ' · ещё не согласован'}`)
  }
  lines.push(invitedText(c, c.reason === 'CANCELLED' ? 'напоминали' : 'звали'))
  return lines
}

/** Звали на этой неделе — сначала спросить: второе приглашение подряд раздражает пациента. */
function again(c: Candidate): Promise<boolean> {
  if (!c.invitedAt || !recentlyInvited(c.invitedAt)) return Promise.resolve(true)
  const verb = c.reason === 'CANCELLED' ? 'Напоминали' : 'Звали'
  return ask(`${verb} ${agoText(c.invitedAt)}. ${c.reason === 'CANCELLED' ? 'Напомнить' : 'Позвать'} ещё раз?`,
    { ok: c.reason === 'CANCELLED' ? 'Напомнить ещё раз' : 'Позвать ещё раз' })
}

/** Текст приглашения (ИИ или шаблон) → правка → в Telegram с кнопкой «Записаться» или в WhatsApp. */
function InviteForm({ candidate: c, onDone }: { candidate: Candidate; onDone: () => void }) {
  const client = useQueryClient()
  const draft = useQuery({
    queryKey: ['comebacks', 'draft', c.patientId],
    queryFn: () => unwrap(api.POST('/api/comebacks/{patientId}/draft', { params: { path: { patientId: c.patientId } } })),
    gcTime: 0,
  })
  const [text, setText] = useState<string | null>(null)
  const value = text ?? draft.data?.text ?? ''
  const [sent, setSent] = useState('')
  const send = useMutation<Schemas['PatientMessage'] | undefined, ApiError, 'TELEGRAM' | 'WHATSAPP'>({
    mutationFn: (channel) => unwrap(api.POST('/api/comebacks/{patientId}/invite', {
      params: { path: { patientId: c.patientId } }, body: { text: value, channel },
    })),
    onSuccess: (message, channel) => {
      haptic('success')
      if (channel === 'WHATSAPP' && c.phone && message?.text) openLink(whatsappUrl(c.phone, message.text))
      // WhatsApp без текста в ответе (204) — ушло само через WhatsApp клиники (этап 3)
      setSent(channel === 'TELEGRAM' ? 'Приглашение отправлено в Telegram — с кнопкой «Записаться»'
        : message?.text ? 'Открыли WhatsApp с текстом' : 'Отправлено в WhatsApp с номера клиники')
      void client.invalidateQueries({ queryKey: ['comebacks'] })
    },
    onError: () => haptic('error'),
  })
  if (draft.isPending) return <p className="hint">Пишем приглашение…</p>
  if (draft.error) return <p className="error">{draft.error.message}</p>
  if (sent) {
    return <div className="comeback-sent"><p className="tone-ok" role="status">✅ {sent}</p><button type="button" className="btn small" onClick={onDone}>Готово</button></div>
  }
  return (
    <form className="form comeback-invite" aria-label={`Приглашение: ${c.fullName}`} onSubmit={(e) => e.preventDefault()}>
      <ul className="comeback-details" aria-label="Подробности">{details(c).map((line) => <li key={line}>{line}</li>)}</ul>
      <p className="hint small">{draft.data?.ai ? '✨ Написал ИИ — проверьте' : c.invitedAt ? 'Повторное приглашение — короче первого, можно поправить'
        : c.reason === 'CANCELLED' ? 'Готовый текст — можно поправить' : 'Текст по плану лечения — можно поправить'}
        {draft.data?.lang === 'KY' ? ' · на кыргызском' : ''}</p>
      <textarea aria-label="Текст приглашения" rows={6} maxLength={2000} value={value} onChange={(e) => setText(e.target.value)} />
      <div className="actions">
        {draft.data?.telegram && (
          <button type="button" className="btn primary" disabled={send.isPending || !value.trim()} onClick={() => send.mutate('TELEGRAM')}>
            📤 В Telegram</button>
        )}
        {c.phone && (
          <button type="button" className={draft.data?.telegram ? 'btn' : 'btn primary'} disabled={send.isPending || !value.trim()}
            onClick={() => send.mutate('WHATSAPP')}>WhatsApp</button>
        )}
        <button type="button" className="btn ghost" onClick={onDone}>Отмена</button>
      </div>
      {!draft.data?.telegram && !c.phone && <p className="hint small">Ни Telegram, ни телефона — позвоните пациенту.</p>}
      {send.error && <p className="error" role="alert">{errorText(send.error)}</p>}
    </form>
  )
}

/**
 * Лист «Кого позвать» на телефоне: «Все» — первой строкой (2026-12-10, владелец: её искали ниже «План есть»). Остальной
 * порядок — как у карточек компьютера (COMEBACK_CARDS), где «План есть» — первая.
 */
function phoneOrder<T extends { key: string }>(cards: T[]): T[] {
  return [...cards.filter((c) => c.key === 'ALL'), ...cards.filter((c) => c.key !== 'ALL')]
}
