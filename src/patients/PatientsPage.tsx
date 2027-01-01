import { useQuery } from '@tanstack/react-query'
import { useCallback, useMemo, useState } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { MedicalRecord } from '../medical/MedicalRecord'
import { OrthoRegister } from '../medical/OrthoRegister'
import type { MedicalPlace } from '../medical/place'
import { NewPatientPanel } from './PatientForm'
import { PatientPanel } from './PatientPanel'
import { BookedTab, type BookedFilter } from './BookedTab'
import { NewYearGreeting } from './NewYearGreeting'
import { BirthdayList } from './Birthdays'
import { RecallTab, WaitlistTab } from './WaitlistTab'
import { ComebackTab, type BookPreset } from './ComebackTab'
import { QuestionPanel } from './QuestionsTab'
import { SectionTitle } from '../layout/section'
import { useSection } from '../layout/useSection'
import { canEditServices, isAssistant, myDoctorDefault } from '../lib/roles'
import { HeadSlotProvider, PageHead } from '../layout/PageHead'
import { phoneSearchDigits } from '../lib/phone'
import { useHeadSlot } from '../layout/headSlot'
import { EmptyState } from '../layout/EmptyState'
import { isUiV2 } from '../lib/uiVersion'
import { DoctorFilter } from '../layout/DoctorFilter'
import { doctorOptions } from '../layout/doctorOptions'
import { Select } from '../layout/Select'
import { Spinner } from '../layout/Loading'
import { HelpHint } from '../help/HelpHint'
import { PatientTableHead, PatientTableRow } from './PatientTable'
import { sortRows, type Sort, type SortBy } from './patientSort'
import { colorDoctorsOf } from '../layout/doctorOptions'
import { usePatientTags } from '../tags/tags'
import { seesPatientMoney } from '../lib/roles'
import { TasksTab } from '../tasks/TasksTab'
import { RatingsTab } from './RatingsTab'
import { PatientQuestionsTab } from './PatientQuestionsTab'
import { NoBotTab } from './NoBotTab'
import { XrayJournal } from '../xray/XrayJournal'
import { ImplantPanel } from '../implants/ImplantPanel'
import { ImplantRegister, type ImplantPick } from '../implants/ImplantRegister'
import { DuplicatePairs } from './Duplicates'
import { useDismissedPairs, useDuplicatePairs } from './duplicatesModel'
import { FamiliesList } from './FamiliesList'
import { useFamilyRows } from './family'
import { usePatientSearch } from './patientSearch'
import { useSearchIntent } from '../search/intent'
import { PatientsToday } from './PatientsToday'

type Me = Schemas['BookingViewsMe']
type Row = Schemas['PatientListControllerPatientRow']
type Patient = Schemas['PatientView']
/**
 * Кнопка над списком: только с авансом (параметр balance у /api/patients/recent). «Долг» убран 2026-12-09 (аудит меню:
 * те же люди, что «Касса → Должники», а там ещё и напоминания); долги в списке — колонкой и порядком «Сначала должники».
 */
type Balance = 'ADVANCE'

/**
 * Порядок списка. На телефоне — выпадающим списком (первые четыре), на компьютере — заголовками колонок таблицы; оба
 * меняют одно состояние. Порядок, выбранный заголовком и которого нет среди первых четырёх, список тоже покажет.
 */
const SORTS: [string, string][] = [['last-desc', 'Сначала недавние'], ['last-asc', 'Давно не были'], ['name-asc', 'По имени'], ['next-asc', 'Ближайшая запись'],
  ['name-desc', 'По имени, с конца'], ['next-desc', 'Дальние записи первыми'], ['balance-asc', 'Сначала должники'], ['balance-desc', 'Сначала с авансом']]
const sortKey = (s: Sort) => `${s.by}-${s.desc ? 'desc' : 'asc'}`

/**
 * «Пациенты»: таблица с поиском и сортировкой, карточка — справа. Список — последние 300 по
 * дате визита (/api/patients/recent, как в приложении); не нашли среди них — ищем на сервере
 * по всей клинике (/api/patients/search).
 */
