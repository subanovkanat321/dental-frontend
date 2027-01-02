import { useEffect, useEffectEvent, useRef, useState, type MouseEvent } from 'react'
import { useSwipeDown } from '../../layout/useSwipeDown'
import { useBack, whenHistorySettled } from '../../lib/back'
import { speechRecognition } from '../../lib/speech'
import { useDialog } from '../../lib/useDialog'
import { matches } from '../../lib/useMedia'
import { listen, type Listening } from '../../voice/listener'
import { canSpeakHere, DEVICE_RATE, russianVoice, voicePitch } from '../../voice/speaker'
import { StopIcon } from '../../voice/StopIcon'
import { TalkIcon } from '../../voice/TalkIcon'
import { stageName } from './labAppTexts'
import { answer, type AskAnswer, type AskWorld } from './labAsk'
import type { Deal } from './labAskDeal'
import { doText } from './labAskDoTexts'
import { showTech } from './labAskMine'
import { headOf } from './labAskOrders'
import { runDeal } from './labAskRun'
import { show } from './labAskTalk'
import { aboutMe, answerTech } from './labAskTech'
import { askText } from './labAskTexts'
import { tips } from './labAskTips'
import { SHOWN } from './labAskWords'
import { useLab } from './labContext'
import { LabIcon } from './LabIcon'
import { LabDebtors } from './LabDebtors'
import { TaskRow } from './LabTasks'
import { WorkRow } from './LabWorks'
import type { Stock } from './labStockTexts'
import { getJson } from '../web'

/**
 * Ответ вслух голосом устройства; кыргызского голоса на телефонах нет — там ответ только текстом.
 *
 * @param on start — зазвучал; end — замолчал: true — договорил сам, false — оборвали
 */
function speak(text: string, on: { start: () => void; end: (finished: boolean) => void }) {
  if (!canSpeakHere()) return
  const voice = russianVoice(window.speechSynthesis.getVoices())
  if (voice === null) return
  const said = new SpeechSynthesisUtterance(text.replaceAll('№', 'номер'))
  Object.assign(said, { lang: 'ru-RU', rate: DEVICE_RATE, pitch: voicePitch(voice), ...(voice ? { voice } : {}) })
  said.onstart = on.start
  said.onend = () => on.end(true)
  said.onerror = () => on.end(false)
  window.speechSynthesis.cancel()
  window.speechSynthesis.speak(said)
}
const hush = () => { if (canSpeakHere()) window.speechSynthesis.cancel() }

/** Реплика: что сказали и на что это ответ; deal — нажали вариант кнопкой; done — уже сделано, пересчитывать нечего. */
type Turn = { q: string; prev?: AskAnswer; deal?: Deal; done?: AskAnswer }
const mineDeal = (d?: Deal) => d?.kind === 'mine' || d?.kind === 'shift'

/**
 * «Альтрон» лаборатории: спросили — ответил и показал сами заказы; попросили сделать — спросил недостающее по одному и после «да»
 * сделал. Думает по данным кабинета (labAsk), делает теми же запросами, что и кнопки (labAskRun).
 */
