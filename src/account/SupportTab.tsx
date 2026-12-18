import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'

import { api, ApiError, unwrap, upload, type Schemas } from '../api/client'
import { openHelpChat } from '../lib/helpChat'
import { useClose } from '../lib/useClose'
import { formatPhone, shortDate } from '../lib/time'
import { DeveloperContacts } from './Contacts'
import { ShotPicker, TicketPanel } from './TicketThread'
import { ticketForm } from './tickets'
import { TICKET_KINDS, TICKET_STATUS } from './texts'
import { EmptyState } from '../layout/EmptyState'
import { Loading } from '../layout/Loading'
import { rowOpen } from '../lib/rowClick'
import { Fold } from '../layout/Fold'
import { openMine } from '../lib/route'
import './support.css'

type Me = Schemas['BookingViewsMe']
type Thread = Schemas['SupportTicketsThread']

/** Частые вопросы врачей — ответ сразу, без звонка в поддержку. */
const FAQ: [string, string][] = [
  ['Не появилась кнопка «Открыть»', 'Нажмите /start в чате с ботом. Если кнопки всё равно нет — попросите руководителя проверить ваш Telegram в «Клиника → Персонал».'],
  ['Вижу старую версию', 'Закройте приложение (свайп вниз) и откройте снова из бота; на компьютере — обновите страницу.'],
  ['Не приходят уведомления', 'Проверьте, что чат с ботом не на «Без звука» и вы нажимали /start. Уведомления приходят врачу его приёмов.'],
  ['Пациенту не дошло напоминание в Telegram', 'Пациент мог удалить чат с ботом. Напомните в WhatsApp или позвоните — кнопки в карточке приёма.'],
  ['«Время занято», хотя окно пустое', 'Его только что занял другой пациент или заявка. Обновите расписание — сетка покажет свободное.'],
]

/**
 * «Помощь → Написать в Tish» — одно место для обращений к команде Tish (с 2026-11-13 вместо «Техподдержки»,
 * «Написать разработчикам» и «Предложить идею»). Раскладка 2026-12-18: сверху полосой «Написать» (одна форма, тип —
 * в панели справа; ассистент Tish AI — только подсказкой) и рядом компактно «Срочно — позвонить или написать» (свёрнуто:
 * обычно хватает обращения); ниже «Мои обращения» списком на всю ширину с фильтром «С ответом / Все»; ниже частые вопросы.
 */
