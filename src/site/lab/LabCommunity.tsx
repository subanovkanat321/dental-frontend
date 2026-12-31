import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'

import type { Schemas } from '../../api/client'
import { Avatar } from '../../community/Avatar'
import { oldTeam, sameAuthor, short, whenShort, whoStyle } from '../../community/look'
import { MessageBody } from '../../community/RichText'
import { looksLikePhone, REACTIONS } from '../../community/text'
import { ask } from '../../lib/confirm'
import { addDays, dateOf, timeOf, todayIn } from '../../lib/time'
import { useMedia } from '../../lib/useMedia'
import { linkDayText } from '../linkPage'
import { getJson, sendSite } from '../web'
import { channelText, communityText, starters } from './labCommunityTexts'
import { useLab } from './labContext'
import { LabIcon } from './LabIcon'
import { communityHref } from './labRoute'
import { LabFold, LabPage } from './LabUi'
import type { LabChannel } from './useLabChannels'
import '../../community/community.css'

type Message = Schemas['CommunityServiceMessageView']

const API = '/web/l/community'
/** Открытая тема обновляется сама: новые сообщения, правки и удаления последних. */
const EVERY = 10_000
/** Столько сообщений сервер отдаёт за раз: пришло меньше — раньше ничего нет. */
const PAGE = 50
const MAX = 2000

/**
 * «Сообщество» — тем же видом, что в клинике (community.css; владелец, 2026-12-31: «не на полную страницу, не видно, кто написал,
 * нет реакций»): слева темы, справа разговор во всю высоту; на телефоне — список, потом разговор на весь экран со своим «назад».
 */
export function LabCommunity({ id }: { id?: number }) {
  const { lang, channels } = useLab()
  const t = communityText(lang)
  const wide = useMedia('(min-width: 761px)')
  // Компьютер: список и разговор рядом — пустую половину не показываем, открываем тему с новым, а нет — разговор техников
  const start = channels.find((c) => c.unread > 0 && !c.teamOnly) ?? channels.find((c) => !c.teamOnly)
  // Запоминаем выбор: тему прочитали — она не перескакивает на следующую
  const [first, setFirst] = useState(start?.id)
  if (first == null && start) setFirst(start.id)
  const open = channels.find((c) => c.id === id) ?? (wide ? channels.find((c) => c.id === first) : undefined)
  // Недописанное — по темам: сменили тему — черновик ждёт
  const [drafts] = useState(() => new Map<number, string>())
  return (
    <LabPage title={t('title')} tab={`${open && !wide ? channelText(lang, open).title : t('title')} — Tish`} sub={t('sub')} fill>
      <div className={open ? 'community open' : 'community'}>
        {(wide || !open) && (
          <div className="community-side"><nav className="community-channels" aria-label={t('all')}>{channels.map((c) => <ChannelRow key={c.id} channel={c} on={c.id === open?.id} />)}</nav></div>
        )}
        {open && <Chat key={open.id} channel={open} drafts={drafts} back={!wide} />}
      </div>
    </LabPage>
  )
}

function ChannelRow({ channel: c, on = false }: { channel: LabChannel; on?: boolean }) {
  const { lang } = useLab()
  const t = communityText(lang)
  const { title, about } = channelText(lang, c)
  return (
    <a className={['community-channel', on && 'active', c.unread > 0 && 'has-unread'].filter(Boolean).join(' ')} href={communityHref(c.id)} aria-current={on ? 'page' : undefined}>
      <span className={`community-emoji tone-${c.slug}`} aria-hidden="true">{c.emoji}</span>
      <span className="community-channel-text">
        <span className="community-channel-title">{title}</span>
        {/* В новостях пишет только команда — её имя перед текстом лишнее */}
        <span className="community-channel-last">{c.last ? (c.teamOnly ? c.last.text : `${c.last.authorName}: ${c.last.text}`) : about}</span>
      </span>
      <span className="community-channel-side">
        {c.last && <span className="community-time">{whenShort(c.last.at, t('yesterday').toLowerCase())}</span>}
        {c.unread > 0 && <span className="community-unread" aria-label={t('unread', { n: c.unread })}>{c.unread > 99 ? '99+' : c.unread}</span>}
      </span>
    </a>
  )
}

