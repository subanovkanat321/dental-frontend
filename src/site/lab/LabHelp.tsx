import { useCallback, useEffect, useRef, useState } from 'react'

import { dateOf, timeOf, todayIn } from '../../lib/time'
import { linkDayText } from '../linkPage'
import { PhotoLightbox } from '../PhotoLightbox'
import { getJson, sendSite } from '../web'
import { useLab } from './labContext'
import { HELP_API, helpHref, helpText, type HelpQuestion, type HelpTalk } from './labHelpTexts'
import { LabIcon } from './LabIcon'
import { moreText } from './labMoreTexts'
import { labTips, tipOfDay } from './labTips'
import { LabCard, LabEmpty, LabPage } from './LabUi'
import { useClosed } from './useClosed'
import '../../labtalk/labTalk.css'

/** Открытая переписка обновляется сама: ответ команды появится без перезагрузки. */
const EVERY = 20_000
const MAX = 2000

/**
 * «Помощь» (владелец, 2026-12-31: «зачем в WhatsApp писать? есть же куда писать»): вопрос команде Tish — прямо здесь, его видно
 * в «Платформе» и в боте, ответ приходит сюда и в бот. Нужно сразу — Альтрон. Больше на странице ничего нет: в клинике не больше.
 */
export function LabHelp({ id }: { id?: number }) {
  return id == null ? <Desk /> : <Question id={id} />
}

/** Отправить текст: свежая переписка или почему не вышло. */
function useSend(path: string) {
  const { lang } = useLab()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const send = async (text: string): Promise<HelpTalk | null> => {
    if (busy || !text.trim()) return null
    setBusy(true)
    const { status, data, problem } = await sendSite<HelpTalk>('POST', path, { text: text.trim() })
    setBusy(false)
    setError(data ? null : problem?.errors?.[0]?.message ?? problem?.detail ?? helpText(lang)(status === 0 ? 'offline' : 'failed'))
    return data
  }
  return { busy, error, setError, send }
}

const useWhen = () => {
  const { lang } = useLab()
  return (at: string) => dateOf(at) === todayIn() ? timeOf(at) : `${linkDayText(lang, dateOf(at))}, ${timeOf(at)}`
}

const TONE = { OPEN: 'is-IN_WORK', ANSWERED: 'is-DONE', CLOSED: 'is-SHIPPED' } as const
type Status = keyof typeof TONE

function Desk() {
  const { lang, data, ask, go } = useLab()
  const t = helpText(lang)
  const when = useWhen()
  const foreign = data.cabinet.support
  const [list, setList] = useState<HelpQuestion[]>([])
  const [text, setText] = useState('')
  const { busy, error, setError, send } = useSend(`${HELP_API}/questions`)
  useEffect(() => { void getJson<HelpQuestion[]>(`${HELP_API}/questions`).then((r) => { if (r.data) setList(r.data) }) }, [])
  const altron = <button type="button" className="btn" onClick={() => ask()}><LabIcon name="sparkles" size={18} />{t('altron')}</button>
  return (
    <LabPage title={t('title')}>
      {foreign ? (
        <section className="lab-card lab-duebar" aria-label={t('write')}>
          <div className="lab-duebar-row"><p>{t('foreign')}</p><div className="lab-duebar-btns"><a className="btn" href="/#/platform/tickets">{t('toPlatform')}</a>{altron}</div></div>
        </section>
      ) : (
        <LabCard title={t('write')} hint={t('writeHint')}>
          <form className="lab-task-form" onSubmit={(e) => { e.preventDefault(); void send(text).then((talk) => { if (talk) go(helpHref(talk.question.id)) }) }}>
            <label className="field"><span className="sr-only">{t('text')}</span>
              <textarea rows={4} maxLength={MAX} aria-label={t('text')} placeholder={t('ph')} value={text} onChange={(e) => { setText(e.target.value); setError(null) }} />
              <span className="hint small">{t('rule')}</span>
            </label>
            {error && <p className="error" role="alert">{error}</p>}
            <div className="lab-task-actions">
              <button type="submit" className="btn primary" disabled={busy || !text.trim()}><LabIcon name="send" size={18} />{t(busy ? 'sending' : 'send')}</button>
              {altron}
            </div>
            <p className="hint small">{t('altronHint')}</p>
          </form>
        </LabCard>
      )}
      {list.length > 0 && (
        <LabCard title={t('mine')} count={list.length}>
          <ul className="lab-lines">
            {list.map((q) => (
              <li key={q.id}><a href={helpHref(q.id)}><span className="lab-ask-text">{q.preview}<small className="hint">{when(q.updatedAt)}</small></span>
                <span className={`lab-stage ${TONE[q.status as Status]}`}>{t(q.status as Status)}</span><LabIcon name="next" size={18} /></a></li>
            ))}
          </ul>
        </LabCard>
      )}
    </LabPage>
  )
}

