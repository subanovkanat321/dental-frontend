import { useEffect, useRef, useState, type MouseEvent } from 'react'

import { useBack, whenHistorySettled } from '../../lib/back'
import { useDialog } from '../../lib/useDialog'
import { listen, type Listening } from '../../voice/listener'
import { canSpeakHere, DEVICE_RATE, russianVoice, voicePitch } from '../../voice/speaker'
import { TalkIcon } from '../../voice/TalkIcon'
import { speechRecognition } from '../../lib/speech'
import { stageName } from './labAppTexts'
import { answer, type AskAnswer } from './labAsk'
import { aboutMe, answerTech } from './labAskTech'
import { askText } from './labAskTexts'
import { useLab } from './labContext'
import { LabIcon } from './LabIcon'
import { LabDebtors } from './LabDebtors'
import { TaskRow } from './LabTasks'
import { WorkRow } from './LabWorks'
import type { Stock } from './labStockTexts'
import { getJson } from '../web'

const SHOWN = 6

/** Ответ вслух голосом устройства; кыргызского голоса на телефонах нет — там ответ только текстом. */
function speak(text: string) {
  if (!canSpeakHere()) return
  const voice = russianVoice(window.speechSynthesis.getVoices())
  if (voice === null) return
  const said = new SpeechSynthesisUtterance(text.replaceAll('№', 'номер'))
  Object.assign(said, { lang: 'ru-RU', rate: DEVICE_RATE, pitch: voicePitch(voice), ...(voice ? { voice } : {}) })
  window.speechSynthesis.cancel()
  window.speechSynthesis.speak(said)
}
const hush = () => { if (canSpeakHere()) window.speechSynthesis.cancel() }

/** «Альтрон» лаборатории: спросили словами или голосом — ответ и сами заказы под ним. Отвечает по данным кабинета (labAsk). */
export function LabAsk({ first, onClose }: { /** С этим вопросом и открыли */ first?: string; onClose: () => void }) {
  const { lang, data, works, today, can, go, lab, move, busy } = useLab()
  const t = askText(lang)
  const root = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const ear = useRef<Listening | null>(null)
  const [stock, setStock] = useState<Stock['items']>([])
  const [text, setText] = useState('')
  // Храним вопрос, а не ответ: отметили заказ готовым или пришёл склад — ответ пересчитается сам
  const [asked, setAsked] = useState<{ q: string; prev?: AskAnswer } | null>(first ? { q: first } : null)
  const [moving, setMoving] = useState(false)
  const [hearing, setHearing] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  useDialog(onClose, root, field)
  useBack(onClose)
  // Склад кабинет заранее не грузит: берём, когда открыли вопросы; не пришёл — ответим только числом позиций
  useEffect(() => { void getJson<Stock>('/web/l/stock').then((r) => { if (r.data) setStock(r.data.items) }) }, [])
  useEffect(() => () => {
    ear.current?.cancel()
    hush()
  }, [])

  const leave = (href: string) => {
    onClose()
    whenHistorySettled(() => go(href))
  }
  const reply = (q: string, prev?: AskAnswer): AskAnswer => data.mine && (!lab || aboutMe(q)) ? answerTech(q, { lang, mine: data.mine, today })
    : answer(q, { lang, works, own: data.own, techs: data.techs, stock, today, money: can.money, stage: (w) => stageName(lang, w.stage) }, prev)
  const said = asked && reply(asked.q, asked.prev)
  const tell = (q: string, aloud = false) => {
    if (!q.trim()) return
    const prev = said ?? undefined
    const a = reply(q, prev)
    setNote(null)
    if (a.go) return leave(a.go)
    setText('')
    setAsked({ q, prev })
    if (aloud && lang === 'ru') speak(a.say)
  }
  const step = async ({ work, to }: NonNullable<AskAnswer['step']>) => {
    setMoving(true)
    await move(work, to)
    setMoving(false)
  }
  const talk = async () => {
    if (hearing) return ear.current?.stop()
    hush()
    setNote(null)
    setHearing(true)
    ear.current = listen({ server: false, onInterim: setText })
    const heard = await ear.current.result
    ear.current = null
    setHearing(false)
    if ('text' in heard) return tell(heard.text, true)
    setNote(t(heard.error === 'denied' ? 'denied' : 'silent'))
  }
  const examples = !lab ? [t('askMyToday'), t('askLate'), t('askMyMoney'), t('askMyFree')] : [t('askAll'), t('askToday'), t('askLate'), ...(can.money ? [t('askOwe'), ...(data.own.prices.length ? [t('askPrice')] : [])] : []), ...(data.techs.length ? [t('askFree')] : []), ...(stock.length ? [t('askStock')] : []), t('askOrder')]
  const list = said?.works ?? []
  const tasks = said?.tasks ?? []
  /** Нажали строку — открывается она сама, окно больше не нужно. */
  const follow = (e: MouseEvent) => {
    const href = (e.target as HTMLElement).closest('a')?.getAttribute('href')
    if (!href?.startsWith('#/')) return
    e.preventDefault()
    leave(href)
  }
  return (
    <div className="lab-ask-back" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={root} className="lab-ask" role="dialog" aria-modal="true" aria-label={t('title')}>
        <header><h2>{t('title')}</h2><button type="button" className="lab-ask-close" aria-label={t('close')} onClick={onClose}><LabIcon name="close" size={22} /></button></header>
        <div className="lab-ask-body">
          {asked && <p className="lab-ask-q">{asked.q}</p>}
          <p className="lab-ask-a" role="status">{note ?? said?.say ?? t(lab ? 'intro' : 'introTech')}</p>
          {(!said || said.unknown) && <div className="lab-ask-tips">{examples.map((x) => <button key={x} type="button" className="btn" onClick={() => tell(x)}>{x}</button>)}</div>}
          {said?.step && <button type="button" className="btn primary lab-ask-more" disabled={moving || busy} onClick={() => void step(said.step!)}><LabIcon name="check" size={18} />{t('mark', { status: stageName(lang, said.step.to) })}</button>}
          <div className="lab-ask-found" onClickCapture={follow}>
            {list.length > 0 && <ul className="lab-ask-list">{list.slice(0, SHOWN).map((w) => <WorkRow key={w.key} work={w} />)}</ul>}
            {tasks.length > 0 && <ul className="lab-board">{tasks.slice(0, SHOWN).map((x) => <TaskRow key={x.id} task={x} today={today} />)}</ul>}
            {said?.debtors && said.debtors.length > 0 && <LabDebtors clients={said.debtors} />}
          </div>
          {(said?.link || said?.go) && <button type="button" className="btn lab-ask-more" onClick={() => leave(said.link?.href ?? said.go!)}>{said.link?.label ?? t('toForm2')}{Math.max(list.length, tasks.length) > SHOWN && ` · ${t('more', { n: Math.max(list.length, tasks.length) - SHOWN })}`}</button>}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); tell(text) }}>
          <input ref={field} value={text} maxLength={200} aria-label={t('field')} placeholder={hearing ? t('listening') : t('field')} onChange={(e) => setText(e.target.value)} enterKeyHint="send" />
          {speechRecognition() && <button type="button" className={hearing ? 'lab-ask-mic is-on' : 'lab-ask-mic'} aria-pressed={hearing} aria-label={hearing ? t('listening') : t('talk')} onClick={() => void talk()}><TalkIcon /></button>}
          <button type="submit" className="btn primary" disabled={!text.trim() || hearing}>{t('send')}</button>
        </form>
      </div>
    </div>
  )
}