export function PatientsPage({ me, onBook, onBookLead, initialPatient, initialQuestion, initialTask, initialTaskDraft, initialBooked, onOpenAppointment }: {
  me: Me
  /** «Записать»: preset — врач и услуга из «Позвать снова → Отменили» */
  onBook: (p: Patient, preset?: BookPreset) => void
  /** «Задачи → 📞 Перезвонить → Записать»: «Новая запись» в «Расписании» с этим обращением */
  onBookLead?: (leadId: number) => void
  initialPatient?: number
  /** Кнопка уведомления «Открыть вопрос» — вкладка «Вопросы» с этим вопросом */
  initialQuestion?: number
  /** «Открыть» под напоминанием о задаче — «Задачи» с этой задачей */
  initialTask?: number
  /** «✏️ Изменить» под карточкой задачи помощника в боте — окно задачи с этими полями */
  initialTaskDraft?: Schemas['AssistDraft']
  /** Кнопка сводки «📲 Напомнить (N)» — вкладка «Записаны» на этот день, только кто не подтвердил */
  initialBooked?: BookedFilter
  onOpenAppointment?: (appointmentId: number) => void
}) {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<Sort>({ by: 'last', desc: true })
  const [selected, setSelected] = useState<number | 'new' | null>(initialPatient ?? null)
  // Поиск по приложению (src/search): «Добавить пациента» и «Все результаты →» — запрос только в памяти, не в адресе
  useSearchIntent('new-patient', () => setSelected('new'))
  useSearchIntent('patient-query', (q) => setQuery(q ?? ''))
  // Медкарта — на месте таблицы, во всю ширину: карте зубов нужно место
  const [medical, setMedical] = useState<{ patient: Patient; place?: MedicalPlace } | null>(null)
  // Подраздел (бывшие вкладки): все пациенты, записаны, лист ожидания, «позвать снова» (с 2026-11-24 — и бывшие «Бросили
  // лечение» и «Группы»), вопросы —
  // в меню слева (на телефоне — лист из заголовка), адрес #/patients/<подраздел>
  const { sub, subTitle } = useSection('patients', me)
  const tab = sub as 'all' | 'booked' | 'waitlist' | 'birthdays' | 'recall' | 'comeback' | 'nobot' | 'xray' | 'implants' | 'ortho' | 'questions' | 'tasks' | 'ratings'
  const close = useCallback(() => setSelected(null), [])
  // Вопрос пациента справа (вкладка «Вопросы»); открыли карточку пациента — вопрос закрываем, и наоборот
  const [question, setQuestion] = useState<number | null>(initialQuestion ?? null)
  const closeQuestion = useCallback(() => setQuestion(null), [])
  // Имплант из «Импланты» справа: открыли карточку пациента — закрываем, как вопрос
  const [implant, setImplant] = useState<ImplantPick | null>(null)
  const closeImplant = useCallback(() => setImplant(null), [])

  // Чьи пациенты: все или одного врача (у кого был или будет приём у него)
  // Ассистенту — только его врачи
  const doctors = (me.doctors ?? []).filter((d) => d.active !== false && (!isAssistant(me) || me.assistantOf!.includes(d.id)))
  // Ассистент сразу видит пациентов своего врача
  const [doctorId, setDoctorId] = useState<number | null>(() => myDoctorDefault(me, doctors.map((d) => d.id)))
  const [slot, setSlot] = useHeadSlot()
  // «Похожие карточки» (шаг 8А): дубли клиники — руководителю; кнопка — только когда они есть
  const [dupsOnly, setDupsOnly] = useState(false)
  const pairs = useDuplicatePairs(tab === 'all' && Boolean(me.admin))
  const pairCount = pairs.data?.length ?? 0
  // Пар нет, но есть отмеченные «разные люди» — кнопка остаётся: там «Вернуть», если отметили по ошибке
  const dismissedCount = useDismissedPairs(tab === 'all' && Boolean(me.admin)).data?.length ?? 0
  // «👨‍👩‍👧 Семьи» (владелец 2026-12-02): семьи строками; у членов семьи в списке — значок «👨‍👩‍👧 4»
  const [familiesOnly, setFamiliesOnly] = useState(false)
  const familyRows = useFamilyRows(tab === 'all')
  const familyCount = familyRows.data?.length ?? 0
  const familyOf = useMemo(() => {
    const map = new Map<number, { name?: string; count: number }>()
    for (const f of familyRows.data ?? []) for (const m of f.members ?? []) map.set(m.id, { name: f.name, count: f.members?.length ?? 0 })
    return map
  }, [familyRows.data])
  // «Долг / аванс» — только тем, кому сервер присылает суммы (те же права, что у денег в карточке пациента)
  const money = seesPatientMoney(me)
  // Кнопки «Все · Аванс» над списком (2026-12-08; «Долг» — с 2026-12-09 только в «Касса → Должники»)
  const [balance, setBalance] = useState<Balance | null>(null)
  const counts = useQuery({
    queryKey: ['patients', 'counts', doctorId],
    queryFn: () => unwrap(api.GET('/api/patients/recent/counts', { params: { query: { doctorId: doctorId ?? undefined } } })),
    // Всем: «Все N» над списком — только с деньгами, а число пациентов — и в сводке наверху (PatientsToday)
    enabled: tab === 'all',
  })
  const recent = useQuery({
    queryKey: ['patients', 'recent', doctorId, balance],
    // С кнопкой — должники / с авансом из всей клиники (до 300), без неё — 300 недавних
    queryFn: () => unwrap(api.GET('/api/patients/recent', { params: { query: { doctorId: doctorId ?? undefined, balance: balance ?? undefined } } })),
  })

  const text = query.trim().toLowerCase()
  const digits = phoneSearchDigits(text)
  const local = useMemo(() => (recent.data ?? []).filter((p) => !text
    || p.fullName?.toLowerCase().includes(text)
    || (digits.length >= 3 && p.phone?.includes(digits))), [recent.data, text, digits])

  // Сервер ищет по всей клинике: в списке только последние 300 — «Бакыт» из списка не значит, что
  // других Бакытов нет. От 2 символов спрашиваем всегда (с паузой — не на каждую букву); совпадения из
  // списка видны сразу, ответ сервера добавляется к ним (без повторов по id)
  const { search, found: remote } = usePatientSearch(text)
  const extra = useMemo(() => {
    // С кнопкой «Долг»/«Аванс» ищем только среди них: в ответе поиска сумм нет
    if (!text || search !== text || balance) return []
    const seen = new Set(local.map((p) => p.id))
    return (remote.data ?? []).filter((p) => !seen.has(p.id)).map((p): Row => ({ ...p }))
  }, [text, search, local, remote.data, balance])
  const rows: Row[] = useMemo(() => (extra.length ? [...local, ...extra] : local), [local, extra])

  // Список — не страницами: сервер отдаёт до 300 строк сразу (и поиск — сверх них), поэтому сортируем здесь, без запроса
  const sorted = useMemo(() => sortRows(rows, sort), [rows, sort])
  const colorDoctors = useMemo(() => colorDoctorsOf(me), [me])
  // Метки клиники — названия и цвета чипов; грузим, только если у кого-то в списке они есть
  const tags = usePatientTags(tab === 'all' && sorted.some((p) => (p.tagIds?.length ?? 0) > 0))
  const currentSort = sortKey(sort)
  const sortOptions = SORTS.filter(([key], i) => i < 4 || key === currentSort)

  if (medical) {
    return (
      <div className="schedule">
        <MedicalRecord patient={medical.patient} tab={medical.place?.tab} tooth={medical.place?.tooth} readOnly={isAssistant(me)}
          onBack={() => { setSelected(medical.patient.id); setMedical(null) }} />
      </div>
    )
  }

  return (
    <div className={selected || (tab === 'questions' && question) || (tab === 'implants' && implant) ? 'schedule with-panel' : 'schedule'}>
      <HeadSlotProvider slot={slot}>
      <section className="schedule-main">
        <PageHead className="patients-head" slotRef={setSlot} title={<SectionTitle page="patients" title="Пациенты" subTitle={subTitle} hint={<HelpHint hint="patients" />} />}>
          {tab === 'all' && (
            <>
              {/* На компьютере: строка поиска и фильтров под заголовком, «Новый пациент» — справа от вкладок */}
              <div className="head-filters">
                <input type="search" className="search" aria-label="Поиск пациента" placeholder="Имя или номер телефона"
                  value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
                {doctors.length > 1 && (
                  <DoctorFilter label="Чьи пациенты" value={doctorId} onChange={setDoctorId} options={doctorOptions(doctors, { me })} />
                )}
                {(pairCount > 0 || dismissedCount > 0 || dupsOnly) && (
                  <button type="button" className="btn small" aria-pressed={dupsOnly} onClick={() => { setDupsOnly(!dupsOnly); setFamiliesOnly(false) }}
                    title="Возможно, пациента завели дважды — объединить">👥 Похожие карточки{pairCount ? ` · ${pairCount}` : ''}</button>
                )}
                {(familyCount > 0 || familiesOnly) && (
                  <button type="button" className="btn small" aria-pressed={familiesOnly} onClick={() => { setFamiliesOnly(!familiesOnly); setDupsOnly(false) }}
                    title="Семьи: долг и аванс вместе, кто записан">👨‍👩‍👧 Семьи{familyCount ? ` · ${familyCount}` : ''}</button>
                )}
                {/* На компьютере порядок — заголовками колонок таблицы (calm.css прячет этот список) */}
                <span className="patients-order">
                  <Select aria-label="Порядок" value={currentSort} onChange={(e) => {
                    const [by, dir] = e.target.value.split('-')
                    setSort({ by: by as SortBy, desc: dir === 'desc' })
                  }}>
                    {sortOptions.map(([key, title]) => <option key={key} value={key}>{title}</option>)}
                  </Select>
                </span>
                {/* Сколько — только когда ищем или выбрали врача: «последние по визитам: 300» каждый день — шум. Число пациентов
                    врача — в сводке над списком (PatientsToday, тот же фильтр); здесь — только пока её числа нет. Пустой список —
                    без «Пациентов врача: 0»: это уже говорит пустое состояние ниже (UX-проход 2026-12-11) */}
                {(recent.isPending || text || (doctorId != null && !counts.data?.all && sorted.length > 0)) && (
                  <span className="head-note">
                    {recent.isPending ? <><Spinner />Загрузка…</> : text ? `Найдено: ${sorted.length}${doctorId != null && extra.length ? ' — по всей клинике' : ''}` : `Пациентов врача: ${sorted.length}`}
                  </span>
                )}
              </div>
              <button type="button" className="btn primary head-action" onClick={() => setSelected('new')}>＋ Новый пациент</button>
            </>
          )}
        </PageHead>
        {tab === 'booked' && <BookedTab me={me} initial={initialBooked} onOpenAppointment={onOpenAppointment} />}
        {tab === 'waitlist' && <WaitlistTab me={me} onOpen={setSelected} onBook={onBook} />}
        {/* «🎂 Дни рождения» (2026-12-02): подразделом, а не кнопкой «🎂 Сегодня» над списком — число видно в меню */}
        {tab === 'birthdays' && <section className="card-block" aria-label="Дни рождения"><NewYearGreeting me={me} open /><BirthdayList onOpen={setSelected} /></section>}
        {tab === 'recall' && <RecallTab onOpen={setSelected} onBook={onBook} />}
        {tab === 'questions' && <PatientQuestionsTab me={me} selected={question} onOpen={(id) => { setSelected(null); setQuestion(id) }} />}
        {tab === 'tasks' && <TasksTab onOpenPatient={setSelected} onBook={onBook} initialTask={initialTask} initialDraft={initialTaskDraft}
          onBookLead={isAssistant(me) ? undefined : (id) => onBookLead?.(id)} />}
        {tab === 'ratings' && <RatingsTab me={me} onOpenAppointment={onOpenAppointment} onOpenPatient={setSelected} />}
        {tab === 'nobot' && <NoBotTab onOpen={setSelected} />}
        {tab === 'xray' && <XrayJournal onOpen={setSelected} />}
        {tab === 'implants' && <ImplantRegister picked={selected == null ? implant : null} onPick={(pick) => { setSelected(null); setImplant(pick) }} />}
        {/* «Ортодонтия»: нажали пациента — его карточка справа, оттуда — в медкарту к брекетам */}
        {tab === 'ortho' && <OrthoRegister picked={typeof selected === 'number' ? selected : null} onOpen={setSelected} />}
        {tab === 'comeback' && <ComebackTab me={me} onOpen={setSelected} onBook={onBook} canEditServices={canEditServices(me)} />}
        {/* Сводка и дела на сегодня — над списком, пока не ищут (при поиске наверху — результаты) */}
        {tab === 'all' && !dupsOnly && !familiesOnly && !text && <PatientsToday me={me} all={counts.data?.all} doctorId={doctorId} />}
        {tab === 'all' && !dupsOnly && !familiesOnly && money && (
          <BalanceChips counts={counts.data} value={balance} onChange={setBalance} />
        )}
        {tab === 'all' && familiesOnly && <FamiliesList query={query} me={me} money={money} onOpen={setSelected} onBook={onBook} />}
        {tab === 'all' && dupsOnly && !familiesOnly && <DuplicatePairs onOpen={setSelected} />}
        {tab === 'all' && !dupsOnly && !familiesOnly && recent.error && <p className="error">{recent.error.message}</p>}
        {tab === 'all' && !dupsOnly && !familiesOnly && recent.isSuccess && sorted.length === 0 && (
          <EmptyState fill title={text ? (remote.isFetching ? 'Ищем по всей клинике…' : `Никого не нашли по «${query.trim()}»`)
            : balance === 'ADVANCE' ? 'Ни у кого нет аванса' : doctorId != null && doctors.length > 1 ? 'У этого врача пока не было пациентов' : 'Пациентов пока нет'}
            /* UI v2 (черновик): у пустого списка — своя кнопка-«таблетка», верхняя «Новый пациент» тогда прячется (ui-v2.css) */
            // и у пустого списка «моих» пациентов (новый врач, клиника из одного врача): верхнюю кнопку ui-v2.css прячет и тогда —
            // без этой кнопки на телефоне добавить пациента было негде (UX-проход 2026-12-11)
            action={isUiV2() && !text && !balance ? <button type="button" className="btn primary" onClick={() => setSelected('new')}>＋ Добавить пациента</button> : undefined}>
            {text ? (remote.isFetching ? undefined : 'Попробуйте последние цифры телефона.') : balance ? undefined
              : doctorId == null || doctors.length < 2 ? 'Появятся с первой записью.' : 'Появятся с первой записью. Пациенты всей клиники — в «Чьи пациенты».'}
          </EmptyState>
        )}
        {tab === 'all' && !dupsOnly && !familiesOnly && sorted.length > 0 && (
          <ul className={money ? 'calm-list patients-table with-money' : 'calm-list patients-table'} aria-label="Пациенты">
            <PatientTableHead sort={sort} onSort={setSort} money={money} />
            {sorted.map((p) => (
              <PatientTableRow key={p.id} p={p} open={() => setSelected(p.id)} active={p.id === selected} money={money}
                doctors={me.doctors ?? []} colorDoctors={colorDoctors} tags={tags.data} family={familyOf.get(p.id)} />
            ))}
          </ul>
        )}
      </section>
      </HeadSlotProvider>
      {tab === 'questions' && question != null && selected == null && (
        <QuestionPanel key={question} questionId={question} onClose={closeQuestion} onOpenPatient={(id) => { setQuestion(null); setSelected(id) }} />
      )}
      {tab === 'implants' && implant != null && selected == null && (
        <ImplantPanel key={implant.patientId} pick={implant} onClose={closeImplant} onOpenPatient={setSelected} onBook={onBook} />
      )}
      {selected === 'new' && <NewPatientPanel onClose={close} onCreated={setSelected} />}
      {typeof selected === 'number' && <PatientPanel key={selected} patientId={selected} me={me} onClose={close} onBook={onBook} onOpenAppointment={onOpenAppointment}
        onOpenPatient={setSelected} onMedical={(patient, place) => { setSelected(null); setMedical({ patient, place }) }} />}
    </div>
  )
}