/** Одно обращение — перепиской, как в заказе: свои сообщения справа, команда Tish слева. */
function Question({ id }: { id: number }) {
  const { lang, tr } = useLab()
  const t = helpText(lang)
  const when = useWhen()
  const [talk, setTalk] = useState<HelpTalk | null>(null)
  const [state, setState] = useState<'loading' | 'ok' | 'gone' | 'offline'>('loading')
  const [text, setText] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const { busy, error, setError, send } = useSend(`${HELP_API}/questions/${id}/messages`)
  const feed = useRef<HTMLUListElement>(null)
  const load = useCallback(() => getJson<HelpTalk>(`${HELP_API}/questions/${id}`).then(({ status, data }) => {
    if (data) setTalk(data)
    setState((was) => data ? 'ok' : was === 'ok' ? 'ok' : status === 0 ? 'offline' : 'gone')
  }), [id])
  useEffect(() => {
    const fresh = () => { if (document.visibilityState === 'visible') void load() }
    fresh()
    const timer = window.setInterval(fresh, EVERY)
    document.addEventListener('visibilitychange', fresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', fresh)
    }
  }, [load])
  const count = talk?.lines.length ?? 0
  useEffect(() => { if (feed.current) feed.current.scrollTop = feed.current.scrollHeight }, [count])
  const back = { href: helpHref(), label: t('all') }
  if (!talk) {
    return (
      <LabPage title={t('title')} back={back}>
        {state === 'loading' ? <p className="hint">{tr('loading')}</p> : state === 'gone' ? <LabEmpty icon="chat" title={t('gone')} />
          : <LabEmpty icon="refresh" title={t('offline')}><button type="button" className="btn" onClick={() => void load()}>{tr('retry')}</button></LabEmpty>}
      </LabPage>
    )
  }
  const status = talk.question.status as Status
  const say = () => void send(text).then((next) => {
    if (!next) return
    setTalk(next)
    setText('')
  })
  return (
    <LabPage title={t('title')} back={back} actions={<span className={`lab-stage ${TONE[status]}`}>{t(status)}</span>}>
      <LabCard title={t('messages')} className="is-talk">
        <div className="lab-talk">
          <ul ref={feed} className="lab-talk-feed" aria-label={t('messages')} tabIndex={0}>
            {talk.lines.map((m) => (
              <li key={m.id} className={m.team ? undefined : 'is-mine'}>
                {m.team && <b>{t('team')}</b>}
                {m.hasImage && <button type="button" className="lab-talk-photo" aria-label={t('shot')} onClick={() => setOpen(`${HELP_API}/images/${m.id}`)}><img src={`${HELP_API}/images/${m.id}`} alt="" loading="lazy" /></button>}
                {m.text && <p>{m.text}</p>}
                <small>{when(m.at)}</small>
              </li>
            ))}
          </ul>
          {status === 'CLOSED' ? <p className="lab-talk-hint">{t('closed')} <a className="lab-textlink" href={helpHref()}>{t('write')}</a></p> : (
            <div className="lab-talk-write">
              <div className="lab-talk-row is-text">
                <textarea rows={1} maxLength={MAX} aria-label={t('text')} placeholder={t('more')} value={text} onChange={(e) => { setText(e.target.value); setError(null) }}
                  onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) say() }} />
                <button type="button" className="lab-talk-btn is-send" onClick={say} aria-label={t('send')} disabled={busy || !text.trim()}><LabIcon name="up" size={22} /></button>
              </div>
              {error && <p className="error" role="alert">{error}</p>}
              <p className="lab-talk-hint">{t('rule')}</p>
            </div>
          )}
        </div>
      </LabCard>
      {open && <PhotoLightbox photos={[{ id: 1, url: open }]} index={0} onIndex={() => {}} onClose={() => setOpen(null)} lang={lang} />}
    </LabPage>
  )
}

/** «Совет дня» на «Сегодня»: закрыли — именно этот совет больше не покажем, завтра будет другой. */
export function LabTipCard() {
  const { lang, tr, can, lab, today, ask } = useLab()
  const t = moreText(lang)
  const tip = tipOfDay(labTips(lang, can, lab), today)
  const [closed, close] = useClosed(`tish.lab.tip.${tip.id}`)
  if (closed) return null
  return (
    <LabCard title={t('tip')} className="lab-tip">
      <p><span className="lab-note-ico"><LabIcon name={tip.icon} size={22} /></span><span><strong>{tip.title}</strong><small>{tip.text}</small></span></p>
      <div className="lab-tip-acts">{tip.href ? <a className="btn small" href={tip.href}>{t('tipGo')}</a> : <button type="button" className="btn small" onClick={() => ask()}>{t('tipGo')}</button>}<button type="button" className="btn small" onClick={close}>{tr('close')}</button></div>
    </LabCard>
  )
}