export function LabAsk({ first, onClose }: { /** С этим вопросом и открыли */ first?: string; onClose: () => void }) {
  const { lang, data, works, today, can, go, lab, act, move, busy } = useLab()
  const t = askText(lang)
  const d = doText(lang)
  const root = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const ear = useRef<Listening | null>(null)
  /** Говорят голосом — и отвечаем голосом, и сами слушаем ответ на свой вопрос */
  const voiced = useRef(false)
  const [stock, setStock] = useState<Stock['items']>([])
  /** Что догрузили по просьбе ответа (AskAnswer.need); null — не загрузилось */
  const [extra, setExtra] = useState<Record<string, unknown>>({})
  const [text, setText] = useState('')
  // Храним вопрос, а не ответ: отметили заказ готовым или пришёл склад — ответ пересчитается сам
  const [turn, setTurn] = useState<Turn | null>(first ? { q: first } : null)
  /** Сказанное раньше в этом же деле */
  const [past, setPast] = useState<{ q: string; say: string }[]>([])
  const [running, setRunning] = useState(false)
  const [hearing, setHearing] = useState(false)
  /** Ответ сейчас звучит — на месте микрофона кнопка «остановить» (владелец, 2027-01-02: «чтобы он дальше не читал») */
  const [speaking, setSpeaking] = useState(false)
  // Номер реплики, которая звучит: оборвали или начали новую — её «договорил» уже не в счёт
  const speech = useRef(0)
  const [note, setNote] = useState<string | null>(null)
  useDialog(onClose, root, field)
  useBack(onClose)
  // Телефон: окно — лист снизу, потянуть вниз — закрыть
  useSwipeDown(root, matches('(max-width: 699px)') ? onClose : null)
  // Склад кабинет заранее не грузит: берём, когда открыли вопросы; не пришёл — ответим только числом позиций
  const loadStock = () => { void getJson<Stock>('/web/l/stock').then((r) => { if (r.data) setStock(r.data.items) }) }
  useEffect(loadStock, [])
  useEffect(() => () => {
    ear.current?.cancel()
    hush()
  }, [])
  /** Замолчать: договаривать и слушать ответ на свой вопрос уже не нужно. */
  const quiet = () => {
    speech.current++
    setSpeaking(false)
    hush()
  }
  const aloud = (text: string, then?: () => void) => {
    const id = ++speech.current
    speak(text, {
      start: () => { if (speech.current === id) setSpeaking(true) },
      end: (finished) => {
        if (speech.current !== id) return
        setSpeaking(false)
        if (finished) then?.()
      },
    })
  }
  // Не каждый браузер сообщает, что голос замолчал: кнопка «остановить» не должна остаться навсегда
  useEffect(() => {
    if (!speaking) return
    const timer = window.setInterval(() => { if (!window.speechSynthesis.speaking) setSpeaking(false) }, 700)
    return () => window.clearInterval(timer)
  }, [speaking])

  const leave = (href: string) => {
    onClose()
    whenHistorySettled(() => go(href))
  }
  const world: AskWorld = { lang, works, own: data.own, techs: data.techs, stock, today, ...can, stage: (w) => stageName(lang, w.stage), extra }
  const my = data.mine && { lang, mine: data.mine, today, extra }
  const reply = ({ q, prev, deal, done }: Turn): AskAnswer => {
    if (done) return done
    if (deal) return my && mineDeal(deal) ? showTech(deal, my)! : show(deal, world)
    return my && (!lab || (prev?.deal ? mineDeal(prev.deal) : aboutMe(q))) ? answerTech(q, my, prev) : answer(q, world, prev)
  }
  const said = turn && reply(turn)
  const missing = (said?.need ?? []).filter((path) => !(path in extra)).join(' ')
  /** Ходили за данными, а их нет: связь или право */
  const lost = !missing && (said?.need ?? []).some((path) => extra[path] == null)
  const say = running ? d('doing') : note ?? (lost ? t('lost') : said?.say) ?? t(lab ? 'intro' : 'introTech')
  useEffect(() => {
    if (!missing) return
    let live = true
    void Promise.all(missing.split(' ').map(async (path) => [path, (await getJson<unknown>(path)).data] as const)).then((got) => { if (live) setExtra((was) => ({ ...was, ...Object.fromEntries(got) })) })
    return () => { live = false }
  }, [missing])

  /** Разговор об одном деле виден целиком; сменили тему — начинаем с чистого листа. */
  const remember = () => setPast((was) => turn && said?.deal ? [...was, { q: turn.q, say: said.say }].slice(-4) : [])
  const next = (to: Turn) => {
    remember()
    setNote(null)
    setText('')
    setTurn(to)
  }
  const carryOut = async (q: string, a: AskAnswer) => {
    next({ q, prev: a, done: a })
    setRunning(true)
    let done: AskAnswer | null
    if (a.step) {
      const { work, to } = a.step
      done = await move(work, to) ? { say: d('stageDone', { status: stageName(lang, to), head: headOf([work], world) }), works: [work], key: work.key } : null
    } else done = await runDeal(a.deal!, world, data.mine, { act, move })
    setRunning(false)
    // Не вышло — «Да» остаётся: поправить и попробовать снова
    setTurn({ q, prev: a, done: done ?? { ...a, run: undefined, say: d('failed') } })
    setExtra({})
    if (a.deal?.kind === 'stock' || a.deal?.kind === 'expense') loadStock()
  }
  const tell = (q: string, byVoice = false) => {
    if (!q.trim() || running) return
    // Новый вопрос — прежний ответ дочитывать незачем
    quiet()
    voiced.current = byVoice
    const prev = said ?? undefined
    const a = reply({ q, prev })
    if (a.close) return onClose()
    if (a.go) return leave(a.go)
    if (a.run) return void carryOut(q, a)
    next({ q, prev })
  }
  const talk = async (auto = false) => {
    if (hearing) return ear.current?.stop()
    quiet()
    if (!auto) setNote(null)
    setHearing(true)
    ear.current = listen({ server: false, onInterim: setText })
    const heard = await ear.current.result
    ear.current = null
    setHearing(false)
    if ('text' in heard) return tell(heard.text, true)
    voiced.current = false
    if (!auto) setNote(t(heard.error === 'denied' ? 'denied' : 'silent'))
  }
  const onSaid = useEffectEvent(() => {
    // Вопрос — сверху, под ним ответ: длинный список не уводит слова ответа за край
    const asked = body.current?.querySelector<HTMLElement>(':scope > .lab-ask-q')
    if (asked) body.current!.scrollTo?.({ top: asked.offsetTop - body.current!.offsetTop - 8 })
    if (voiced.current && lang === 'ru') aloud(say, said?.deal && !turn?.done ? () => void talk(true) : undefined)
  })
  useEffect(() => { if (turn && !missing && !running) onSaid() }, [turn, missing, running])

  const { ask, make } = lab ? tips(world, stock.length > 0) : { ask: [t('askMyToday'), t('askLate'), t('askMyMoney'), t('askMyFree')], make: [] }
  // В ответе — заказы, какими они были в тот миг; показываем, какие они сейчас
  const list = (said?.works ?? []).map((w) => works.find((x) => x.key === w.key) ?? w)
  const tasks = said?.tasks ?? []
  const count = Math.max(list.length, tasks.length)
  const wait = running || busy
  /** Нажали строку — открывается она сама, окно больше не нужно. */
  const follow = (e: MouseEvent) => {
    const href = (e.target as HTMLElement).closest('a')?.getAttribute('href')
    if (!href?.startsWith('#/')) return
    e.preventDefault()
    leave(href)
  }
  const press = (q: string, to: Omit<Turn, 'q'>) => { quiet(); voiced.current = false; next({ q, ...to }) }
  const sayTo = (q: string) => <button key={q} type="button" className="btn" onClick={() => tell(q)}>{q}</button>
  return (
    <div className="lab-ask-back" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={root} className="lab-ask" role="dialog" aria-modal="true" aria-label={t('title')}>
        <header><h2>{t('title')}</h2><button type="button" className="lab-ask-close" aria-label={t('close')} onClick={onClose}><LabIcon name="close" size={22} /></button></header>
        <div className="lab-ask-body" ref={body}>
          {past.map((p, i) => <div key={i} className="lab-ask-past"><p className="lab-ask-q">{p.q}</p><p>{p.say}</p></div>)}
          {turn && <p className="lab-ask-q">{turn.q}</p>}
          <p className="lab-ask-a" role="status">{say}</p>
          {(!said || said.unknown) && <div className="lab-ask-tips">
            {make.length > 0 && <><h3>{t('makes')}</h3>{make.map(sayTo)}<h3>{t('asks')}</h3></>}
            {ask.map(sayTo)}
          </div>}
          {!running && said?.choices && said.choices.length > 0 && <div className="lab-ask-picks">{said.choices.map((c) => <button key={c.label} type="button" className="btn" onClick={() => press(c.label, { deal: c.deal })}>{c.label}</button>)}</div>}
          {!running && (said?.ok || said?.form) && (
            <div className="lab-ask-yes">
              {said.ok && <button type="button" className="btn primary" disabled={wait} onClick={() => void carryOut(said.ok!, said)}><LabIcon name="check" size={18} />{said.ok}</button>}
              {said.ok && <button type="button" className="btn" disabled={wait} onClick={() => press(d('no'), { done: { say: d('dropped') } })}>{d('no')}</button>}
              {said.form && <button type="button" className="lab-ask-form" onClick={() => leave(said.form!)}>{d('form')}</button>}
            </div>
          )}
          {said?.step && <button type="button" className="btn primary lab-ask-more" disabled={wait} onClick={() => void carryOut(t('mark', { status: stageName(lang, said.step!.to) }), said)}><LabIcon name="check" size={18} />{t('mark', { status: stageName(lang, said.step.to) })}</button>}
          <div className="lab-ask-found" onClickCapture={follow}>
            {list.length > 0 && <ul className="lab-ask-list">{list.slice(0, SHOWN).map((w) => <WorkRow key={w.key} work={w} />)}</ul>}
            {tasks.length > 0 && <ul className="lab-board">{tasks.slice(0, SHOWN).map((x) => <TaskRow key={x.id} task={x} today={today} />)}</ul>}
            {said?.debtors && said.debtors.length > 0 && <LabDebtors clients={said.debtors} />}
          </div>
          {said?.link && (said.link.href.startsWith('#') ? <button type="button" className="btn lab-ask-more" onClick={() => leave(said.link!.href)}>{said.link.label}{count > SHOWN && ` · ${t('more', { n: count - SHOWN })}`}</button>
            : <a className="btn primary lab-ask-more" href={said.link.href} target="_blank" rel="noreferrer">{said.link.label}</a>)}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); tell(text) }}>
          <input ref={field} value={text} maxLength={300} aria-label={t('field')} placeholder={hearing ? t('listening') : t('hint')} onChange={(e) => setText(e.target.value)} enterKeyHint="send" />
          {/* Пока ответ звучит, на месте микрофона — «остановить»: одно нажатие, и тишина; микрофон сам не включаем */}
          {speaking ? <button type="button" className="lab-ask-mic is-speaking" aria-label={t('hush')} onClick={quiet}><StopIcon /></button>
            : speechRecognition() && <button type="button" className={hearing ? 'lab-ask-mic is-on' : 'lab-ask-mic'} aria-pressed={hearing} aria-label={hearing ? t('listening') : t('talk')} onClick={() => void talk()}><TalkIcon /></button>}
          <button type="submit" className="btn primary lab-ask-send" aria-label={t('send')} disabled={!text.trim() || hearing || running}><LabIcon name="up" size={20} /></button>
        </form>
      </div>
    </div>
  )
}