export function SupportTab({ me, clinic, header, onPanel, initialTicket, initialHelp = false }: {
  me: Me
  clinic?: Schemas['ClinicView']
  header: ReactNode
  onPanel: (open: boolean) => void
  /** Кнопка бота «Открыть ответ»: сразу переписка по обращению. */
  initialTicket?: number
  /** Старые ссылки «Спросить помощника» (#/help/chat): сразу чат с помощником. */
  initialHelp?: boolean
}) {
  const list = useQuery({ queryKey: ['support-tickets'], queryFn: () => unwrap(api.GET('/api/support/tickets')) })
  /** Что открыто справа: новое обращение ('new') или обращение (id). Чат с помощником — не здесь, а окном Shell. */
  const [opened, setOpened] = useState<number | 'new' | null>(initialTicket ?? null)
  const close = () => setOpened(null)
  // Чат с помощником — то же окно, что из меню «Помощь» (lib/helpChat.ts), а не панель этой страницы
  // Один раз: скрытый раздел (Activity в App.tsx) снимает эффекты и при возврате запускает их снова
  const shownOnce = useRef(false)
  useEffect(() => {
    if (initialHelp && !shownOnce.current) openHelpChat()
    shownOnce.current = true
  }, [initialHelp])
  // Переписку из чата помощи открываем снова чатом, а не обычным обращением (кнопка бота «Открыть ответ» — по id)
  const openedTicket = typeof opened === 'number' ? list.data?.find((t) => t.id === opened) : undefined
  const botThread = openedTicket?.viaBot ? openedTicket.id : null
  const botShown = useRef<number | null>(null)
  useEffect(() => {
    if (botThread == null || botShown.current === botThread) return
    botShown.current = botThread
    openHelpChat(botThread)
  }, [botThread])
  /** Ассистент — окном чата (панель справа закрываем, чтобы окна не легли друг на друга), остальное — панелью справа. */
  const askHelper = (ticketId?: number) => {
    setOpened(null)
    openHelpChat(ticketId)
  }
  const openTicket = (t: Schemas['SupportTicketsTicket']) => (t.viaBot ? askHelper(t.id) : setOpened(t.id))
  // Колонка справа — по тому, что в ней на самом деле: и при открытии по адресу (обращение из бота), не только по кнопке
  const panel = opened === 'new' || (typeof opened === 'number' && !list.isPending && !openedTicket?.viaBot)
  useEffect(() => { onPanel(panel) }, [panel, onPanel])
  const answered = list.data?.filter((t) => t.status === 'ANSWERED').length ?? 0
  /** Фильтр «С ответом / Все» (2026-12-18): ответ команды — то, ради чего открывают страницу. */
  const [onlyAnswered, setOnlyAnswered] = useState(false)
  const showAnswered = onlyAnswered && answered > 0
  const tickets = (list.data ?? []).filter((t) => !showAnswered || t.status === 'ANSWERED')

  return (
    <>
      <section className="schedule-main support-page">
        {header}
        {/* Раскладка 2026-12-18 (владелец: «сделай нормально»): сверху одной полосой «Написать» и «Срочно»,
            ниже «Мои обращения» списком на всю ширину, ещё ниже — частые вопросы свёрнутыми строками */}
        <div className="page-grid support-layout">
          <section className="card-block support-contact" aria-label="Написать в Tish">
            <div className="support-contact-text">
              <h2>Написать команде Tish</h2>
              <p className="hint">Вопрос, что-то не работает или идея — ответ придёт сюда и в Telegram.</p>
              {/* «Спросить помощника» здесь был дублем (2026-12-17, владелец): ассистент — одна кнопка Tish AI внизу и пункт меню «Помощь» */}
              <p className="hint support-ai-hint">Нужен ответ сразу — спросите Tish AI: кнопка внизу экрана или «Помощь» → «Спросить помощника».</p>
            </div>
            <button type="button" className="btn primary support-write" onClick={() => setOpened('new')}><WriteIcon />Написать</button>
          </section>
          <section className="card-block support-urgent">
            <Fold title="Срочно — позвонить или написать напрямую" sub="Поддержка клиники и команда Tish">
              <h3>Поддержка вашей клиники</h3>
              {clinic?.supportUrl || clinic?.supportPhone ? (
                <div className="actions">
                  {clinic.supportUrl && <a className="btn" href={clinic.supportUrl} target="_blank" rel="noopener noreferrer">Написать в Telegram</a>}
                  {clinic.supportPhone && <a className="btn" href={`tel:+${clinic.supportPhone}`}>Позвонить: {formatPhone(clinic.supportPhone)}</a>}
                </div>
              ) : <p className="hint">{me.admin ? 'Контакты не заданы — добавьте их в «Клиника → О клинике».' : 'Контакты пока не заданы — спросите руководителя.'}</p>}
              <h3>Команда Tish</h3>
              <DeveloperContacts />
            </Fold>
          </section>
        <section className="card-block support-list" aria-label="Мои обращения">
          <div className="block-head">
            <h2>Мои обращения</h2>
            {answered > 0 && (
              <div className="chips-pick support-filter" role="group" aria-label="Какие обращения показать">
                <button type="button" className="chip" aria-pressed={showAnswered} onClick={() => setOnlyAnswered(true)}>С ответом · {answered}</button>
                <button type="button" className="chip" aria-pressed={!showAnswered} onClick={() => setOnlyAnswered(false)}>Все · {list.data?.length ?? 0}</button>
              </div>
            )}
          </div>
          {list.error && <p className="error">{list.error.message}</p>}
          {list.isPending ? <Loading /> : tickets.length ? (
            <ul className="support-tickets" aria-label="Мои обращения">
              {tickets.map((t) => {
                const [status, cls] = TICKET_STATUS[t.status ?? 'OPEN'] ?? ['', 's-quiet']
                // Строка: откуда/тип мелким чипом, текст в 1–2 строки, справа статус и дата, кто писал — мелко; нажимается целиком
                return (
                  <li key={t.id} {...rowOpen(() => openTicket(t), 'ticket-row', panel && t.id === opened && 'active', t.status === 'ANSWERED' && 'answered')}>
                    <button type="button" className="row-link ticket-row-link" onClick={() => openTicket(t)}>
                      <span className="chip small s-quiet ticket-src">{t.viaBot ? 'Помощник' : kindTitle(t.kind)}</span>
                      <span className="ticket-preview">{t.preview}</span>
                    </button>
                    {t.author && <span className="ticket-author hint">{t.author}</span>}
                    <span className="ticket-meta">
                      <span className={`chip small ${cls}`}>{status}</span>
                      <span className="hint nowrap ticket-date">{t.updatedAt ? shortDate(t.updatedAt) : ''}</span>
                    </span>
                  </li>
                )
              })}
            </ul>
          ) : !list.error && <EmptyState compact title="Пока нет обращений" />}
        </section>
        <section className="card-block support-faq" aria-label="Частые вопросы">
          <h2>Частые вопросы</h2>
          <div className="support-faq-list">
            {FAQ.map(([q, a]) => <details key={q} className="faq"><summary>{q}</summary><p>{a}</p></details>)}
          </div>
        </section>
        </div>
        {/* Опрос команды Tish — сотрудникам клиник (команда платформы его составляет); бывший пункт меню «Отзыв о Tish» */}
        {!me.platform && (
          <p className="hint support-survey">Есть 2–3 минуты? <button type="button" className="link" onClick={() => openMine('help', 'survey')}>Ответьте на опрос команды Tish</button> — так мы решаем, что делать дальше.</p>
        )}
      </section>
      {opened === 'new' && <NewTicketPanel onClose={close} onSent={(id) => setOpened(id)} />}
      {typeof opened === 'number' && panel && <TicketPanel key={opened} id={opened} onClose={close} />}
    </>
  )
}

