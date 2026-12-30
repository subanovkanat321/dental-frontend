import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

import type { Schemas } from '../../api/client'
import { MessageBody } from '../../community/RichText'
import { ask } from '../../lib/confirm'
import { dateOf, timeOf, todayIn } from '../../lib/time'
import { useMedia } from '../../lib/useMedia'
import { linkDayText } from '../linkPage'
import { getJson, sendSite } from '../web'
import { channelText, communityText } from './labCommunityTexts'
import { useLab } from './labContext'
import { LabIcon } from './LabIcon'
import { communityHref } from './labRoute'
import { LabCard, LabPage } from './LabUi'
import type { LabChannel } from './useLabChannels'

type Message = Schemas['CommunityServiceMessageView']

const API = '/web/l/community'
/** Открытая тема обновляется сама: новые сообщения, правки и удаления последних. */
const EVERY = 10_000
/** Столько сообщений сервер отдаёт за раз: пришло меньше — раньше ничего нет. */
const PAGE = 50
const MAX = 2000
const REACTIONS = ['👍', '❤️', '🙏', '🔥', '😊']

function useWhen() {
  const { lang } = useLab()
  return (at: string) => dateOf(at) === todayIn() ? timeOf(at) : `${linkDayText(lang, dateOf(at))}, ${timeOf(at)}`
}

/** «Сообщество»: слева темы, справа разговор; на телефоне — сначала темы, потом разговор на весь экран. */
export function LabCommunity({ id }: { id?: number }) {
  const { lang, channels } = useLab()
  const t = communityText(lang)
  // Компьютер: список и разговор рядом — пустую половину не показываем, открываем тему с новым, а нет — разговор техников
  const wide = useMedia('(min-width: 1000px)')
  const start = channels.find((c) => c.unread > 0 && !c.teamOnly) ?? channels.find((c) => !c.teamOnly)
  // Запоминаем выбор: тему прочитали — она не перескакивает на следующую
  const [first, setFirst] = useState(start?.id)
  if (first == null && start) setFirst(start.id)
  const picked = channels.find((c) => c.id === id)
  const open = picked ?? (wide ? channels.find((c) => c.id === first) : undefined)
  const name = picked && channelText(lang, picked)
  return (
    <LabPage title={name ? name.title : t('title')} sub={name ? name.about : t('sub')} back={picked ? { href: communityHref(), label: t('all') } : undefined}>
      <div className={open ? 'lab-com is-open' : 'lab-com'}>
        <nav className="lab-com-list" aria-label={t('all')}>{channels.map((c) => <ChannelRow key={c.id} channel={c} on={c.id === open?.id} />)}</nav>
        {open ? <Feed key={open.id} channel={open} /> : <p className="lab-card lab-com-pick hint">{t('pick')}</p>}
      </div>
    </LabPage>
  )
}

function ChannelRow({ channel: c, on = false }: { channel: LabChannel; on?: boolean }) {
  const { lang } = useLab()
  const t = communityText(lang)
  const when = useWhen()
  const { title, about } = channelText(lang, c)
  return (
    <a className="lab-com-row" href={communityHref(c.id)} aria-current={on ? 'page' : undefined}>
      <span className="lab-com-emoji" aria-hidden="true">{c.emoji}</span>
      <span className="lab-com-text"><strong>{title}</strong><small>{c.last ? `${c.last.authorName}: ${c.last.text}` : about}</small></span>
      <span className="lab-com-side">{c.last && <small>{when(c.last.at)}</small>}{c.unread > 0 && <span className="lab-badge" aria-label={t('unread', { n: c.unread })}>{c.unread > 99 ? '99+' : c.unread}</span>}</span>
    </a>
  )
}

/** Карточка на «Сегодня»: о чём говорят прямо сейчас. */
export function LabCommunityCard() {
  const { lang, channels } = useLab()
  const t = communityText(lang)
  if (channels.length === 0) return null
  const fresh = [...channels].filter((c) => c.last).sort((a, b) => b.unread - a.unread || Date.parse(b.last!.at) - Date.parse(a.last!.at)).slice(0, 2)
  return (
    <LabCard title={t('title')} more={{ href: communityHref(), label: t('cardMore') }} hint={t('cardEmpty')}>
      <div className="lab-com-list">{(fresh.length > 0 ? fresh : channels.slice(0, 2)).map((c) => <ChannelRow key={c.id} channel={c} />)}</div>
    </LabCard>
  )
}

