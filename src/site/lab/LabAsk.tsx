import { useEffect, useRef, useState } from 'react'

import { useBack, whenHistorySettled } from '../../lib/back'
import { useDialog } from '../../lib/useDialog'
import { listen, type Listening } from '../../voice/listener'
import { canSpeakHere, DEVICE_RATE, russianVoice, voicePitch } from '../../voice/speaker'
import { TalkIcon } from '../../voice/TalkIcon'
import { speechRecognition } from '../../lib/speech'
import { stageName } from './labAppTexts'
import { answer, type AskAnswer } from './labAsk'
import { askText } from './labAskTexts'
import { useLab } from './labContext'
import { LabIcon } from './LabIcon'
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
  const { lang, data, works, today, can, go } = useLab()
  const t = askText(lang)
  const root = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const ear = useRef<Listening | null>(null)
  const [stock, setStock] = useState<Stock['items']>([])
  const [text, setText] = useState('')
  const [asked, setAsked] = useState<{ q: string; a: AskAnswer } | null>(null)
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
  const tell = (q: string, aloud = false) => {
    if (!q.trim()) return
    const a = answer(q, { lang, works, own: data.own, techs: data.techs, stock, today, money: can.money, stage: (w) => stageName(lang, w.stage) }, asked?.a)
    setNote(null)
    if (a.go) return leave(a.go)
    setText('')
    setAsked({ q, a })
    if (aloud && lang === 'ru') speak(a.say)
  }
  useEffect(() => { if (first) tell(first) }, [first]) // eslint-disable-line react-hooks/exhaustive-deps -- один раз, при открытии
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
  const examples = [t('askAll'), t('askToday'), t('askLate'), ...(can.money ? [t('askOwe'), ...(data.own.prices.length ? [t('askPrice')] : [])] : []), ...(data.techs.length ? [t('askFree')] : []), ...(stock.length ? [t('askStock')] : []), t('askOrder')]
  const list = asked?.a.works ?? []
  return (
    <div className="lab-ask-back" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={root} className="lab-ask" role="dialog" aria-modal="true" aria-label={t('title')}>
        <header><h2>{t('title')}</h2><button type="button" className="lab-ask-close" aria-label={t('close')} onClick={onClose}><LabIcon name="close" size={22} /></button></header>
        <div className="lab-ask-body">
          {asked && <p className="lab-ask-q">{asked.q}</p>}
          <p className="lab-ask-a" role="status">{note ?? asked?.a.say ?? t('intro')}</p>
          {(!asked || asked.a.unknown) && <div className="lab-ask-tips">{examples.map((x) => <button key={x} type="button" className="btn" onClick={() => tell(x)}>{x}</button>)}</div>}
          {/* Нажали строку заказа — открывается он, окно больше не нужно */}
          {list.length > 0 && <ul className="lab-ask-list" onClickCapture={(e) => {
            const href = (e.target as HTMLElement).closest('a')?.getAttribute('href')
            if (!href?.startsWith('#/')) return
            e.preventDefault()
            leave(href)
          }}>{list.slice(0, SHOWN).map((w) => <WorkRow key={w.key} work={w} />)}</ul>}
          {asked?.a.link && <button type="button" className="btn lab-ask-more" onClick={() => leave(asked.a.link!.href)}>{asked.a.link.label}{list.length > SHOWN && ` · ${t('more', { n: list.length - SHOWN })}`}</button>}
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