/** Тип обращения без эмодзи — для чипа в «Мои обращения». */
function kindTitle(kind?: string | null): string {
  return kind === 'DELETION' ? 'Удаление клиники' : (TICKET_KINDS[kind ?? 'QUESTION'] ?? TICKET_KINDS.QUESTION!).title
}

/** «Написать» — карандаш линией (как значки меню «Помощь»), а не эмодзи ✍️. */
function WriteIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3" />
    </svg>
  )
}

/** Одна форма обращения: тип (вопрос / что-то не работает / идея), текст и скриншот. */
function NewTicketPanel({ onClose, onSent }: { onClose: () => void; onSent: (id: number) => void }) {
  useClose(onClose)
  const client = useQueryClient()
  const [kind, setKind] = useState('QUESTION')
  const k = TICKET_KINDS[kind]!
  const [text, setText] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const send = useMutation<Thread, ApiError | Error>({
    mutationFn: async () => upload('/api/support/tickets', await ticketForm({ kind, text }, file)),
    onSuccess: (t) => {
      void client.invalidateQueries({ queryKey: ['support-tickets'] })
      onSent(t.ticket!.id)
    },
  })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    send.mutate()
  }
  return (
    <aside className="panel" aria-label="Написать в Tish">
      <header className="panel-head">
        <h2>Написать в Tish</h2>
        <button type="button" className="btn ghost" aria-label="Закрыть" onClick={onClose}>✕</button>
      </header>
      <form className="form" onSubmit={submit}>
        <div className="field"><span>О чём</span>
          <div className="segments ticket-kinds" role="radiogroup" aria-label="О чём">
            {Object.entries(TICKET_KINDS).map(([key, x]) => (
              <button key={key} type="button" role="radio" aria-checked={kind === key} aria-pressed={kind === key} onClick={() => setKind(key)}>{x.emoji} {x.title}</button>
            ))}
          </div>
        </div>
        <label className="field"><span>Текст</span>
          <textarea rows={6} maxLength={2000} required autoFocus placeholder={k.hint} value={text} onChange={(e) => setText(e.target.value)} /></label>
        <ShotPicker file={file} onChange={setFile} />
        <p className="hint">Не пишите имён и телефонов пациентов и не прикладывайте их снимки — для разбора они не нужны.</p>
        {send.error && <p className="error" role="alert">{send.error instanceof ApiError ? send.error.fieldErrors.text ?? send.error.fieldErrors.file ?? send.error.message : 'Это не картинка — приложите скриншот'}</p>}
        <button type="submit" className="btn primary" disabled={send.isPending || !text.trim()}>Отправить</button>
      </form>
    </aside>
  )
}
