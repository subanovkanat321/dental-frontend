import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'

import { LineIcon } from '../layout/LineIcon'
import { useBack } from '../lib/back'
import { ask } from '../lib/confirm'
import { dateOf, timeOf, todayIn } from '../lib/time'
import { resizePhoto } from '../medical/thumb'
import { fileText, MAX_BYTES, sizeText, suits } from '../site/lab/labFileTexts'
import { linkDayText, type LinkLang } from '../site/linkPage'
import { PhotoLightbox } from '../site/PhotoLightbox'
import type { Said, Talk, TalkFile, TalkIo } from './labTalkIo'
import { talkText } from './labTalkTexts'
import './labTalk.css'

/** Пока заказ открыт, ответ другой стороны появляется сам. */
const EVERY = 30_000

type Picked = { body: Blob; name: string; url: string | null }

/**
 * Переписка внутри заказа (V581 бэкенда): лаборатория и клиника пишут друг другу там же, где сама работа. Одна лента и в кабинете
 * лаборатории, и на странице по ссылке, и в CRM клиники; откуда данные — решает io. side — кто смотрит. Пациента здесь нет.
 * Не <form>: в CRM лента стоит внутри формы заказа.
 */
export function LabTalk({ io, lang, side, tell, draft, onRead }: {
  io: TalkIo
  lang: LinkLang
  side: 'lab' | 'clinic'
  /** Бот другой стороне не напишет — ссылка WhatsApp с готовым текстом */
  tell?: string
  /** Готовый текст в поле: новый объект — вписать заново. Отправит сам человек */
  draft?: { text: string }
  /** Непрочитанное показали — счётчики в списках пора обновить */
  onRead?: () => void
}) {
  const t = talkText(lang)
  const [talk, setTalk] = useState<Talk | null>(null)
  const [state, setState] = useState<'loading' | 'ok' | 'failed'>('loading')
  const [text, setText] = useState('')
  const [taken, setTaken] = useState(draft)
  if (draft !== taken) {
    setTaken(draft)
    if (draft) setText(draft.text)
  }
  const box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { if (taken) box.current?.focus() }, [taken])
  const [file, setFile] = useState<Picked | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<{ url: string } | null>(null)
  const feed = useRef<HTMLUListElement>(null)
  // io собирают на каждой отрисовке — лента перезагружается только по таймеру и при возвращении на вкладку
  const latest = useRef({ io, onRead })
  useEffect(() => { latest.current = { io, onRead } })
  useBack(open ? () => setOpen(null) : null)

  const load = useCallback(() => latest.current.io.load().then((data) => {
    if (data) {
      setTalk(data)
      if (data.messages.some((m) => !m.mine && !m.read)) latest.current.onRead?.()
    }
    setState((was) => data ? 'ok' : was === 'ok' ? 'ok' : 'failed')
  }), [])
  useEffect(() => {
    const fresh = () => { if (document.visibilityState === 'visible') void load() }
    void load()
    const timer = window.setInterval(fresh, EVERY)
    document.addEventListener('visibilitychange', fresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', fresh)
    }
  }, [load])
  const count = talk?.messages.length ?? 0
  // Последнее слово видно сразу: длинную ленту держим у нижнего края
  useEffect(() => { if (feed.current) feed.current.scrollTop = feed.current.scrollHeight }, [count])
  const preview = file?.url
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  const took = ({ talk: next, error: why, offline }: Said) => {
    if (next) setTalk(next)
    else setError(why ?? t(offline ? 'offline' : 'failed'))
    return next != null
  }
  const send = async () => {
    if (busy || !text.trim() && !file) return
    setBusy(true)
    setError(null)
    if (took(await io.say(text.trim(), file && { body: file.body, name: file.name }))) {
      setText('')
      setFile(null)
    }
    setBusy(false)
  }
  const pick = async (e: ChangeEvent<HTMLInputElement>) => {
    const chosen = e.target.files?.[0]
    e.target.value = ''
    if (!chosen) return
    setError(null)
    const ft = fileText(lang)
    const photo = chosen.type.startsWith('image/')
    // Фото с телефона ужимаем, файл уходит как есть
    const body = photo ? await resizePhoto(chosen, 1600, 0.82).catch(() => null) : chosen
    if (!body) return setError(ft('badPhoto'))
    if (!photo && !suits(chosen)) return setError(ft('badKind', { name: chosen.name }))
    if (body.size > MAX_BYTES) return setError(ft('tooBig', { name: chosen.name }))
    setFile({ body, name: photo ? `${chosen.name.replace(/\.[^.]*$/, '') || 'photo'}.jpg` : chosen.name, url: photo ? URL.createObjectURL(body) : null })
  }
  const remove = async (id: number) => {
    if (!await ask(t('removeAsk'), { ok: t('remove'), cancel: t('cancel'), danger: true })) return
    setError(null)
    took(await io.remove(id))
  }
  const when = (at: string) => dateOf(at) === todayIn() ? timeOf(at) : `${linkDayText(lang, dateOf(at))}, ${timeOf(at)}`
  const other = t(side === 'lab' ? 'clinic' : 'lab')
  const messages = talk?.messages ?? []
  const last = messages.filter((m) => m.id != null).at(-1)
  // Наше последнее слово ещё не прочитали, а бот о нём не скажет
  const silent = talk != null && !talk.told && last != null && last.mine && !last.read
  return (
    <div className="lab-talk">
      {state === 'failed' && <p className="lab-talk-empty" role="alert">{t('noTalk')} <button type="button" className="btn small" onClick={() => void load()}>{t('retry')}</button></p>}
      {state === 'ok' && messages.length === 0 && <p className="lab-talk-empty">{t(side === 'lab' ? 'emptyLab' : 'emptyClinic')}</p>}
      {messages.length > 0 && (
        <ul ref={feed} className="lab-talk-feed" aria-label={t('messages')} tabIndex={0}>
          {messages.map((m) => (
            <li key={m.id ?? `f${m.file?.id}`} className={m.mine ? 'is-mine' : undefined}>
              {!m.mine && <b>{m.author ?? other}</b>}
              {m.file && <Attachment file={m.file} io={io} lang={lang} onOpen={(url) => setOpen({ url })} />}
              {m.text && <p>{m.text}</p>}
              <small>{m.id == null && `${t(m.file?.photo ? 'shown' : 'shownFile')} · `}{when(m.at)}{m.mine && m.id != null && ` · ${t(m.read ? 'read' : 'sent')}`}
                {m.mine && m.id != null && <button type="button" aria-label={t('removeN', { at: when(m.at) })} onClick={() => void remove(m.id!)}>{t('remove')}</button>}</small>
            </li>
          ))}
        </ul>
      )}
      {silent && tell && <p className="lab-talk-tell">{t('quiet')} <a className="btn small" href={tell} target="_blank" rel="noopener noreferrer"><LineIcon name="whatsapp" size={18} />{t('whatsapp')}</a></p>}
      {state === 'ok' && (
        <div className="lab-talk-write">
          {file && (
            <p className="lab-talk-file">{file.url ? <img src={file.url} alt="" /> : <LineIcon name="doc" size={20} />}<span>{file.url ? t('photo') : file.name}</span>
              <button type="button" aria-label={t('drop', { name: file.url ? t('photo') : file.name })} onClick={() => setFile(null)}><LineIcon name="close" size={18} /></button></p>
          )}
          <div className="lab-talk-row">
            <label className="lab-talk-btn" title={t('attach')}><LineIcon name="image" size={22} /><input type="file" className="sr-only" aria-label={t('attach')} disabled={busy} onChange={(e) => void pick(e)} /></label>
            <textarea ref={box} rows={taken && text === taken.text ? 3 : 1} maxLength={1000} aria-label={t('text')} placeholder={t('placeholder')} value={text} onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void send() }} />
            <button type="button" className="lab-talk-btn is-send" onClick={() => void send()} aria-label={t('send')} disabled={busy || !text.trim() && !file}><LineIcon name="up" size={22} /></button>
          </div>
          {busy && <p className="lab-talk-hint" role="status">{t('sending')}</p>}
          {error && <p className="error" role="alert">{error}</p>}
          <p className="lab-talk-hint">{t('rule')}</p>
        </div>
      )}
      {open && <PhotoLightbox photos={[{ id: 1, url: open.url }]} index={0} onIndex={() => {}} onClose={() => setOpen(null)} lang={lang} />}
    </div>
  )
}

