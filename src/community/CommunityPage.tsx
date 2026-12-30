import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type FormEvent, type KeyboardEvent } from 'react'

import { ApiError } from '../api/client'
import { ActionMenu, type ActionItem } from '../layout/ActionMenu'
import { HeadSlotProvider, PageHead } from '../layout/PageHead'
import { SectionTitle } from '../layout/section'
import { useHeadSlot } from '../layout/headSlot'
import { useBack } from '../lib/back'
import { ask, notify } from '../lib/confirm'
import { LOGO } from '../lib/logo'
import { addDays, dateOf, dayTitle, timeOf, todayIn } from '../lib/time'
import { useMedia } from '../lib/useMedia'
import {
  loadEarlier, looksLikePhone, useBan, useChannels, useCommunityMe, useDelete, useEdit, useMarkRead, useMessages, usePin, usePinned, usePost, useReact,
  useReport, REACTIONS,
  type Channel, type Message,
} from './api'
import { onChannelRequest, peekChannelRequest, takeChannelRequest } from './intent'
import { InviteColleague, WeeklyPoll, WhoIsHere } from './Overview'
import { PinnedBar } from './Pinned'
import { MessageBody } from './RichText'
import './community.css'

/** Сколько знаков можно в сообщении (сервер: CommunityService.MAX_LENGTH). */
const MAX = 2000

/**
 * «Сообщество Tish» (2026-12-17, владелец: «как в телеге несколько каналов… все пользователи Tish, могут писать,
 * отвечать»): каналы для сотрудников всех клиник. Компьютер — каналы слева, переписка справа; телефон — список каналов,
 * канал на весь экран со своим «назад». Данных пациентов здесь быть не должно: напоминание над полем и вопрос перед
 * отправкой номера телефона.
 */
export function CommunityPage({ admin = false }: { admin?: boolean }) {
  const [slot, setSlot] = useHeadSlot()
  const phone = useMedia('(max-width: 760px)')
  const channels = useChannels()
  const [openId, setOpenId] = useState<number | null>(null)
  const list = channels.data ?? []
  // Просьба извне («Помощь» → «Обучающие видео»): пока её не сняли — открыт этот канал с раскрытым закреплённым.
  // Снимается, когда человек сам выбирает канал, жмёт «назад» или уходит из раздела (intent.ts следит за адресом)
  const wanted = useSyncExternalStore(onChannelRequest, peekChannelRequest)
  const wantedChannel = wanted ? list.find((c) => c.slug === wanted.slug) : undefined
  // Недописанное — по каналам: сменили канал или открыли правку другого сообщения — черновик ждёт
  const [drafts] = useState(() => new Map<number, string>())
  const pick = (id: number | null) => {
    takeChannelRequest()
    setOpenId(id)
  }
  // Компьютер: сразу первый канал; телефон — список, пока не выбрали
  const current = wantedChannel ?? list.find((c) => c.id === openId) ?? (phone ? undefined : list[0])
  useBack(phone && current ? () => pick(null) : null)
  return (
    <div className="schedule">
      <section className="schedule-main">
        <HeadSlotProvider slot={slot}>
          <PageHead title={<SectionTitle page="community" title="Сообщество" />} slotRef={setSlot} />
          {channels.isError && <p className="error" role="alert">Не удалось загрузить каналы. Обновите страницу.</p>}
          <div className={current ? 'community open' : 'community'}>
            {(!phone || !current) && (
              <div className="community-side">
                {/* 2026-12-17 (владелец: «просто и скромно»): кто здесь, каналы, «Позвать коллегу»; «Тема недели» — в канале «Общий» */}
                <WhoIsHere />
                <nav className="community-channels" aria-label="Каналы">
                  {list.map((c) => <ChannelRow key={c.id} channel={c} active={c.id === current?.id} onOpen={() => pick(c.id)} />)}
                </nav>
                {list.length > 0 && <InviteColleague admin={admin} />}
              </div>
            )}
            {current && <ChannelChat key={current.id} channel={current} drafts={drafts} channels={list} onDiscuss={pick} onBack={phone ? () => pick(null) : undefined}
              pinnedOpen={Boolean(wanted?.pinned) && current === wantedChannel} />}
          </div>
        </HeadSlotProvider>
      </section>
    </div>
  )
}