/**
 * «Все 149 · Аванс 12» над списком (как у DentApp): числа — по всей клинике (или врачу) с сервера, нажали —
 * в списке только они. Только тем, кто видит деньги пациентов; ни у кого нет аванса — кнопок нет
 * (ответ без чисел или неожиданный — тоже нет).
 */
function BalanceChips({ counts, value, onChange }: {
  counts: Schemas['PatientListControllerCounts'] | undefined
  value: Balance | null
  onChange: (b: Balance | null) => void
}) {
  const all = counts?.all
  const advance = counts?.advance
  if (typeof all !== 'number' || typeof advance !== 'number') return null
  if (!advance && !value) return null
  // Без «Долга» (2026-12-09): должники — «Касса → Должники» (с напоминаниями), здесь второй путь к тем же людям
  const chips: [Balance | null, string, number][] = [[null, 'Все', all], ['ADVANCE', 'Аванс', advance]]
  return (
    <div className="chips-pick balance-chips" role="group" aria-label="Кого показать">
      {chips.map(([key, text, n]) => (
        <button key={text} type="button" className="chip" aria-pressed={value === key} onClick={() => onChange(key)}>
          {text} <b className="num">{n}</b>
        </button>
      ))}
    </div>
  )
}

/** «Пациенты → Перезвонить» (2026-12-03): обращения «Не записался» и перезвоны на сегодня и просроченные — бывшая строка внизу дня. */