/** Карточка на «Сегодня»: о чём говорят прямо сейчас. */
export function LabCommunityCard({ open }: { open: boolean }) {
  const { lang, channels } = useLab()
  const t = communityText(lang)
  if (channels.length === 0) return null
  const fresh = [...channels].filter((c) => c.last).sort((a, b) => b.unread - a.unread || Date.parse(b.last!.at) - Date.parse(a.last!.at)).slice(0, 2)
  const unread = channels.reduce((n, c) => n + c.unread, 0)
  return (
    <LabFold id="home-community" title={t('title')} count={unread || undefined} brief={fresh[0] ? channelText(lang, fresh[0]).title : undefined} open={open}>
      <p className="hint small">{t('cardEmpty')}</p>
      <div className="lab-com-list">{(fresh.length > 0 ? fresh : channels.slice(0, 2)).map((c) => <ChannelRow key={c.id} channel={c} />)}</div>
      <a className="lab-more" href={communityHref()}>{t('cardMore')}<LabIcon name="next" size={16} /></a>
    </LabFold>
  )
}

/** Разговор в теме: ответить, поставить реакцию, поправить и удалить своё, пожаловаться на чужое. */
function Chat({ channel, drafts, back }: { channel: LabChannel; drafts: Map<number, string>; back: boolean }) {
  const { lang, toast, reloadChannels, data } = useLab()
  const t = communityText(lang)
  // Команда Tish, зашедшая в кабинет, пишет от своего имени — и в новости тоже
  const team = data.cabinet.support
  const readOnly = channel.teamOnly && !team
  const [list, setList] = useState<Message[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [noMore, setNoMore] = useState(false)
  const [reply, setReply] = useState<Message | null>(null)
  const [editing, setEditing] = useState<Message | null>(null)
  const [text, setText] = useState(() => drafts.get(channel.id) ?? '')
  const [busy, setBusy] = useState(false)
  const desktop = useMedia('(min-width: 761px)')
  const feed = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  /** Новое внизу подтягивает ленту, только если человек и так был внизу: читает старое — не дёргаем. */
  const stick = useRef(true)
  const read = useRef(0)
  const base = `${API}/channels/${channel.id}`
  const name = channelText(lang, channel)

  const load = useCallback(async () => {
    const r = await getJson<Message[]>(`${base}/messages`)
    if (!r.data) return setFailed(true)
    const page = r.data
    setFailed(false)
    // Подгруженные раньше сообщения остаются, последние — свежие: в них могли поправить или удалить
    setList((was) => [...(was ?? []).filter((m) => page[0] && m.id < page[0].id), ...page])
    const last = page.at(-1)?.id ?? 0
    if (last > read.current) {
      read.current = last
      await sendSite('POST', `${base}/read`, { lastId: last })
      reloadChannels()
    }
  }, [base, reloadChannels])
  useEffect(() => {
    const fresh = () => { if (document.visibilityState === 'visible') void load() }
    fresh()
    const timer = window.setInterval(fresh, EVERY)
    return () => window.clearInterval(timer)
  }, [load])
  const last = list?.at(-1)?.id
  // Появилась строка ответа над полем — лента стала ниже: последнее сообщение не прячем
  useLayoutEffect(() => { if (feed.current && stick.current) feed.current.scrollTop = feed.current.scrollHeight }, [last, reply, editing])

  const older = async () => {
    const el = feed.current
    const below = el ? el.scrollHeight - el.scrollTop : 0
    const r = await getJson<Message[]>(`${base}/messages?before=${list![0]!.id}`)
    if (!r.data) return toast({ bad: true, text: t('failed') })
    const page = r.data
    stick.current = false
    setList((was) => [...page, ...(was ?? [])])
    setNoMore(page.length < PAGE)
    // Остаёмся на том же сообщении: раньше — выше него
    requestAnimationFrame(() => { if (el) el.scrollTop = el.scrollHeight - below })
  }
  const put = (m: Message) => setList((was) => was!.some((x) => x.id === m.id) ? was!.map((x) => x.id === m.id ? m : x) : [...was!, m])
  /** Одно действие с сервером; не вышло — причина его словами. */
  const run = async (method: 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<boolean> => {
    setBusy(true)
    const r = await sendSite<Message>(method, API + path, body)
    setBusy(false)
    const ok = r.status >= 200 && r.status < 300
    if (!ok) toast({ bad: true, text: r.problem?.errors?.[0]?.message ?? r.problem?.detail ?? t('failed') })
    else if (r.data) put(r.data)
    return ok
  }
  const write = (value: string) => {
    setText(value)
    if (!editing) drafts.set(channel.id, value)
  }
  /** Ответ или правка закончены (или передумали): в поле — то, что не дописали до правки. */
  const stop = () => {
    if (editing) setText(drafts.get(channel.id) ?? '')
    setReply(null)
    setEditing(null)
  }
  const send = async () => {
    const body = text.trim()
    if (!body || busy) return
    if (looksLikePhone(body) && !(await ask(t('phoneAsk'), { ok: t('phoneOk'), cancel: t('phoneFix') }))) return
    stick.current = true
    const ok = editing ? await run('PUT', `/messages/${editing.id}`, { text: body }) : await run('POST', `/channels/${channel.id}/messages`, { text: body, replyTo: reply?.id })
    if (!ok) return
    if (!editing) write('')
    stop()
    reloadChannels()
  }
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Компьютер: Enter — отправить, Shift+Enter — новая строка; телефон — Enter переносит строку, отправка кнопкой
    if (e.key === 'Enter' && !e.shiftKey && desktop) {
      e.preventDefault()
      void send()
    }
    if (e.key === 'Escape' && (reply || editing)) stop()
  }
  const begin = (next: () => void) => {
    next()
    field.current?.focus()
  }
  const remove = async (m: Message) => {
    if (await ask(t('removeAsk'), { ok: t('remove'), cancel: t('cancel'), danger: true }) && await run('DELETE', `/messages/${m.id}`)) put({ ...m, deleted: true, text: '' })
  }
  const dayName = (day: string) => day === todayIn() ? t('today') : day === addDays(todayIn(), -1) ? t('yesterday') : linkDayText(lang, day)
  const target = editing ?? reply
  return (
    <section className="community-chat" aria-label={name.title}>
      <header className="community-chat-head">
        {back && <a className="mini-back" href={communityHref()} aria-label={t('all')}>‹</a>}
        <span className={`community-emoji tone-${channel.slug}`} aria-hidden="true">{channel.emoji}</span>
        <span><h2>{name.title}</h2><span className="hint">{name.about}</span></span>
      </header>
      <div className="community-feed" ref={feed} role="log" aria-live="polite" aria-label={t('messages')} tabIndex={0}
        onScroll={(e) => {
          const el = e.currentTarget
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60
        }}>
        {!list && (failed ? <p role="alert">{t('noLoad')} <button type="button" className="btn small" onClick={() => void load()}>{t('retry')}</button></p> : <p className="hint">{t('loading')}</p>)}
        {!noMore && (list?.length ?? 0) >= PAGE && <button type="button" className="btn small community-earlier" onClick={() => void older()}>{t('older')}</button>}
        {list?.length === 0 && (
          <div className="community-empty">
            <span className="community-empty-emoji" aria-hidden="true">{channel.emoji}</span>
            <p><strong>{t('quiet')}</strong></p>
            {!readOnly && <p className="hint">{t('quietHint')}</p>}
            {!readOnly && starters(lang, channel.slug).length > 0 && (
              <div className="community-starters" aria-label={t('startWith')}>
                {starters(lang, channel.slug).map((x) => <button key={x} type="button" className="community-starter" onClick={() => begin(() => write(x))}>{x}</button>)}
              </div>
            )}
          </div>
        )}
        {list?.map((m, i) => {
          const prev = list[i - 1]
          const day = dateOf(m.createdAt)
          const newDay = !prev || dateOf(prev.createdAt) !== day
          return (
            <div key={m.id}>
              {newDay && <p className="community-day"><span>{dayName(day)}</span></p>}
              <Bubble m={m} compact={!newDay && sameAuthor(prev, m)} announcements={channel.teamOnly} busy={busy}
                onReact={(emoji) => void run('PUT', `/messages/${m.id}/reaction`, { emoji })}
                onCopy={() => { void navigator.clipboard?.writeText(m.text ?? '').then(() => toast({ text: t('copied') })) }}
                onReply={readOnly ? undefined : () => begin(() => { setEditing(null); setReply(m) })}
                onEdit={m.mine ? () => begin(() => { setReply(null); setEditing(m); setText(m.text ?? '') }) : undefined}
                onRemove={m.mine || team ? () => void remove(m) : undefined}
                onReport={m.mine || m.platform || team ? undefined : () => void run('POST', `/messages/${m.id}/report`).then((ok) => { if (ok) toast({ text: t('reported') }) })} />
            </div>
          )
        })}
      </div>
      {readOnly ? <p className="community-banned" role="status">{t('readOnly')}</p> : (
        <form className="community-compose" onSubmit={(e) => { e.preventDefault(); void send() }}>
          {target && (
            <p className="community-replying">
              <span>{editing ? t('editing') : <><strong>{target.authorName}</strong> {short(target.text ?? '')}</>}</span>
              <button type="button" className="lab-note-close" aria-label={t(editing ? 'keep' : 'drop')} onClick={stop}><LabIcon name="close" size={18} /></button>
            </p>
          )}
          <div className="community-compose-row">
            <textarea ref={field} rows={1} value={text} maxLength={MAX} aria-label={t('field')} placeholder={t(channel.teamOnly ? 'phTeam' : 'ph')} onChange={(e) => write(e.target.value)} onKeyDown={onKey} />
            <button type="submit" className="community-send" disabled={busy || !text.trim()} aria-label={t(editing ? 'save' : 'send')}><LabIcon name={editing ? 'check' : 'up'} size={22} /></button>
          </div>
          <p className="hint community-rules">{team && `${t('rulesTeam')} `}{t(channel.slug === 'lab-doctors' ? 'rulesAll' : 'rules')}</p>
        </form>
      )}
    </section>
  )
}

/** Меню у последнего сообщения открылось под полем — подвинуть ленту, чтобы кнопки были видны. */
const inView = (el: HTMLElement | null) => el?.scrollIntoView?.({ block: 'nearest' })

function Bubble({ m, compact, announcements, busy, onReact, onCopy, onReply, onEdit, onRemove, onReport }: {
  m: Message; compact: boolean; announcements: boolean; busy: boolean; onReact: (emoji: string) => void; onCopy: () => void; onReply?: () => void; onEdit?: () => void; onRemove?: () => void; onReport?: () => void
}) {
  const { lang } = useLab()
  const t = communityText(lang)
  const [picking, setPicking] = useState(false)
  const [menu, setMenu] = useState(false)
  // Своё — справа, без фото и имени (как в WhatsApp). Сообщение команды Tish — всегда слева, с именем: его так видят и остальные
  const right = m.mine && !announcements && !m.platform
  if (m.deleted) return <p className={right ? 'community-msg mine deleted' : 'community-msg deleted'}>{t('gone')}</p>
  // Уже поставленные — в строке: нажать их можно там же, второй раз не показываем
  const free = REACTIONS.filter((e) => !m.reactions.some((r) => r.emoji === e))
  const about = [m.authorRole, m.authorClinic].filter(Boolean).join(' · ')
  const actions: [label: string, run: (() => void) | undefined][] = [[t('reply'), onReply], [t('edit'), onEdit], [t('copy'), onCopy], [t('report'), onReport], [t('remove'), onRemove]]
  return (
    <article className={['community-msg', right && 'mine', compact && 'compact', m.platform && 'team'].filter(Boolean).join(' ')} aria-label={`${m.authorName}, ${timeOf(m.createdAt)}`} style={whoStyle(m.authorName)}>
      {!compact && !right && <Avatar message={m} />}
      <div className="community-bubble">
        {!compact && !right && (
          <p className="community-author">
            {!oldTeam(m) && <strong className="community-name">{m.authorName}</strong>}
            {m.platform ? <span className="community-team">📣 {t('team')}</span> : about && <span className="hint">{about}</span>}
          </p>
        )}
        {m.replyTo && <p className="community-quote"><strong>{m.replyTo.authorName}</strong> {m.replyTo.deleted ? t('gone') : m.replyTo.text}</p>}
        <MessageBody text={m.text ?? ''} />
        <div className="community-foot">
          <div className="community-reactions">
            {m.reactions.map((r) => <button key={r.emoji} type="button" className={r.mine ? 'chip on' : 'chip'} aria-pressed={r.mine} aria-label={t('reacted', { e: r.emoji, n: r.count })} disabled={busy} onClick={() => onReact(r.emoji)}>{r.emoji} {r.count}</button>)}
            {picking ? free.map((e) => <button key={e} type="button" className="chip pick" aria-label={t('react', { e })} disabled={busy} onClick={() => { setPicking(false); onReact(e) }}>{e}</button>)
              : free.length > 0 && <button type="button" className="chip add" aria-label={t('addReact')} onClick={() => setPicking(true)}>☺＋</button>}
          </div>
          <p className="community-meta">{m.editedAt && <span>{t('edited')}</span>}<time dateTime={m.createdAt}>{timeOf(m.createdAt)}</time></p>
        </div>
        {menu && <div ref={inView} className="lab-com-menu">{actions.map(([label, act]) => act && <button key={label} type="button" className="btn small" onClick={() => { setMenu(false); act() }}>{label}</button>)}</div>}
      </div>
      <button type="button" className="community-more" aria-label={t('actions')} aria-expanded={menu} onClick={() => setMenu(!menu)}>⋯</button>
    </article>
  )
}