function ChannelRow({ channel: c, active, onOpen }: { channel: Channel; active: boolean; onOpen: () => void }) {
  return (
    <button type="button" className={['community-channel', active && 'active', c.unread > 0 && 'has-unread'].filter(Boolean).join(' ')}
      aria-current={active ? 'true' : undefined} aria-label={c.unread ? `${c.title}: непрочитанных — ${c.unread}` : c.title} onClick={onOpen}>
      {/* Свой цвет у каждого канала (DESIGN.md: цвета разделов) — список не серый */}
      <span className={`community-emoji tone-${c.slug}`} aria-hidden="true">{c.emoji}</span>
      <span className="community-channel-text">
        <span className="community-channel-title">{c.title}</span>
        {/* В «Новостях Tish» пишет только команда — подпись «Команда Tish:» там лишняя */}
        <span className="community-channel-last">{c.last ? (c.teamOnly ? c.last.text : `${c.last.authorName}: ${c.last.text}`) : c.about}</span>
      </span>
      <span className="community-channel-side">
        {c.last && <span className="community-time">{whenShort(c.last.at)}</span>}
        {c.unread > 0 && <span className="community-unread" aria-hidden="true">{c.unread > 99 ? '99+' : c.unread}</span>}
      </span>
    </button>
  )
}