/** Фото — картинкой, остальное — строкой «скачать». В CRM файл грузится с заголовком входа, на сайте — по адресу. */
function Attachment({ file, io, lang, onOpen }: { file: TalkFile; io: TalkIo; lang: LinkLang; onOpen: (url: string) => void }) {
  const t = talkText(lang)
  const { blob } = io
  const [made, setMade] = useState<string | null>(null)
  const load = useRef(blob)
  const viaBlob = blob != null
  useEffect(() => {
    if (!load.current || !file.photo) return
    let here = true
    let url: string | null = null
    load.current(file.url).then((data) => {
      if (!here) return
      url = URL.createObjectURL(data)
      setMade(url)
    }, () => {})
    return () => {
      here = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [file.photo, file.url])
  const src = viaBlob ? made : file.url
  if (file.photo) return <button type="button" className="lab-talk-photo" aria-label={t('photo')} disabled={!src} onClick={() => { if (src) onOpen(src) }}>{src && <img src={src} alt="" loading="lazy" />}</button>
  const label = <><LineIcon name="doc" size={22} /><span><strong>{file.name}</strong><small>{sizeText(lang, file.bytes)}</small></span></>
  const save = async () => {
    const url = URL.createObjectURL(await blob!(file.url))
    const a = document.createElement('a')
    a.href = url
    a.download = file.name
    a.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }
  return viaBlob ? <button type="button" className="lab-talk-doc" onClick={() => void save().catch(() => {})}>{label}</button> : <a className="lab-talk-doc" href={file.url} download={file.name}>{label}</a>
}

/** «💬 2 новых» в строке списка: другая сторона написала, а мы ещё не открывали. */
export function TalkBadge({ n, lang }: { n: number; lang: LinkLang }) {
  return n > 0 ? <em className="lab-unread" aria-label={talkText(lang)('newN', { n })}><LineIcon name="chat" size={14} />{n}</em> : null
}
