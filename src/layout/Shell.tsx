import { useQuery } from '@tanstack/react-query'
import { Fragment, lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { api, unwrap, type Schemas } from '../api/client'
import { Festive } from '../lib/Festive'
import { useBack, whenHistorySettled } from '../lib/back'
import { closeHelpChat, openHelpChat, useHelpChat } from '../lib/helpChat'
import { WakeIndicator } from '../voice/WakeIndicator'
import { LOGO } from '../lib/logo'
import { backToList, useItemOf, type Page } from '../lib/route'
import { isItemsPage } from './itemPages'
import { openSub, subHref, useSub } from '../lib/sub'
import { matches, useMedia } from '../lib/useMedia'
import { isUiV2 } from '../lib/uiVersion'
import { CLINIC_ALIAS, SETTINGS_ALIAS } from '../settings/items'
import { countLabel, countOf, currentSub, innerTabInHash, innerTabsOf, isLoud, leanOf, LOUD, subsOf, sumOf, visibleSubs, type Counts, type Sub } from './nav'
import { NavCount } from './NavCount'
import { usePatientsCounts } from './patientsCounts'
import { NavContext, type NavApi } from './useSection'
import { AdminNotices } from './AdminNotices'
import { SetupHint } from '../clinic/SetupChecklist'
import { OfflineNotice } from './OfflineNotice'
import { OldBrowserNotice } from './OldBrowserNotice'
import { ProfileNotice } from './ProfileNotice'
import { AssistIcon } from './AssistIcon'
import { Icon } from './Icon'
import { SubIcon } from './subIcons'
import { NavSheet } from './NavSheet'
import { SectionHub } from './SectionHub'
import { ClinicToday, MoreLinks } from '../more/MoreExtras'
import { NewsCarousel } from '../more/NewsCarousel'
import { MiniHead, MoreGrid, type MoreTile } from './MoreGrid'
import { PhoneSearchButton } from '../search/PhoneSearchButton'
import { ClinicHere } from './ClinicHere'
import { Avatar, HelpMenuItems, MeMenuItems, MenuPanel } from './MeMenu'
import { isWorkPage } from './myClinics'
import { useWhoAmI, roleAndClinic } from './me'
import { useFitPanels } from './fitPanels'
import { PanelModal } from './PanelModal'
import { useSwipeDown } from './useSwipeDown'
import { useNavGap } from './navGap'
import { isAssistant, seesAllMoney } from '../lib/roles'
import { SurveyInvite } from '../survey/SurveyInvite'
import { useNewQuestions } from '../api/questions'
import { useAssignees, useTaskSummary, useTasks } from '../tasks/api'
import { usePurchaseCount } from '../stock/purchase/api'
import { LabInvite } from '../lab/LabInvite'
import { useLabOverdue } from '../lab/labCount'
import { useCommunityUnread } from '../community/api'
import { useInstallmentsDue } from '../cash/installmentsDueQuery'
import { useOpinionCount } from '../patients/opinionCount'
import { TourHost } from '../tour/Tour'
import { DemoBanner } from '../demo/DemoBanner'
import { isDemoSession } from '../lib/demo'
import { PushPrompt } from '../pwa/PushPrompt'
import { TipOfDay } from '../tips/TipOfDay'
import { BellIcon, BellPanel } from '../bell/Bell'
import { PhoneBell } from '../bell/PhoneBell'
import { useNoticeSound } from '../bell/useNoticeSound'
import { useUnread } from '../bell/api'
import { useFullView } from '../lib/fullView'
import { confirmLeave } from '../lib/unsaved'
import { usePlatformAttention } from '../platform/attention'
import { useLeadAttention } from '../patients/leadsApi'
import { useRequestCount } from '../patients/requestCount'
import { NewRequestToast } from './NewRequestToast'
import { useRequestsTitle } from './requestsTitle'
import { sectionsOf } from './menuSections'
import { shortcutLabel, useSearchHotkeys } from '../search/entry'
import { SearchIcon } from '../search/SearchIcon'

type Me = Schemas['BookingViewsMe']

// Чат «Помощь» — отдельным кусочком: грузится, только когда его открыли
const HelpChatPanel = lazy(() => import('../account/HelpChat').then((m) => ({ default: m.HelpChatPanel })))
// Поиск по приложению (⌘K) — отдельным кусочком: индекс, словарь и окно грузятся при первом открытии
const AppSearch = lazy(() => import('../search/AppSearch').then((m) => ({ default: m.AppSearch })))

/**
 * «Помощь». Компьютер — пункт внизу меню (плавающая кнопка в углу закрывала последнюю строку таблиц):
 * открывает меню — первым чат с помощником Tish, затем руководство, техподдержка, отзыв,
 * конфиденциальность, Instagram. Телефон — маленькая круглая кнопка над нижним меню на главных экранах
 * клиники (сразу чат; под неё у страницы запас снизу) и значок «Помощь» в «Ещё» — страница «‹ Помощь» (#/help) с теми же
 * пунктами строками, как разделы (2026-12-10; до того — лист поверх сетки).
 */
const HELP_PAGES: Page[] = ['schedule', 'patients', 'cash', 'stock', 'settings', 'me', 'help']

/**
 * Телефон сотрудника клиники: внизу то, чем работают каждый день, — расписание, пациенты, касса — и «Ещё»: сетка значков
 * остальных разделов (layout/MoreGrid.tsx, #/more), свой аватар, поиск и «Помощь» — всё открывается страницей
 * на весь экран со своей шапкой «‹ Название» (аватар — #/me, «Помощь» — #/help). Уведомления — колокольчик вверху.
 * «Склад» с 2026-12-09 — в «Ещё» (заходят раз в неделю: поставка, заказ; списание идёт из приёма), кроме ассистента:
 * у него нет «Кассы», а склад — его ежедневная работа. Порядок значков — тот же, что в меню компьютера (CLINIC_SECTIONS).
 */
function phoneMain(me: Me): readonly Page[] {
  return isAssistant(me) ? ['schedule', 'patients', 'stock'] : ['schedule', 'patients', 'cash']
}

/**
 * Разделы нижнего меню телефона, чьи подразделы — страницей раздела на весь экран, как «Ещё» (layout/SectionHub.tsx;
 * 2026-12-10, владелец: «на всю страницу и заполнить полезным»; до того в тот же день — плитками в листе): «Пациенты»,
 * «Касса» и у ассистента «Склад». Остальные разделы с подразделами в нижнем меню (платформа) — листом строк (NavSheet).
 */
const HUB_SECTIONS: ReadonlySet<Page> = new Set(['patients', 'cash', 'stock'])

/** На телефоне внизу помещается 4 раздела и «Ещё»: остальное — в выезжающем меню. */
const MOBILE_MAIN = 4

/** Окно уже́ — меню по умолчанию свёрнуто (ноутбуки 1280–1366; сначала — что выбрал человек). */
const NARROW_BY_DEFAULT = '(min-width: 761px) and (max-width: 1366px)'

/**
 * Раскладка CRM: меню слева деревом — разделы (по ролям), под открытым разделом его подразделы
 * (бывшие вкладки сверху: «Пациенты → Лист ожидания», «Касса → Зарплата», пункты «Настроек» по
 * группам). Стрелка › у другого раздела раскрывает его подразделы, не уводя с экрана. Свёрнутое
 * меню — полоса иконок: подразделы всплывают панелью при наведении (на сенсорном экране — по нажатию).
 * У свёрнутого раздела — сумма чисел его подразделов.
 *
 * Внизу меню — «Помощь» и блок «Я» (аватар, имя, роль): по нажатию меню — профиль, оформление,
 * уведомления, календарь, установить приложение, «Выйти» (DESIGN.md → Layout).
 *
 * Телефон: меню — полоса внизу (расписание, пациенты, касса, склад и «Ещё» — остальные разделы, свой
 * аватар и «Помощь»). Нажатие на раздел — сразу его экран (последний открытый подраздел, с 2026-12-10); повторное
 * нажатие на открытый раздел с подразделами (Пациенты, Касса, Склад) — лист его подразделов над меню (layout/NavSheet.tsx). Над
 * страницей — заголовок «Склад · Материалы ▾» (layout/section.tsx, место — `tabsSlot`), он открывает тот же лист.
 * «Я» и «Помощь» из «Ещё» — страницами на весь экран, как разделы (с 2026-12-10; до того — листом).
 */
export function Shell({ me, page, onNavigate, onOpenLink, children }: {
  me: Me
  page: Page
  onNavigate: (page: Page) => void
  /** 🔔 Нажали уведомление в колокольчике — перейти по его ссылке («appointment=12&doctor=3», как у кнопки бота) */
  onOpenLink?: (link: string) => void
  children: ReactNode
}) {
  const { role, clinic } = roleAndClinic(me)
  // Без команды (частная практика; врач, не руководитель, в клинике «врачи работают отдельно») — прячем вкладки, нужные
  // только команде (nav.ts, leanOf). Сколько сотрудников со входом — список исполнителей задач (его видят все сотрудники);
  // пока не пришёл — судим по врачам и регистратуре из me. «Задачи» — только если у врача есть открытые
  const team = useAssignees(leanOf(me, null) === 'solo').data?.length
  const lean = leanOf(me, team)
  const openTasks = useTasks({ status: 'OPEN', mine: true }, lean != null).data?.length ?? 0
  const sections = useMemo(() => sectionsOf(me), [me])
  // Демо-клиника (lib/demo.ts): без плашки профиля и опросов — у гостя нет своего профиля
  const [demo] = useState(isDemoSession)
  // Числа у подразделов: вопросы пациентов ждут ответа, сколько в листе ожидания (видно из любого раздела)
  const questions = useNewQuestions(Boolean(me.doctor)).data?.count ?? 0
  // Мои просроченные задачи — заметным числом: их пора сделать
  const overdueTasks = useTaskSummary(Boolean(me.doctor)).data?.overdue ?? 0
  // Позиций к заказу у поставщиков — серым числом у «Склад → Заказ»
  const toOrder = usePurchaseCount(Boolean(me.doctor)).data?.count ?? 0
  // Пустой склад — без «Расходов на склад» и «Заказа» (nav.ts, visibleSubs). Тот же запрос, что у «Материалов»
  // (StockPage: весь склад), — лишнего обращения к серверу нет; спрашиваем, только пока открыт «Склад»
  const emptyStock = useQuery({
    queryKey: ['supplies', null],
    queryFn: () => unwrap(api.GET('/api/supplies', { params: { query: {} } })),
    enabled: page === 'stock' && Boolean(me.doctor),
  }).data?.length === 0
  // Работы, у которых срок у техника прошёл, — красным у «Лаборатории» (2026-12-03; ушли из «Склада» вместе с разделом)
  const labOverdue = useLabOverdue(Boolean(me.doctor))
  // Непрочитанное в «Сообществе» — серым числом (не дело, которое ждёт: просто новое у коллег)
  const communityUnread = useCommunityUnread(Boolean(me.doctor)).data?.unread ?? 0
  // «Запросы города» города без нашего ответа — красным у «Пациенты → Вопросы» (с 2026-12-09; раньше своя вкладка «Запросы»)
  const opinions = useOpinionCount(Boolean(me.doctor)).data?.count ?? 0
  // Кому перезвонить сегодня (обращения «Не записался») — красным у «Пациенты → Задачи» (с 2026-12-09; раньше вкладка «Перезвонить»)
  const callbacks = useLeadAttention(Boolean(me.doctor) && !isAssistant(me)).data?.attention ?? 0
  // «Платформа»: обращения клиник без ответа, заявки, оплаты на проверке — красным (platform/attention.ts)
  const platformCounts = usePlatformAttention(me)
  // Лист ожидания, дни рождения, «Попросите оценку» — что считается и когда красное: patientsCounts.ts
  const patientsSub = useSub('patients')
  const patientsCounts = usePatientsCounts(me, page === 'patients' && patientsSub === 'waitlist')
  // Заявки на запись (из бота и с сайта) ждут «Подтвердить» — красным у «Расписания» (2026-12-03), числом в заголовке
  // вкладки и тостом, когда приходит новая (NewRequestToast); то же число — у «Пациенты → Записаны» (patientsCounts.ts)
  const requests = useRequestCount(Boolean(me.doctor)).data?.count
  // Просрочили платёж по графику рассрочки — красным: регистратуре у «Кассы» (у неё один экран), руководителю у «Должников»
  // Только сотруднику клиники: команда Tish без клиники (me.doctor = false) — запрос клиники ответил бы 403
  const installmentsLate = useInstallmentsDue(Boolean(me.doctor) && (seesAllMoney(me) || Boolean(me.reception))).data?.overdueCount ?? 0
  useRequestsTitle(requests ?? 0)
  // Без команды «Задачи» видны, только когда есть что делать: свои задачи или кому перезвонить (nav.ts hiddenLean)
  const hasTasks = openTasks > 0 || callbacks > 0
  const counts: Counts = { schedule: requests ?? 0, 'patients/questions': questions + opinions, 'patients/tasks': overdueTasks + callbacks, 'stock/purchase': toOrder,
    lab: labOverdue, community: communityUnread, ...patientsCounts.counts, ...platformCounts,
    ...(installmentsLate ? { [seesAllMoney(me) ? 'cash/debtors' : 'cash']: installmentsLate } : {}) }
  const loudKey = patientsCounts.loud.join(' ')
  const loud = useMemo<ReadonlySet<string>>(() => (loudKey ? new Set([...LOUD, ...loudKey.split(' ')]) : LOUD), [loudKey])
  // Открытый подраздел каждого раздела (адрес или последний открытый) и пункт «Настроек»
  const chosen: Partial<Record<Page, string | null>> = {
    patients: patientsSub, cash: useSub('cash'), stock: useSub('stock'), clinic: useSub('clinic'), platform: useSub('platform'),
    settings: useSub('settings'),
  }
  // Все подразделы по правам — по ним ищется открытый (адрес #/cash/salary работает, даже если вкладка спрятана)
  const allSubs = useMemo(() => Object.fromEntries(sections.map((s) => [s.key, subsOf(s.key, me)])) as Record<Page, Sub[]>, [sections, me])
  // Скрытые пункты «Клиники» и «Настроек» (#/clinic/shifts, #/settings/promo) подсвечивают свой основной пункт
  const ALIAS: Partial<Record<Page, Record<string, string>>> = { clinic: CLINIC_ALIAS, settings: SETTINGS_ALIAS }
  const activeSub = (key: Page): string | null => {
    const sub = chosen[key]
    return currentSub(allSubs[key] ?? [], sub ? ALIAS[key]?.[sub] ?? sub : sub)
  }
  // На виду: те же по тому же порядку, без спрятанных без команды (открытый — всегда на своём месте)
  const subsBy = Object.fromEntries(sections.map((s) => [s.key,
    visibleSubs(s.key, allSubs[s.key] ?? [], { active: activeSub(s.key), lean, hasTasks, emptyStock })])) as Record<Page, Sub[]>
  // Телефон: внизу ежедневные разделы и «Ещё» (сетка значков остальных разделов, свой аватар и «Помощь»)
  const main = phoneMain(me)
  const extra = me.doctor ? sections.filter((x) => !main.includes(x.key)) : sections.slice(MOBILE_MAIN)
  // Красные числа разделов из «Ещё» (телефон: «Платформа» — обращения клиник без ответа) — в число на «Ещё» и у значка
  const extraSum = (key: Page) => {
    const sum = sumOf(counts, key, subsBy[key] ?? [], loud)
    return sum.loud ? sum.total : 0
  }
  const extraTotal = extra.reduce((n, s) => n + extraSum(s.key), 0)
  // Меню блока «Я» и «Помощи» (компьютер — карточка у кнопки, телефон — лист)
  const [menu, setMenu] = useState<'me' | 'help' | null>(null)
  const meButton = useRef<HTMLButtonElement>(null)
  // 🔔 Колокольчик (src/bell): компьютер — кнопка вверху меню, у логотипа; телефон — вверху справа (bell/PhoneBell)
  const [bell, setBell] = useState(false)
  const bellButton = useRef<HTMLButtonElement>(null)
  const unreadNow = useUnread(Boolean(me.doctor)).data?.unread
  const unread = unreadNow ?? 0
  // Свой звук Tish: непрочитанных стало больше (новая запись, заявка, вопрос) — короткое «вжж»; первая загрузка молчит
  useNoticeSound(unreadNow)
  const closeBell = useCallback(() => setBell(false), [])
  // Поиск по приложению (src/search): кнопка в меню и ⌘K / Ctrl+K / «/» (компьютер), лупа вверху и «Ещё» (телефон).
  // После первого открытия остаётся в дереве (закрытым): его «＋ Расход» живёт и после закрытия поиска
  const [search, setSearch] = useState(false)
  const [searchUsed, setSearchUsed] = useState(false)
  const openSearch = useCallback(() => {
    setSearchUsed(true)
    setMenu(null)
    setBell(false)
    setSearch(true)
  }, [])
  const toggleSearch = useCallback(() => {
    if (search) setSearch(false)
    else openSearch()
  }, [search, openSearch])
  const closeSearch = useCallback(() => setSearch(false), [])
  const helpButton = useRef<HTMLButtonElement>(null)
  const closeMenu = useCallback(() => setMenu(null), [])
  // Лист подразделов (телефон): «назад» закрывает его
  const [sheet, setSheet] = useState<Page | null>(null)
  useBack(sheet ? () => setSheet(null) : null)
  // Лист подразделов — потянуть вниз, закрыть (как остальные нижние листы)
  const subCard = useRef<HTMLDivElement>(null)
  useSwipeDown(subCard, sheet ? () => setSheet(null) : null)
  // Место панели вкладок подразделов (телефон): раздел кладёт её туда порталом
  const [tabsSlot, setTabsSlot] = useState<HTMLElement | null>(null)
  // Место «?» подраздела в панели вкладок: панель отдаёт его (ref), подраздел кладёт туда «?» (SubHelp)
  const [helpSlot, setHelpSlot] = useState<HTMLElement | null>(null)
  // Раздел из «Ещё»: место «?» в шапке «‹ Название» рядом с лупой (вкладки кладут туда свой «?» порталом)
  const [miniHelpSlot, setMiniHelpSlot] = useState<HTMLElement | null>(null)
  // Чат «Спросить помощника»: null — закрыт; открывают меню, круглая кнопка и страницы «Помощи» (lib/helpChat.ts)
  const help = useHelpChat()
  const phone = useMedia('(max-width: 760px)')
  // Страница раздела (телефон): тот же шаг «назад», что у листа (sheet), но на весь экран вместо листа — у «Пациентов»,
  // «Кассы» и «Склада», пока человек в этом разделе
  // Два подраздела (касса регистратуры: «К оплате» и «Касса дня») — страница из двух строк лишняя: сразу экран, выбор — листом
  const hubbed = (key: Page) => HUB_SECTIONS.has(key) && (subsBy[key]?.length ?? 0) > 2
  const hub = phone && sheet != null && sheet === page && hubbed(sheet) ? sheet : null
  useHubScroll(hub)
  // UI v2: в нижнем меню телефона — залитые иконки (docs/ui-v2.md); подписи и роли кнопок прежние
  const filled = phone && isUiV2()
  // Компьютер: меню можно свернуть до полосы иконок — расписанию больше места (выбор запоминается).
  // Кнопка — у логотипа, на одном месте в обоих видах; клавиша «[». Ноутбук до 1366px, пока ни разу не
  // выбирали, — свёрнуто: 220px меню там — шестая часть экрана, а расписанию нужна ширина
  const [narrow, toggleNarrow] = useFullView('sidebar-narrow', () => matches(NARROW_BY_DEFAULT))
  // Подсказка у иконки свёрнутого меню (раздел без подразделов, «Помощь», «Я», кнопка меню)
  const [tip, setTip] = useState<{ text: string; top: number; left: number } | null>(null)
  // Стрелкой › можно раскрыть любой раздел (и открытый — быстрый переход в подраздел другого раздела без
  // ухода с экрана). Не запоминаем: перешли в другой раздел — снова всё свёрнуто (кроме «Настроек»)
  const [toggled, setToggled] = useState<Partial<Record<Page, boolean>>>({})
  const [toggledFor, setToggledFor] = useState(page)
  if (toggledFor !== page) {
    setToggledFor(page)
    setToggled({})
  }
  // С 2026-11-11 подразделы открытого раздела — вкладками над страницей (layout/section.tsx), поэтому в
  // дереве он сам не раскрыт: меню короче и не дублирует вкладки. «Настройки» — так же (с 2026-11-13 — тоже
  // вкладками; раскрытые 10 пунктов выталкивали «Помощь» и «Я» за низ экрана 1366×768). Стрелка › раскрывает
  // любой раздел; наведение мышью — панель подразделов справа (и у развёрнутого меню, с 2026-11-13)
  const expanded = (key: Page) => toggled[key] ?? false
  useSearchHotkeys(Boolean(me.doctor || me.platform) && !phone, toggleSearch, openSearch)
  // Панель подразделов у раздела под мышью (свёрнутое меню — и нажатого пальцем)
  const [fly, setFly] = useState<{ key: Page; top: number; left: number } | null>(null)
  const flyTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  // Раздел, с которого панель открыли клавишей «→» (Esc вернёт на него фокус)
  const flyFrom = useRef<HTMLElement | null>(null)
  const pointer = useRef<string>('mouse')
  // Панель справа — целиком в окне, прокрутка внутри неё (layout/fitPanels.ts)
  const workspace = useRef<HTMLElement>(null)
  useFitPanels(workspace)
  // Телефон: нижнее меню — у настоящего низа экрана, последний блок страницы докручивается выше него (iPhone, layout/navGap.ts)
  const sidebar = useRef<HTMLElement>(null)
  useNavGap(sidebar, phone)
  useEffect(() => () => clearTimeout(flyTimer.current), [])
  // Панель по нажатию закрывается нажатием мимо неё и Esc
  useEffect(() => {
    if (!fly) return
    const onDown = (e: PointerEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest('.nav-item, .nav-fly')) setFly(null)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setFly(null)
      // Открыли с клавиатуры — фокус обратно на раздел
      if (flyFrom.current && document.activeElement?.closest('.nav-fly')) flyFrom.current.focus()
      flyFrom.current = null
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [fly])
  // Открыли «→» — фокус на первый пункт панели (она в body, Tab до неё от меню не дойдёт)
  useEffect(() => {
    if (fly && flyFrom.current) document.querySelector<HTMLElement>('.nav-fly a')?.focus()
  }, [fly])
  const toggleMenu = useCallback(() => {
    setFly(null)
    setTip(null)
    setMenu(null)
    toggleNarrow()
  }, [toggleNarrow])
  // «[» — свернуть/развернуть меню (как в Linear). Не мешает вводу: в поле, списке, редакторе — это просто
  // символ; с Ctrl/Alt/⌘ — чужие сочетания (браузера, раскладки)
  useEffect(() => {
    if (phone) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '[' || e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.repeat) return
      const t = e.target
      if (t instanceof HTMLElement && (t.isContentEditable || t.closest('input, textarea, select, [contenteditable], [role="textbox"], [role="combobox"], [role="listbox"]'))) return
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return
      e.preventDefault()
      toggleMenu()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [phone, toggleMenu])
  /** Свёрнутое меню: подсказка справа от иконки при наведении и фокусе с клавиатуры (подписи спрятаны). */
  const tipOn = (text: string) => narrow ? {
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => showTip(text, e.currentTarget),
    onMouseLeave: () => setTip(null),
    onFocus: (e: React.FocusEvent<HTMLElement>) => { if (e.currentTarget.matches(':focus-visible')) showTip(text, e.currentTarget) },
    onBlur: () => setTip(null),
  } : {}
  const showTip = (text: string, el: HTMLElement) => {
    const r = el.getBoundingClientRect()
    setTip({ text, top: r.top + r.height / 2, left: r.right + 8 })
  }
  const go = (key: Page) => {
    setSheet(null)
    setTip(null)
    setMenu(null)
    setFly(null)
    onNavigate(key)
  }
  const goSub = (key: Page, sub: string, tab?: string | null) => {
    // Пункты «Клиники» и «Настроек» — формы: из пункта с несохранёнными правками сначала спросим
    if ((key === 'clinic' || key === 'settings') && key === page && !confirmLeave()) return
    setFly(null)
    // Из листа подразделов — сначала лист закрывается и снимает свой шаг из истории, потом переход (lib/back)
    if (sheet) {
      setSheet(null)
      whenHistorySettled(() => openSub(key, sub, tab))
    } else openSub(key, sub, tab)
  }
  /**
   * Раздел, открытый значком из «Ещё» (мини-приложение): «‹ Название» в его шапке — шаг назад по истории, ровно в сетку
   * (подразделы внутри раздела меняют адрес заменой — lib/sub, — лишних шагов нет). Открыли по ссылке (кнопка бота,
   * закладка) или ушли в другой раздел — «‹» заменяет адрес на #/more: сетка, без шага «вперёд» обратно.
   */
  const [fromGrid, setFromGrid] = useState<string | null>(null)
  if (fromGrid && fromGrid !== page && page !== 'more') setFromGrid(null)
  const fromMore = (key: Page) => {
    setFromGrid(key)
    go(key)
  }
  const backToGrid = () => {
    // Формы «Клиники» и «Настроек»: несохранённые правки — сначала спросим, как при смене подраздела
    if ((page === 'clinic' || page === 'settings') && !confirmLeave()) return
    if (fromGrid === page) {
      setFromGrid(null)
      window.history.back()
    } else window.location.replace(`${window.location.pathname}${window.location.search}#/more`)
  }
  // Раздел из «Ещё» на телефоне — своя шапка «‹ Название» и вкладки подразделов (layout/section.tsx). Так же — «Помощь»,
  // «Я» (аватар) из сетки: страницы-списки на весь экран, не листы (2026-12-10, владелец: «почему все
  // другие вкладки сразу открываются, а здесь подвкладки?»). Пункт «Помощи» или «Я» (#/help/guide) — уже свой экран с «‹ Назад»
  const helpItem = useItemOf('help')
  const meItem = useItemOf('me')
  // «Сообщество» на телефоне — вкладка посередине нижнего меню (communityTab ниже): своя шапка, без «‹» в сетку «Ещё»
  const section = phone && Boolean(me.doctor) && extra.some((s) => s.key === page) && page !== 'community'
  const miniTitle = section ? sections.find((x) => x.key === page)?.title ?? ''
    : !phone ? null
    : page === 'help' && !helpItem && me.doctor ? 'Помощь'
    : page === 'me' && !meItem ? 'Мои настройки'
    : null
  const mini = section
  // «Настройки», «Клиника», «Платформа» из «Ещё»: без пункта в адресе — список пунктов (layout/ItemsList), с пунктом — шапка
  // «‹ Пункт», она и «назад» телефона ведут в список (2026-12-10)
  const listItem = useItemOf(page)
  const listSub = section && isItemsPage(page) && listItem ? (subsBy[page] ?? []).find((s) => s.key === activeSub(page)) : undefined
  const headTitle = listSub ? listSub.title : miniTitle
  const headBack = listSub ? () => { if (confirmLeave()) backToList(page) } : backToGrid
  /**
   * Телефон, середина нижнего меню (2026-12-17, владелец: «как в банковском приложении — посередине под Tish AI поставь
   * сообщество»): круглая кнопка «Сообщество» в панели (раздел, с подписью и числом непрочитанных), а над ней в «горбике» панели —
   * кружок «Tish AI» (ИИ-ассистент, 2026-12-12). Ассистент — не вкладка: открывает чат поверх экрана (тот же, что
   * «Помощь → Спросить помощника»). Середина — после второго раздела снизу: по бокам по два, вкладки равной ширины.
   */
  const bottomMain = sections.filter((x) => !extra.includes(x))
  const askAfter = phone && me.doctor && bottomMain.length ? bottomMain[Math.min(1, bottomMain.length - 1)]!.key : null
  const communityTab = (
    <button type="button" className={page === 'community' ? 'nav center-tab active' : 'nav center-tab'} data-section="community"
      aria-current={page === 'community' ? 'page' : undefined}
      onClick={(e) => {
        if (bell || search) {
          setBell(false)
          setSearch(false)
          const el = e.currentTarget
          whenHistorySettled(() => el.click())
          return
        }
        setMenu(null)
        go('community')
      }}>
      <span className="center-orb" aria-hidden="true"><Icon name="community" filled={filled} /></span>
      <span>Сообщество</span>
      <NavCount badge n={counts.community ?? 0} loud={false} label={countLabel('community', null, 'Сообщество', counts.community ?? 0)} />
    </button>
  )
  const askTab = (
    <button type="button" className={help ? 'ask-tab open' : 'ask-tab'} data-tour="assistant"
      aria-label="Ассистент Tish" aria-haspopup="dialog" aria-expanded={help != null}
      onClick={() => {
        if (help) {
          closeHelpChat()
          return
        }
        setMenu(null)
        // Открыт лист «Уведомлений» или поиск — сначала он снимает свой шаг из истории, потом чат (lib/back)
        if (bell || search) {
          setBell(false)
          setSearch(false)
          whenHistorySettled(() => openHelpChat())
          return
        }
        openHelpChat()
      }}>
      <span className="ask-orb" aria-hidden="true"><AssistIcon /></span>
      <span className="ask-label" aria-hidden="true">Tish AI</span>
    </button>
  )
  const showFly = (key: Page, el: HTMLElement) => {
    const r = el.getBoundingClientRect()
    setFly({ key, top: r.top, left: r.right + 6 })
  }
  /** Панель подразделов по наведению: у свёрнутого меню — всегда, у развёрнутого (с 2026-11-13) — на компьютере
   *  с мышью, если раздел не раскрыт стрелкой › (тогда подразделы и так списком под ним). */
  const canFly = (key: Page) => Boolean(subsBy[key]?.length) && !phone
    && (narrow || (!expanded(key) && matches('(hover: hover) and (pointer: fine)')))
  const enter = (key: Page, el: HTMLElement) => {
    if (!canFly(key) || pointer.current === 'touch') return
    clearTimeout(flyTimer.current)
    // Развёрнутое меню: подольше ждём — мышь часто просто проходит по меню к странице, панель не должна мигать
    flyFrom.current = null
    flyTimer.current = setTimeout(() => showFly(key, el), fly ? 0 : narrow ? 120 : 150)
  }
  const leave = () => {
    if (pointer.current === 'touch') return
    clearTimeout(flyTimer.current)
    flyTimer.current = setTimeout(() => setFly(null), narrow ? 200 : 250)
  }
  /** Клавиатура: «→» на разделе — его подразделы панелью, фокус на первый пункт; Esc — закрыть, фокус назад. */
  const flyKey = (key: Page, e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== 'ArrowRight' || !subsBy[key]?.length || phone || (!narrow && expanded(key))) return
    e.preventDefault()
    const button = e.currentTarget
    clearTimeout(flyTimer.current)
    flyFrom.current = button
    showFly(key, button.closest('.nav-item') as HTMLElement)
  }
  /** Телефон: у раздела два подраздела и больше — повторное нажатие внизу (раздел уже открыт) открывает их лист. */
  const sheetable = (key: Page) => phone && (subsBy[key]?.length ?? 0) > 1
  const clickSection = (key: Page, e: React.MouseEvent<HTMLButtonElement>) => {
    // Телефон: разделы со страницей раздела (HUB_SECTIONS) — сразу она (ниже); остальные — сразу их экран (последний
    // открытый подраздел, как на компьютере), лист подразделов — повторным нажатием или заголовком «· Все ⌄»
    if (sheetable(key) && matches('(max-width: 760px)')) {
      setMenu(null)
      // «Пациенты», «Касса», «Склад» (владелец 2026-12-10, «пусть сразу открывается эти страницы»): нажатие — сразу
      // страница раздела (SectionHub) со списком подразделов, из любого места; повторное нажатие её не закрывает
      if (hubbed(key)) {
        if (key === page) {
          setSheet(key)
          return
        }
        const open = () => {
          go(key)
          setSheet(key)
        }
        if (sheet) {
          setSheet(null)
          whenHistorySettled(open)
        } else open()
        return
      }
      if (key === page) {
        setSheet((s) => (s === key ? null : key))
        return
      }
      // Открыт лист другого раздела — сначала он снимает свой шаг из истории, потом переход (lib/back)
      if (sheet) {
        setSheet(null)
        whenHistorySettled(() => go(key))
      } else go(key)
      return
    }
    // Свёрнутое меню и палец (сенсорный ноутбук): наведения нет — нажатие показывает подразделы
    if (narrow && pointer.current === 'touch' && subsBy[key]?.length && !matches('(max-width: 760px)')) {
      const el = e.currentTarget.closest('.nav-item') as HTMLElement
      clearTimeout(flyTimer.current)
      if (fly?.key === key) setFly(null)
      else showFly(key, el)
      return
    }
    go(key)
  }
  const subLinks = (key: Page, className: string) => {
    const active = key === page ? activeSub(key) : null
    let group: string | undefined
    return (subsBy[key] ?? []).map((s) => {
      const n = countOf(counts, key, s.key)
      const head = s.group && s.group !== group ? <p key={`g:${s.group}`} className="nav-group">{s.group}</p> : null
      group = s.group
      const on = s.key === active
      return (
        <Fragment key={s.key}>
          {head}
          <a className={on ? `${className} active` : className} href={subHref(key, s.key)} aria-current={on ? 'page' : undefined}
            aria-label={n ? countLabel(key, s.key, s.title, n) : undefined}
            onClick={(e) => { e.preventDefault(); goSub(key, s.key) }}>
            <SubIcon page={key} sub={s.key} />
            <span className="nav-sub-title">{s.title}</span>
            <NavCount n={n} loud={isLoud(loud, key, s.key)} />
          </a>
        </Fragment>
      )
    })
  }
  const closeSheet = useCallback(() => setSheet(null), [])
  const nav: NavApi = { openSheet: setSheet, sheet, subs: (key) => subsBy[key] ?? [], active: activeSub, go: goSub, counts, loud, tabsSlot, helpSlot, setHelpSlot,
    openBell: () => setBell(true), unread, openSearch, mini, miniHelpSlot }
  const sheetSection = sheet ? sections.find((s) => s.key === sheet) : undefined
  const hubSection = hub ? sections.find((s) => s.key === hub) : undefined
  const { name } = useWhoAmI(me)
  const meHead = <><Avatar me={me} size="lg" /><p className="menu-who"><strong>{name}</strong><span className="hint">{role} · {clinic}</span></p></>
  const openMenu = (which: 'me' | 'help') => {
    setFly(null)
    setMenu((m) => (m === which ? null : which))
  }
  // «Ещё» (#/more): свой аватар, поиск и значки — разделы по правам роли (те же, что в меню компьютера) и «Помощь». Что и так
  // под рукой, плиткой не повторяем (2026-12-27, владелец: «они же есть отдельно, зачем дублировать?»): «Сообщество» — вкладка
  // посередине нижнего меню, уведомления — колокольчик вверху (bell/PhoneBell)
  const tiles: MoreTile[] = [
    ...extra.filter((s) => !(s.key === 'community' && askAfter)).map((s) => ({ key: s.key, title: s.title, icon: <Icon name={s.key} />, count: extraSum(s.key),
      countLabel: countLabel(s.key, null, s.title, extraSum(s.key)).slice(s.title.length + 2), onOpen: () => fromMore(s.key) })),
    // Страница, как разделы (а не лист поверх сетки): «‹» и «назад» — обратно в сетку
    ...(me.doctor ? [{ key: 'help', title: 'Помощь', icon: <Icon name="help" />, count: 0, active: page === 'help', onOpen: () => fromMore('help') }] : []),
  ]
  const moreGrid = (
    <MoreGrid onSearch={openSearch} tiles={tiles}
      promo={me.doctor ? <NewsCarousel me={me} /> : null}
      today={me.doctor ? <ClinicToday me={me} /> : null}
      links={me.doctor ? <MoreLinks me={me} /> : null}
      who={(
      <button type="button" className="more-who-btn" aria-label={`${name}, ${role}: профиль, оформление, выход`} onClick={() => fromMore('me')}>
        <Avatar me={me} size="lg" />
        <span className="more-who"><strong>{name}</strong><span className="hint">{role} · {clinic}</span></span>
        <span className="chev" aria-hidden="true">›</span>
      </button>
    )} />
  )
  return (
    <div className={narrow ? 'shell narrow' : 'shell'}>
      {/* Новогоднее оформление с 1.12 по 10.01 (lib/Festive); клиника может выключить, сотрудник — скрыть у себя */}
      <Festive clinicOff={me.clinic?.festiveOff} />
      <aside ref={sidebar} className="sidebar">
        <div className="brand-row">
          {/* Логотип — на главную (расписание), как на любом сайте */}
          <button type="button" className="brand" aria-label="На главную — расписание" onClick={() => go('schedule')} {...tipOn('Tish — на главную')}>
            <img src={LOGO} alt="" width={34} height={34} />
            <span>Tish</span>
          </button>
          {me.doctor && !phone && (
            <button ref={bellButton} type="button" className={bell ? 'bell-btn active' : 'bell-btn'} aria-haspopup="dialog" aria-expanded={bell}
              aria-label={unread > 0 ? `Уведомления: непрочитанных ${unread}` : 'Уведомления'} data-tour="bell"
              onClick={() => { setMenu(null); setFly(null); setBell((b) => !b) }} {...tipOn(unread > 0 ? `Уведомления · ${unread}` : 'Уведомления')}
              title={narrow ? undefined : 'Уведомления'}>
              <BellIcon />
              {unread > 0 && <span className="bell-badge" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
            </button>
          )}
          {/* Свернуть/развернуть — справа от логотипа (2026-11-21, владелец); в свёрнутом меню — под логотипом */}
          {!phone && (
            <button type="button" className="sidebar-toggle" aria-expanded={!narrow} aria-label={narrow ? 'Развернуть меню' : 'Свернуть меню'}
              aria-keyshortcuts="[" onClick={toggleMenu} {...tipOn('Развернуть меню · [')} title={narrow ? undefined : 'Свернуть меню · ['}>
              <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><path d="M9.5 4.5v15" />
                <path d={narrow ? 'M13.5 10l2 2-2 2' : 'M16 10l-2 2 2 2'} />
              </svg>
            </button>
          )}
        </div>
        {/* Кто вошёл — внизу, блоком «Я»; здесь только клиника */}
        <div className="clinic">
          <strong>{clinic}</strong>
        </div>
        {!phone && (
          <button type="button" className="search-open" aria-haspopup="dialog" aria-expanded={search} aria-keyshortcuts="Control+K Meta+K /"
            aria-label="Поиск по Tish" onClick={openSearch} {...tipOn(`Поиск · ${shortcutLabel()}`)}>
            <SearchIcon /><span className="search-open-label">Поиск</span><kbd aria-hidden="true">{shortcutLabel()}</kbd>
          </button>
        )}
        <nav aria-label="Разделы">
          {sections.map((s) => {
            const askHere = s.key === askAfter
            const subs = subsBy[s.key] ?? []
            const open = subs.length > 0 && expanded(s.key)
            const sum = sumOf(counts, s.key, subs, loud)
            const total = sum.total
            return (
              <Fragment key={s.key}>
              <div className={['nav-item', open ? 'open' : '', extra.includes(s) ? 'extra' : '', s.key === page && activeSub(s.key) ? 'sub-active' : ''].join(' ').trim()}
                onMouseEnter={(e) => enter(s.key, e.currentTarget)} onMouseLeave={leave}>
                <div className="nav-row">
                  <button type="button" className={['nav', s.key === page ? 'active' : ''].join(' ').trim()} data-section={s.key} data-tour={`nav-${s.key}`}
                    aria-current={s.key === page ? 'page' : undefined}
                    aria-label={narrow ? (total > 0 ? `${s.title} · ${countLabel(s.key, null, s.title, total).slice(s.title.length + 2)}` : s.title) : undefined}
                    {...(subs.length ? {} : tipOn(s.title))}
                    {...(sheetable(s.key) && s.key === page ? { ...(hubbed(s.key) ? {} : { 'aria-haspopup': 'menu' as const }), 'aria-expanded': sheet === s.key } : {})}
                    onPointerDown={(e) => { pointer.current = e.pointerType }}
                    onKeyDown={(e) => flyKey(s.key, e)}
                    onClick={(e) => {
                      // Телефон: открыт лист «Уведомлений» — вкладка внизу его закрывает и делает своё (лист сначала
                      // снимает свой шаг из истории, потом переход — lib/back)
                      if ((bell || search) && phone) {
                        setBell(false)
                        setSearch(false)
                        const el = e.currentTarget
                        whenHistorySettled(() => el.click())
                        return
                      }
                      clickSection(s.key, e)
                    }}>
                    <Icon name={s.key} filled={filled} /> <span>{s.title}</span>
                    <NavCount badge n={total} loud={sum.loud} label={countLabel(s.key, null, s.title, total)} />
                  </button>
                  {subs.length > 0 && (
                    <button type="button" className="nav-chev" aria-expanded={open} aria-label={`${open ? 'Свернуть' : 'Раскрыть'} подразделы: ${s.title}`}
                      onClick={() => setToggled((t) => ({ ...t, [s.key]: !open }))}>
                      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6-6 6" /></svg>
                    </button>
                  )}
                </div>
                {open && !narrow && <div className="nav-sub" role="group" aria-label={s.title}>{subLinks(s.key, 'nav-subitem')}</div>}
                {fly?.key === s.key && !phone && (narrow || !open) && (
                  <FlyPanel top={fly.top} left={fly.left} title={s.title} onOpen={() => go(s.key)}>{subLinks(s.key, 'nav-subitem')}</FlyPanel>
                )}
              </div>
              {askHere && communityTab}
              {askHere && askTab}
              </Fragment>
            )
          })}
          {/* Телефон: «Ещё» — сетка значков остальных разделов, свой аватар и «Помощь» (на компьютере кнопки нет) */}
          <button type="button" className={extra.some((s) => s.key === page && !(s.key === 'community' && askAfter)) || page === 'me' || page === 'help' || page === 'more' ? 'nav more active' : 'nav more'}
            aria-current={page === 'more' ? 'page' : undefined} data-tour="more" onClick={() => {
              setMenu(null)
              setSheet(null)
              // Открыт лист «Уведомлений» или поиск — «Ещё» просто закрывает его
              if ((bell || search) && phone) {
                setBell(false)
                setSearch(false)
                return
              }
              if (page !== 'more') go('more')
            }}>
            <Icon name="more" filled={filled} /> <span>Ещё</span>
            {/* Только то, что ждёт внутри «Ещё»; непрочитанные уведомления — числом на колокольчике вверху */}
            <NavCount badge n={extraTotal} loud label={`Ещё: новое — ${extraTotal}`} />
          </button>
        </nav>
        {me.doctor && !phone && (
          <button ref={helpButton} type="button" className={help || menu === 'help' || page === 'help' ? 'nav help-nav active' : 'nav help-nav'}
            aria-haspopup="dialog" aria-expanded={menu === 'help'} data-tour="help"
            aria-label="Помощь" onClick={() => openMenu('help')} {...tipOn('Помощь')}>
            <Icon name="help" /> <span>Помощь</span>
          </button>
        )}
        {!phone && (
          <button ref={meButton} type="button" className={menu === 'me' || page === 'me' ? 'me-block active' : 'me-block'}
            aria-haspopup="dialog" aria-expanded={menu === 'me'} data-tour="me" aria-label={`${name}, ${role}: профиль, оформление, выход`}
            onClick={() => openMenu('me')} {...tipOn(`${name} · ${role}`)}>
            <Avatar me={me} />
            <span className="me-text"><strong>{name}</strong><span>{role}</span></span>
          </button>
        )}
      </aside>
      {tip && narrow && createPortal(
        <div className="nav-tip" role="tooltip" style={{ top: tip.top, left: tip.left }}>{tip.text}</div>, document.body)}
      {menu === 'me' && (
        <MenuPanel label="Я: мои настройки" anchor={meButton} phone={phone} head={meHead} onClose={closeMenu}>
          <MeMenuItems me={me} onPick={closeMenu} />
        </MenuPanel>
      )}
      {menu === 'help' && (
        <MenuPanel label="Помощь" anchor={helpButton} phone={phone} head={<><Icon name="help" /><h2>Помощь</h2></>} onClose={closeMenu}>
          {/* Новости и советы: на компьютере — в правой колонке расписания под календарём (владелец 2026-12-18: в «Помощи»
              карусель обрезалась и мешала), на телефоне — вверху «Ещё» */}
          <HelpMenuItems me={me} onChat={() => openHelpChat()} onPick={closeMenu} />
        </MenuPanel>
      )}
      {bell && (
        <BellPanel anchor={bellButton} phone={phone} onClose={closeBell} onOpen={(link) => {
          setSheet(null)
          // Лист закрылся и снял свой шаг из истории — тогда переход (lib/back)
          whenHistorySettled(() => onOpenLink?.(link))
        }} />
      )}
      {searchUsed && (
        <Suspense fallback={null}>
          <AppSearch me={me} open={search} phone={phone} onClose={closeSearch} go={go} goSub={goSub} onOpenLink={onOpenLink}
            ctx={{ sections, subs: (key) => subsBy[key] ?? [], lean }} />
        </Suspense>
      )}
      {sheetSection && !hub && (
        <NavSheet section={sheetSection} subs={subsBy[sheetSection.key] ?? []} active={activeSub(sheetSection.key)}
          remembered={chosen[sheetSection.key] != null} current={sheetSection.key === page} counts={counts} loud={loud}
          card={subCard} onPick={(sub, tab) => goSub(sheetSection.key, sub, tab)} onClose={closeSheet}
          innerOf={(sub) => {
            // Вкладки внутри подраздела (раскрываются «⌄» в листе) — по тем же правам, что на странице; открытая — из адреса
            const at = innerTabInHash(sheetSection.key, sub)
            return { tabs: innerTabsOf(sheetSection.key, sub, me, { lean, active: at }), at }
          }} />
      )}
      {/* Напоминания админу (договор) и приглашение в опрос — на главном экране, чтобы не занимать место в каждом разделе;
          «Заполните профиль» и «Что настроить» (2026-11-30) — в «Настройках» и «Я», не над расписанием */}
      <main ref={workspace} className="workspace"><NavContext.Provider value={nav}><DemoBanner />{me.doctor && isWorkPage(page) && <ClinicHere me={me} phone={phone} />}{hub && hubSection ? <>
          <MiniHead title={hubSection.title} backLabel={`${hubSection.title} — назад к разделу`} onBack={closeSheet}><PhoneSearchButton className="mini-search" /><PhoneBell className="head-bell" /></MiniHead>
          <SectionHub me={me} section={hubSection} subs={subsBy[hub] ?? []} active={activeSub(hub)} counts={counts} loud={loud}
            onPick={(sub) => goSub(hub, sub)} onClose={closeSheet} />
        </> : headTitle != null && <MiniHead title={headTitle} onBack={headBack} backLabel={listSub ? `${listSub.title} — назад в список «${miniTitle}»` : undefined}><span className="mini-help" ref={setMiniHelpSlot} /><PhoneSearchButton className="mini-search" /></MiniHead>}<div className={mini ? 'sub-tabs-slot mini' : 'sub-tabs-slot'} ref={setTabsSlot} hidden={hub != null} /><OfflineNotice /><OldBrowserNotice />{page === 'more' && moreGrid}{page === 'schedule' && <><AdminNotices me={me} />{!demo && <LabInvite />}{!demo && <SurveyInvite me={me} />}<TipOfDay me={me} /></>}{(page === 'settings' || page === 'me') && !demo && <ProfileNotice me={me} />}{page === 'settings' && <SetupHint me={me} />}<div className="hub-under" hidden={hub != null}>{children}</div></NavContext.Provider><PanelModal area={workspace} /></main>
      {/* Ассистент Tish на компьютере — круглая кнопка внизу справа (с 2026-11-30, владелец: «в ноуте нету помощи внизу
          справа»), пункт «Помощь» в меню остаётся. На телефоне вместо неё — кнопка посередине нижнего меню (askTab, 2026-12-12) */}
      {me.doctor && !phone && HELP_PAGES.includes(page) && !help && (
        <button type="button" className="help-fab assist-fab" onClick={() => openHelpChat()} aria-label="Ассистент Tish">
          <AssistIcon />
        </button>
      )}
      {me.doctor && <WakeIndicator />}
      {help && (
        <div className="help-float" onClick={(e) => e.target === e.currentTarget && closeHelpChat()}>
          <Suspense fallback={null}><HelpChatPanel key={help.ticketId ?? 'new'} me={me} ticketId={help.ticketId} voice={help.voice} onClose={closeHelpChat}
            onOpenLink={(link) => whenHistorySettled(() => onOpenLink?.(link))} /></Suspense>
        </div>
      )}
      {/* Тур при первом входе (один раз на человека) и «Пройти тур ещё раз» из «Помощи» */}
      <NewRequestToast count={requests} onOpen={() => go('schedule')} />
      <TourHost me={me} page={page} />
      {/* Первый запуск установленного приложения — предложить уведомления (после тура) */}
      <PushPrompt me={me} />
    </div>
  )
}

/**
 * Подразделы у свёрнутого меню — панель рядом с иконкой раздела. Своё место в окне: не выходит за
 * низ экрана (у «Настроек» пунктов много — поднимается выше и прокручивается).
 */
function FlyPanel({ top, left, title, onOpen, children }: { top: number; left: number; title: string; onOpen: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [y, setY] = useState(top)
  useLayoutEffect(() => {
    const h = ref.current?.offsetHeight ?? 0
    setY(Math.max(8, Math.min(top, window.innerHeight - h - 8)))
  }, [top])
  // В body, поверх всего: меню слева — свой слой (sticky), внутри него панель ушла бы под расписание.
  // События React идут по дереву компонентов, а не DOM: уход мыши на панель — не «ушла из раздела»
  return createPortal(
    <div ref={ref} className="nav-fly" role="group" aria-label={title} style={{ top: y, left }}>
      <button type="button" className="nav-fly-head" onClick={onOpen}>{title}</button>
      {children}
    </div>,
    document.body,
  )
}

/**
 * Страница раздела (SectionHub) открылась — с верха страницы; закрылась — экран раздела там, где его оставили (он под ней
 * не размонтирован, только спрятан).
 */
function useHubScroll(hub: Page | null) {
  const saved = useRef(0)
  useLayoutEffect(() => {
    if (!hub) return
    saved.current = window.scrollY
    window.scrollTo(0, 0)
    return () => {
      const y = saved.current
      requestAnimationFrame(() => window.scrollTo(0, y))
    }
  }, [hub])
}