function ChannelChat({ channel, drafts, channels, onDiscuss, onBack, pinnedOpen = false }: {
  channel: Channel; drafts: Map<number, string>; channels: Channel[]; onDiscuss: (channelId: number) => void; onBack?: () => void
  /** Пришли за закреплённым («Помощь» → «Обучающие видео») — список названий раскрыт сразу */
  pinnedOpen?: boolean
}) {
  const fresh = useMessages(channel.id)
  const me = useCommunityMe().data
  const [older, setOlder] = useState<Message[]>([])
  const [noMore, setNoMore] = useState(false)
  const [reply, setReply] = useState<Message | null>(null)
  const [editing, setEditing] = useState<Message | null>(null)
  const feed = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const markRead = useMarkRead()
  const marked = useRef(0)
  const latest = fresh.data ?? []
  // Что уже закреплено — чтобы у сообщения было «Открепить», а не «Закрепить» (команде Tish)
  const pinnedIds = new Set((usePinned(channel.id).data ?? []).map((m) => m.id))
  // Старые страницы + свежие 50; одно и то же сообщение — один раз (свежие — главнее: там правки и удаления)
  const ids = new Set(latest.map((m) => m.id))
  const messages = [...older.filter((m) => !ids.has(m.id)), ...latest]
  const lastId = latest.at(-1)?.id ?? 0

  // Новое внизу видно, только если человек и так был внизу: читает старое — не дёргаем
  useLayoutEffect(() => {
    const el = feed.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [lastId, messages.length])

  useEffect(() => {
    if (lastId > marked.current) {
      marked.current = lastId
      markRead.mutate({ channelId: channel.id, lastId })
    }
    // markRead — новый объект каждый рендер; отмечаем по появлению новых сообщений
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastId, channel.id])

  // «Новости Tish»: пишет только команда — остальным ни поля, ни «Ответить»
  const readOnly = channel.teamOnly && !me?.moderator
  // Кнопки-подсказки пустого канала: текст в поле, n — пересоздать поле с новым текстом
  const [starter, setStarter] = useState({ text: '', n: 0 })

  const [earlier, setEarlier] = useState<'loading' | 'error' | null>(null)
  // Правка, удаление и реакция у загруженного по «Показать раньше»: сервер перечитывает только последние 50
  const changed = (m: Message) => setOlder((all) => all.map((x) => (x.id === m.id ? m : x)))

  const showEarlier = async () => {
    const first = messages[0]
    if (!first || earlier === 'loading') return
    setEarlier('loading')
    const el = feed.current
    const before = el ? el.scrollHeight - el.scrollTop : 0
    const page = await loadEarlier(channel.id, first.id).catch(() => null)
    setEarlier(page ? null : 'error')
    if (!page) return
    if (page.length < 50) setNoMore(true)
    stick.current = false
    setOlder((o) => [...page, ...o])
    requestAnimationFrame(() => {
      if (el) el.scrollTop = el.scrollHeight - before
    })
  }

  return (
    <section className="community-chat" aria-label={`Канал «${channel.title}»`}>
      <header className="community-chat-head">
        {onBack && <button type="button" className="mini-back" aria-label="Назад к каналам" onClick={onBack}>‹</button>}
        <span className={`community-emoji tone-${channel.slug}`} aria-hidden="true">{channel.emoji}</span>
        <span>
          <h2>{channel.title}</h2>
          <span className="hint">{channel.about}</span>
        </span>
      </header>
      <PinnedBar key={`${channel.id}-${pinnedOpen}`} channelId={channel.id} moderator={Boolean(me?.moderator)} startOpen={pinnedOpen} />
      {channel.slug === 'general' && <WeeklyPoll channels={channels} channelId={channel.id} moderator={Boolean(me?.moderator)} onDiscuss={onDiscuss} />}
      <div className="community-feed" ref={feed} role="log" aria-live="polite" aria-label="Сообщения"
        onScroll={(e) => {
          const el = e.currentTarget
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60
        }}>
        {!noMore && latest.length >= 50 && (
          <button type="button" className="btn btn-quiet community-earlier" disabled={earlier === 'loading'} onClick={() => { void showEarlier() }}>
            {earlier === 'loading' ? 'Загружаем…' : 'Показать раньше'}</button>
        )}
        {earlier === 'error' && <p className="error" role="alert">Не удалось загрузить. Проверьте интернет и нажмите ещё раз.</p>}
        {fresh.isLoading && <p className="hint">Загружаем…</p>}
        {fresh.isSuccess && messages.length === 0 && (
          <div className="community-empty">
            <span className="community-empty-emoji" aria-hidden="true">{channel.emoji}</span>
            <p><strong>Здесь пока тихо</strong></p>
            <p className="hint">Напишите первым — коллеги из других клиник увидят.</p>
            {!readOnly && !me?.banned && (
              <div className="community-starters" aria-label="Начать с">
                {(STARTERS[channel.slug] ?? STARTERS.general!).map((x) => (
                  <button key={x} type="button" className="community-starter" onClick={() => { drafts.set(channel.id, x); setStarter((st) => ({ text: x, n: st.n + 1 })) }}>{x}</button>
                ))}
              </div>
            )}
          </div>
        )}
        {messages.map((m, i) => {
          const prev = messages[i - 1]
          const day = dateOf(m.createdAt)
          const newDay = !prev || dateOf(prev.createdAt) !== day
          // Подряд от одного человека — фото и имя только у первого, как в WhatsApp
          const sameAuthor = !newDay && prev && !prev.deleted && prev.authorName === m.authorName && prev.authorClinic === m.authorClinic
            && prev.platform === m.platform && prev.mine === m.mine
          return (
            <div key={m.id}>
              {newDay && <p className="community-day"><span>{dayLabel(day)}</span></p>}
              <Bubble message={m} compact={Boolean(sameAuthor)} moderator={me?.moderator ?? false} announcements={channel.teamOnly}
                pinned={pinnedIds.has(m.id)} onChanged={changed}
                onReply={readOnly ? undefined : () => { setEditing(null); setReply(m) }} onEdit={() => { setReply(null); setEditing(m) }} />
            </div>
          )
        })}
      </div>
      {readOnly
        ? <p className="community-banned" role="status">Здесь пишет только команда Tish — новости и обновления программы.</p>
        : me?.banned
        ? <p className="community-banned" role="status">Команда Tish закрыла вам отправку сообщений. Читать каналы можно.</p>
        : <Composer key={editing ? `edit-${editing.id}` : `new-${starter.n}`} channel={channel} reply={reply} editing={editing} draft={starter.text} drafts={drafts}
            onSent={(m) => { changed(m); stick.current = true; setReply(null); setEditing(null) }}
            onCancel={() => { setReply(null); setEditing(null) }} />}
    </section>
  )
}

function Bubble({ message: m, compact, moderator, announcements, pinned, onReply, onEdit, onChanged }: {
  message: Message; compact: boolean; moderator: boolean; onReply?: () => void; onEdit: () => void
  /** Сообщение поменялось (реакция, удаление) — лента старых страниц подставит его */
  onChanged: (m: Message) => void
  /** Закреплено сверху канала — в меню команды Tish «Открепить» вместо «Закрепить», у времени значок 📌 */
  pinned: boolean
  /** Канал-объявления («Новости Tish»): все посты слева с фото и именем — и у автора, он видит их как клиники */
  announcements: boolean
}) {
  const remove = useDelete()
  const report = useReport()
  const react = useReact(m.channelId)
  const [picking, setPicking] = useState(false)
  const ban = useBan()
  const pin = usePin()
  // Своё в обычном канале — справа, без фото и имени (как в WhatsApp). Сообщение команды Tish — всегда слева, с логотипом:
  // правила канала от владельца платформы выглядят так же, как в «Новостях Tish»
  const right = m.mine && !announcements && !m.platform
  if (m.deleted) {
    return <p className={right ? 'community-msg mine deleted' : 'community-msg deleted'}>Сообщение удалено</p>
  }
  const items: ActionItem[] = [
    ...(onReply ? [{ label: 'Ответить', icon: 'send' as const, onSelect: onReply }] : []),
    ...(m.mine ? [{ label: 'Изменить', icon: 'edit' as const, onSelect: onEdit }] : []),
    { label: 'Скопировать текст', icon: 'copy', onSelect: () => { void navigator.clipboard?.writeText(m.text ?? '') } },
    ...(!m.mine ? [{
      label: 'Пожаловаться', hint: 'увидит команда Tish', icon: 'bell' as const,
      onSelect: () => {
        void ask('Пожаловаться на сообщение? Команда Tish посмотрит и при необходимости удалит его.', { ok: 'Пожаловаться' })
          .then(async (ok) => {
            if (ok) {
              await report.mutateAsync(m.id)
              await notify('Спасибо, команда Tish посмотрит.')
            }
          })
      },
    }] : []),
    ...(moderator ? [{
      label: pinned ? 'Открепить' : 'Закрепить', hint: pinned ? undefined : 'сверху канала, видят все', icon: '📌',
      onSelect: () => pin.mutate({ id: m.id, on: !pinned }),
    }] : []),
    ...(m.mine || moderator ? [{
      label: 'Удалить', icon: 'trash' as const, danger: true,
      onSelect: () => {
        void ask(m.mine ? 'Удалить сообщение? Его не увидит никто.' : `Удалить сообщение ${m.authorName}?`, { ok: 'Удалить', danger: true })
          .then((ok) => ok && remove.mutate(m.id, { onSuccess: () => onChanged({ ...m, deleted: true }) }))
      },
    }] : []),
    ...(moderator && !m.mine ? [{
      label: 'Запретить писать', hint: 'читать сможет', icon: 'cancel' as const, danger: true,
      onSelect: () => {
        void ask(`Запретить ${m.authorName} писать в сообществе?`, { ok: 'Запретить', danger: true }).then((ok) => ok && ban.mutate(m.id))
      },
    }] : []),
  ]
  return (
    <article className={['community-msg', right && 'mine', compact && 'compact', m.platform && 'team'].filter(Boolean).join(' ')}
      aria-label={`${m.authorName}, ${timeOf(m.createdAt)}`} style={whoStyle(m.authorName)}>
      {!compact && !right && <Avatar message={m} />}
      <div className="community-bubble">
        {/* Как в WhatsApp: имя цветом автора, рядом мелко роль · клиника. Сообщение команды — «Канат · 📣 Команда Tish»;
            старые сообщения (до 2026-12-17) сохранены с именем «Команда Tish» — у них только значок */}
        {!compact && (!right || m.platform) && (
          <p className="community-author">
            {!right && !oldTeam(m) && <strong className="community-name">{m.authorName}</strong>}
            {m.platform ? <span className="community-team">📣 Команда Tish</span> : <span className="hint">{[m.authorRole, m.authorClinic].filter(Boolean).join(' · ')}</span>}
          </p>
        )}
        {m.replyTo && (
          <p className="community-quote"><strong>{m.replyTo.authorName}</strong> {m.replyTo.deleted ? 'сообщение удалено' : m.replyTo.text}</p>
        )}
        <MessageBody text={m.text ?? ''} />
        <div className="community-reactions">
          {m.reactions.map((r) => (
            <button key={r.emoji} type="button" className={r.mine ? 'chip on' : 'chip'} aria-pressed={r.mine}
              aria-label={`Реакция ${r.emoji}: ${r.count}`} onClick={() => react.mutate({ id: m.id, emoji: r.emoji }, { onSuccess: onChanged })}>
              {r.emoji} {r.count}
            </button>
          ))}
          {picking
            ? REACTIONS.map((emoji) => (
              <button key={emoji} type="button" className="chip pick" aria-label={`Поставить ${emoji}`}
                onClick={() => { setPicking(false); react.mutate({ id: m.id, emoji }, { onSuccess: onChanged }) }}>{emoji}</button>
            ))
            : <button type="button" className="chip add" aria-label="Добавить реакцию" onClick={() => setPicking(true)}>☺＋</button>}
        </div>
        <p className="community-meta">
          {moderator && m.reports > 0 && <span className="community-reports">жалоб: {m.reports}</span>}
          {pinned && <span title="Закреплено сверху канала">📌 закреплено</span>}
          {m.editedAt && <span>изменено</span>}
          <time dateTime={m.createdAt}>{timeOf(m.createdAt)}</time>
        </p>
      </div>
      <ActionMenu label="Действия с сообщением" buttonLabel="Действия с сообщением" items={items} className="community-more" content="⋯" caret={false} align={right ? 'right' : 'left'} />
    </article>
  )
}

/** Старое сообщение команды — подписано не человеком, а «Команда Tish»: аватар — логотип, имени нет. */
function oldTeam(m: Message): boolean {
  return m.platform && m.authorName === 'Команда Tish'
}

/** Круглое фото автора; нет фото (или не загрузилось) — цветной кружок с инициалами; старое сообщение команды — логотип Tish. */
function Avatar({ message: m }: { message: Message }) {
  const [broken, setBroken] = useState(false)
  if (oldTeam(m)) {
    return <img className="community-avatar logo" src={LOGO} alt="" width={32} height={32} />
  }
  if (m.authorPhotoUrl && !broken) {
    return <img className="community-avatar photo" src={m.authorPhotoUrl} alt="" width={32} height={32} loading="lazy" decoding="async"
      onError={() => setBroken(true)} />
  }
  return <span className="community-avatar" aria-hidden="true">{initials(m.authorName)}</span>
}

function Composer({ channel, drafts, reply, editing, draft, onSent, onCancel }: {
  channel: Channel; drafts: Map<number, string>; reply: Message | null; editing: Message | null; onSent: (sent: Message) => void; onCancel: () => void
  /** Начало сообщения с кнопки пустого канала — дописать и отправить */
  draft?: string
}) {
  const post = usePost(channel.id)
  const edit = useEdit()
  const [text, setTextNow] = useState(editing?.text ?? drafts.get(channel.id) ?? '')
  const setText = (t: string) => {
    setTextNow(t)
    if (!editing) drafts.set(channel.id, t)
  }
  const [error, setError] = useState<string | null>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  const desktop = useMedia('(min-width: 761px)')
  useEffect(() => {
    if (editing || reply || draft) area.current?.focus()
  }, [editing, reply, draft])
  const busy = post.isPending || edit.isPending
  const submit = async (e?: FormEvent) => {
    e?.preventDefault()
    const body = text.trim()
    if (!body || busy) return
    if (looksLikePhone(body) && !(await ask('В сообщении есть номер телефона. Это не номер пациента? Сообщество видят все клиники Tish.',
      { ok: 'Да, отправить', cancel: 'Исправить' }))) return
    setError(null)
    try {
      const sent = editing ? await edit.mutateAsync({ id: editing.id, text: body })
        : await post.mutateAsync({ text: body, ...(reply ? { replyTo: reply.id } : {}) })
      setText('')
      onSent(sent)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Не удалось отправить. Проверьте интернет.')
    }
  }
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Компьютер: Enter — отправить, Shift+Enter — новая строка; телефон — Enter переносит строку, отправка кнопкой
    if (e.key === 'Enter' && !e.shiftKey && desktop) {
      e.preventDefault()
      void submit()
    }
    if (e.key === 'Escape' && (reply || editing)) onCancel()
  }
  const target = editing ?? reply
  return (
    <form className="community-compose" onSubmit={(e) => { void submit(e) }}>
      {target && (
        <p className="community-replying">
          <span>{editing ? 'Изменить сообщение' : <>Ответ <strong>{reply!.authorName}</strong>: {short(reply!.text ?? '')}</>}</span>
          <button type="button" className="btn btn-quiet" aria-label={editing ? 'Не менять' : 'Не отвечать'}
            onClick={onCancel}>✕</button>
        </p>
      )}
      <div className="community-compose-row">
        <textarea ref={area} aria-label="Сообщение" placeholder={channel.teamOnly ? 'Новость для всех клиник…' : 'Сообщение коллегам…'} rows={1} maxLength={MAX} value={text}
          onChange={(e) => setText(e.target.value)} onKeyDown={onKey} />
        {/* Круглая кнопка со стрелкой, как в мессенджерах: без подписи (подпись — для скринридера) */}
        <button type="submit" className="community-send" disabled={busy || !text.trim()} aria-label={editing ? 'Сохранить' : 'Отправить'}>
          {editing
            ? <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
            : <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 19V5M5.5 11.5L12 5l6.5 6.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>}
        </button>
      </div>
      {error ? <p className="error" role="alert">{error}</p>
        : <p className="hint community-rules">{channel.teamOnly
          ? 'Пишет только команда Tish — увидят все клиники, ответить здесь они не могут.'
          // Одна тема на двоих с лабораториями: пишущий должен знать, что читают не только клиники
          : `Видят все клиники${channel.slug === 'lab-doctors' ? ' и лаборатории' : ''} Tish. Без имён, телефонов и снимков пациентов.`}</p>}
    </form>
  )
}