/** Разговор в теме: ответить, поставить реакцию, поправить и удалить своё, пожаловаться на чужое. */
function Feed({ channel }: { channel: LabChannel }) {
  const { lang, toast, reloadChannels, data } = useLab()
  const t = communityText(lang)
  const [list, setList] = useState<Message[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [more, setMore] = useState(false)
  const [reply, setReply] = useState<Message | null>(null)
  const [editing, setEditing] = useState<Message | null>(null)
  const [menu, setMenu] = useState<number | null>(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const feed = useRef<HTMLUListElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const read = useRef(0)
  const base = `${API}/channels/${channel.id}`

  const load = useCallback(async () => {
    const r = await getJson<Message[]>(`${base}/messages`)
    if (!r.data) return setFailed(true)
    const page = r.data
    setFailed(false)
    // Подгруженные раньше сообщения остаются, последние — свежие: в них могли поправить или удалить
    setList((was) => [...(was ?? []).filter((m) => page[0] && m.id < page[0].id), ...page])
    setMore((was) => was || page.length === PAGE)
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
  useLayoutEffect(() => { if (feed.current) feed.current.scrollTop = feed.current.scrollHeight }, [last])

  const older = async () => {
    const r = await getJson<Message[]>(`${base}/messages?before=${list![0]!.id}`)
    if (!r.data) return toast({ bad: true, text: t('failed') })
    const page = r.data
    setList((was) => [...page, ...(was ?? [])])
    setMore(page.length === PAGE)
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
  const clear = () => {
    setText('')
    setReply(null)
    setEditing(null)
  }
  const send = async () => {
    const body = text.trim()
    if (!body || busy) return
    const ok = editing ? await run('PUT', `/messages/${editing.id}`, { text: body }) : await run('POST', `/channels/${channel.id}/messages`, { text: body, replyTo: reply?.id })
    if (ok) {
      clear()
      reloadChannels()
    }
  }
  const start = (next: () => void) => {
    setMenu(null)
    next()
    field.current?.focus()
  }
  const remove = async (m: Message) => {
    setMenu(null)
    if (await ask(t('removeAsk'), { ok: t('remove'), cancel: t('cancel'), danger: true }) && await run('DELETE', `/messages/${m.id}`)) put({ ...m, deleted: true, text: '' })
  }
  if (!list) return <div className="lab-card lab-com-pick">{failed ? <p role="alert">{t('noLoad')} <button type="button" className="btn small" onClick={() => void load()}>{t('retry')}</button></p> : <p className="hint">{t('loading')}</p>}</div>
  return (
    <section className="lab-card lab-com-feed" aria-label={channelText(lang, channel).title}>
      {list.length === 0 && <p className="hint">{t('empty')}</p>}
      <ul ref={feed} tabIndex={0}>
        {more && <li className="lab-com-older"><button type="button" className="btn small" onClick={() => void older()}>{t('older')}</button></li>}
        {list.map((m) => <Bubble key={m.id} m={m} busy={busy} menu={menu === m.id} onMenu={() => setMenu(menu === m.id ? null : m.id)} readOnly={data.cabinet.support}
          onReact={(emoji) => { setMenu(null); void run('PUT', `/messages/${m.id}/reaction`, { emoji }) }}
          onReply={channel.teamOnly ? undefined : () => start(() => { setEditing(null); setReply(m) })}
          onEdit={() => start(() => { setReply(null); setEditing(m); setText(m.text ?? '') })} onRemove={() => void remove(m)}
          onReport={() => { setMenu(null); void run('POST', `/messages/${m.id}/report`).then((ok) => { if (ok) toast({ text: t('reported') }) }) }} />)}
      </ul>
      {channel.teamOnly || data.cabinet.support ? <p className="hint small">{t('readOnly')}</p> : (
        <form onSubmit={(e) => { e.preventDefault(); void send() }}>
          {(reply || editing) && (
            <p className="lab-com-to"><span>{editing ? t('edit') : t('to', { who: reply!.authorName })}</span>
              <button type="button" className="lab-note-close" aria-label={t('cancel')} onClick={clear}><LabIcon name="close" size={18} /></button></p>
          )}
          <div className="lab-com-write">
            <textarea ref={field} rows={1} value={text} maxLength={MAX} aria-label={t('field')} placeholder={t('field')} onChange={(e) => setText(e.target.value)} />
            <button type="submit" className="btn primary" disabled={busy || !text.trim()} aria-label={t(editing ? 'save' : 'send')}><LabIcon name={editing ? 'check' : 'send'} size={20} /></button>
          </div>
          <p className="hint small">{t('rules')}</p>
        </form>
      )}
    </section>
  )
}

function Bubble({ m, busy, menu, readOnly, onMenu, onReact, onReply, onEdit, onRemove, onReport }: {
  m: Message; busy: boolean; menu: boolean; readOnly: boolean; onMenu: () => void; onReact: (emoji: string) => void; onReply?: () => void; onEdit: () => void; onRemove: () => void; onReport: () => void
}) {
  const { lang } = useLab()
  const t = communityText(lang)
  const when = useWhen()
  if (m.deleted) return <li className="lab-com-gone hint small">{t('gone')}</li>
  const about = m.platform ? '' : [m.authorRole, m.authorClinic].filter(Boolean).join(' · ')
  return (
    <li className={m.mine ? 'lab-com-msg is-mine' : m.platform ? 'lab-com-msg is-team' : 'lab-com-msg'}>
      {!m.mine && <p className="lab-com-who"><b>{m.platform ? t('team') : m.authorName}</b>{about && <span> · {about}</span>}</p>}
      {m.replyTo && <blockquote><b>{m.replyTo.authorName}</b> {m.replyTo.deleted ? t('gone') : m.replyTo.text}</blockquote>}
      <MessageBody text={m.text ?? ''} className="lab-com-body" />
      <p className="lab-com-foot">
        {m.reactions.map((r) => <button key={r.emoji} type="button" className="lab-com-react" aria-pressed={r.mine} aria-label={t('react', { e: r.emoji })} disabled={busy || readOnly} onClick={() => onReact(r.emoji)}>{r.emoji} {r.count}</button>)}
        <small>{when(m.createdAt)}{m.editedAt && ` · ${t('edited')}`}</small>
        {!readOnly && <button type="button" className="lab-com-dots" aria-label={t('actions')} aria-expanded={menu} onClick={onMenu}><LabIcon name="more" size={18} /></button>}
      </p>
      {menu && (
        <div className="lab-com-menu">
          <span>{REACTIONS.map((e) => <button key={e} type="button" aria-label={t('react', { e })} disabled={busy} onClick={() => onReact(e)}>{e}</button>)}</span>
          {onReply && <button type="button" className="btn small" onClick={onReply}>{t('reply')}</button>}
          {m.mine ? <><button type="button" className="btn small" onClick={onEdit}>{t('edit')}</button><button type="button" className="btn small" onClick={onRemove}>{t('remove')}</button></>
            : !m.platform && <button type="button" className="btn small" onClick={onReport}>{t('report')}</button>}
        </div>
      )}
    </li>
  )
}