/** Чем начать разговор в пустом канале — кнопка подставляет начало, человек дописывает сам */
const STARTERS: Record<string, string[]> = {
  general: ['👋 Всем привет! Я ', 'Коллеги, кто из какого города?', 'Как у вас перед праздниками?'],
  cases: ['Интересный случай (обезличенно): ', 'Коллеги, нужен совет: '],
  tish: ['Как в Tish сделать ', 'Предложение для Tish: '],
  jobs: ['Ищем в клинику: ', 'Ищу работу: '],
}

function short(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > 60 ? `${line.slice(0, 59)}…` : line
}

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('')
}

/**
 * Свой цвет человека — оттенок по имени (один и тот же человек всегда одного цвета, как в WhatsApp): кружок и имя.
 * Насыщенность и яркость — в community.css, отдельно для светлой и тёмной темы.
 */
function whoStyle(name: string): CSSProperties {
  let h = 0
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360
  return { '--who': h } as CSSProperties
}

function dayLabel(day: string, today = todayIn()): string {
  if (day === today) return 'Сегодня'
  if (day === addDays(today, -1)) return 'Вчера'
  return dayTitle(day)
}

/** Время в списке каналов: сегодня — часы, раньше — дата. */
function whenShort(at: string, today = todayIn()): string {
  const day = dateOf(at)
  if (day === today) return timeOf(at)
  if (day === addDays(today, -1)) return 'вчера'
  return `${Number(day.slice(8))}.${day.slice(5, 7)}`
}
