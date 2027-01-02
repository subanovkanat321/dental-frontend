import { useCallback, useEffect, useRef, useState } from 'react'

import { cardAloud } from './cardAloud'
import { canOverhear, overhear, OVERHEAR_MIN_CHARS, type Ears } from './ears'
import { unfinished } from './heard'
import { canListen, listen, recordsForServer, type Heard, type Listening } from './listener'
import { appSpeaker } from './speaker'
import { canStopByWord, stopEars } from './stopEars'
import { choicesPhrase, isStopPhrase, pickChoice, speakable, SPEECH_MAX_CHARS, stripWakeWord, yesNo } from './speechText'
import { afterHush, command, COMMAND_LIMIT, COMMAND_REPLY, CONFIRM_SHORT, farewell, filler, FILLER_LONG, GREETING, greeting, isGoodbye, NOT_CLEAR,
  NOT_CONFIRMED, NOT_HEARD, NOTHING_TO_REPEAT, portions, READY_PHRASES, take, type Portions } from './spoken'

/**
 * «Альтрон» — разговор с помощником Tish голосом (2026-12-23, владелец: «голосовой помощник… должен голосом отвечать»;
 * имя — voice/persona.ts). Нажали один раз — дальше руки свободны: слушает → думает → отвечает вслух → снова слушает. Замолчали —
 * разговор заканчивается сам: микрофон не остаётся включённым (в кабинете пациенты). Постоянного прослушивания имени
 * нет по той же причине — разговор начинает нажатие.
 * <p>
 * Изменения (записать, перенести, отменить) — как в чате, только после подтверждения: «Альтрон» читает карточку и
 * спрашивает «Подтвердить?»; «да» / «нет» — короткой фразой целиком (yesNo). Вариант внутри карточки (пациент, время)
 * можно назвать — номером или названием (pickChoice). Всё остальное — новый вопрос.
 * <p>
 * Разговор идёт как с человеком (владелец, 2026-12-25: «пусть будет работать как живой человек»; слова — voice/spoken.ts):
 * длинный ответ звучит порциями с вопросом «Читать дальше?»; пока ответ готовится дольше секунды — «Секунду»; не
 * расслышал — переспросит, а не закончит разговор; понимает «повтори», «подожди», «громче», «помедленнее»; на компьютере
 * ответ можно остановить словом («стоп», «хорошо», «понятно», «дальше», «спасибо», «не надо») или сразу новым вопросом
 * (voice/ears.ts); на телефоне — нажатием на шар, а кто включил «Звать голосом» — ещё и словом (voice/stopEars.ts).
 */
export type TalkState = 'off' | 'listening' | 'thinking' | 'speaking'

/** Ответ помощника для голоса: что сказать и что можно ответить голосом на его карточку. */
export type TalkAnswer = {
  text: string
  /** Вслух — это, а не text: на экране подробно, голосом коротко. Пусто — промолчать и слушать дальше */
  say?: string
  /** Договорить и закончить разговор («всё», «готово») */
  end?: boolean
  /** «✅ Да» карточки */
  yes?: () => Promise<TalkAnswer>
  /** «✖ Отмена» карточки */
  no?: () => Promise<TalkAnswer>
  /** Варианты внутри карточки: пациент, врач, время, способ оплаты */
  choices?: { label: string; pick: () => Promise<TalkAnswer> }[]
  /** Кнопки-переходы карточки («Открыть приём»): голосом их не нажать — на экране «Альтрона» нажимают пальцем */
  links?: { label: string; link?: string; url?: string }[]
  /** Ответ посчитала программа по данным клиники, а не ИИ */
  template?: boolean
}

/** Чем закончился разговор: сказали «стоп», промолчали или что-то не сработало (микрофон, распознавание). */
export type TalkEnd = 'stop' | 'silent' | 'failed'

export type TalkSetup = {
  /** Сервер распознаёт речь (иначе браузер) */
  stt: boolean
  /** Сервер озвучивает ответ (иначе голос устройства) */
  tts: boolean
  /** Сколько знаков читаем вслух за раз */
  maxChars?: number
  /**
   * Отправить вопрос помощнику (и показать его с ответом в чате).
   *
   * @param variants другие варианты той же фразы от распознавания — сервер выберет понятный
   * @param over сказано поверх ответа: слова могли смешаться с голосом самого «Альтрона» — согласием не считать
   */
  ask: (question: string, variants?: string[], over?: boolean) => Promise<TalkAnswer>
  /**
   * Разговор ведёт свой экран («Альтрон» в карточке приёма), а не чат: что значат «да», «всё», «повтори», «второе»,
   * решает он сам — до него доходит каждая фраза, кроме просьб к голосу («подожди», «громче», «помедленнее»). Начинается
   * без приветствия: нажали — сигнал, и можно говорить.
   */
  own?: boolean
  /** Приём: сервер ждёт слова врача, пауза посреди фразы может быть длиннее (voice/listener) */
  topic?: 'VISIT'
  /** Фраза оборвана — дослушать (только распознавание браузера); нет — обычные правила (voice/heard) */
  unfinished?: (text: string) => boolean
  /** Свои частые реплики («Записать?») — звук готовим заранее */
  ready?: string[]
  /** Громкость голоса 0…1, пока слушаем (запись для сервера) — шар движется с голосом */
  onLevel?: (level: number) => void
  /** Разговор закончился сам (не кнопкой «Закончить»): «стоп» — экран можно закрыть */
  onEnd?: (why: TalkEnd) => void
}

export const CONFIRM_QUESTION = 'Подтвердить? Скажите «да» или «нет».'
export const NOTE_DENIED = 'Нет доступа к микрофону — разрешите его в настройках браузера или напишите вопрос'
export const NOTE_SILENT = 'Вопроса не слышно — попробуйте ещё раз и говорите чуть громче'
/** То же, когда говорят не с вопросом, а диктуют (свой экран). */
export const NOTE_SILENT_OWN = 'Ничего не слышно — попробуйте ещё раз и говорите чуть громче'
export const NOTE_DENIED_OWN = 'Нет доступа к микрофону — разрешите его в настройках браузера или напишите текстом'
export const NOTE_FAILED_OWN = 'Не получилось распознать речь — попробуйте ещё раз или напишите текстом'
export const NOTE_FAILED = 'Не получилось распознать речь — попробуйте ещё раз или напишите вопрос'
/** Разговор закончился, а карточка так и не подтверждена: запись не сделана — видно на экране. */
export const NOTE_PENDING = 'Ещё не подтверждено — нажмите «Да» на карточке или скажите «да»'
export const NOTE_MUTE = 'Голоса на этом устройстве нет — ответы читайте на экране'
const ASK_FAILED = 'Не получилось ответить. Попробуйте ещё раз.'
/** Ответ готовится дольше этого — «Альтрон» не молчит: «Секунду». */
export const FILLER_AFTER_MS = 1400
/** …и ещё столько — «Ещё немного»; дальше ждёт молча. */
export const FILLER_AGAIN_MS = 7000
/** «Подожди»: сколько раз подряд слушаем молча, прежде чем закончить разговор (один раз — секунд восемь). */
export const WAIT_TURNS = 4
/** Свой экран: врач молчит — он работает или вспоминает. Ещё столько раз слушаем молча, потом выключаем микрофон. */
export const OWN_HUSHES = 1

/**
 * Что «Альтрон» произносит на карточку: её текст и что с ней можно сделать голосом.
 *
 * @param again вопрос «Подтвердить?» в этом разговоре уже звучал целиком — теперь коротко
 */
export function spokenAnswer(answer: TalkAnswer, again = false): string {
  // С новой строки: текст карточки и вопрос — отдельные фразы (speakable ставит между ними точку)
  if (answer.yes) return `${cardAloud(answer.text)}\n${again ? CONFIRM_SHORT : CONFIRM_QUESTION}`
  if (answer.choices?.length) return `${answer.text}\n${choicesPhrase(answer.choices.map((c) => c.label))}`
  return answer.text
}

/**
 * Чем остановить ответ, который звучит: speech — голосом, словом или сразу новым вопросом (компьютер: voice/ears);
 * word — голосом, но только словом остановки (телефон с «Звать голосом»: voice/stopEars); tap — нажатием на шар.
 */
export type StopBy = 'speech' | 'word' | 'tap'

export function useTalk(setup: TalkSetup) {
  const [state, setState] = useState<TalkState>('off')
  /** Что слышно прямо сейчас (распознавание браузера) или только что услышанный вопрос */
  const [interim, setInterim] = useState('')
  /** Подсказка: почему остановились или почему молчим */
  const [note, setNote] = useState<string | null>(null)
  /** Последний вопрос (или подпись нажатой подсказки) и ответ на него — экран «Альтрона» держит их на виду */
  const [asked, setAsked] = useState('')
  const [answer, setAnswer] = useState<TalkAnswer | null>(null)
  /** Чем остановить ответ, который звучит сейчас, — экран подсказывает это */
  const [stopBy, setStopBy] = useState<StopBy>('tap')
  // То же состояние без ожидания отрисовки — для нажатий
  const now = useRef<TalkState>('off')
  const set = useCallback((next: TalkState) => {
    now.current = next
    setState(next)
  }, [])
  // Нажали кнопку карточки или подсказку: её ответ идёт вне очереди, «Альтрон» прерывается
  const manual = useRef<(() => Promise<TalkAnswer>) | null>(null)
  // Номер разговора: stop() и новый start() обрывают прежний цикл
  const run = useRef(0)
  const listening = useRef<Listening | null>(null)
  // «Уши»: слушаем поверх ответа (voice/ears.ts)
  const overhearing = useRef<Ears | null>(null)
  const latest = useRef(setup)
  useEffect(() => { latest.current = setup })

  const stop = useCallback(() => {
    run.current++
    listening.current?.cancel()
    listening.current = null
    overhearing.current?.cancel()
    overhearing.current = null
    setStopBy('tap')
    appSpeaker().stop()
    latest.current.onLevel?.(0)
    manual.current = null
    set('off')
    setInterim('')
  }, [set])
  // Закрыли чат посреди разговора — отпустить микрофон и замолчать
  useEffect(() => stop, [stop])

  /** @param first начать сразу с этого ответа (нажали подсказку на экране), без «Слушаю» */
  const start = useCallback((first?: () => Promise<TalkAnswer>) => {
    const { stt, tts, own, topic, ready } = latest.current
    const mine = ++run.current
    const alive = () => run.current === mine
    const voice = appSpeaker()
    // Прежний разговор ещё слушает или договаривает — оборвать: на новый вопрос не должен звучать старый ответ
    listening.current?.cancel()
    listening.current = null
    overhearing.current?.cancel()
    overhearing.current = null
    voice.stop()
    // С чего начнём: в первый раз после открытия приложения — приветствие по времени суток, дальше — «Слушаю»; свой экран —
    // сразу с сигнала «говорите»
    const hello = own ? ready?.[0] ?? GREETING : first ? GREETING : greeting()
    voice.begin({ server: tts, warm: hello })
    // Прямо в нажатии: дальше звук и голос работают без нажатий
    voice.unlock()
    setNote(null)
    /** Короткая реплика («Слушаю», «Хорошо, жду») — как есть. */
    const say = async (text: string) => {
      set('speaking')
      const spoken = await voice.speak(speakable(text, latest.current.maxChars ?? SPEECH_MAX_CHARS))
      if (alive() && !spoken) setNote(NOTE_MUTE)
    }
    /**
     * Ответ: говорим и слушаем, не перебивают ли (где это возможно).
     *
     * @return что человек сказал поверх ответа; null — не перебивал
     */
    const tell = async (text: string): Promise<Heard | null> => {
      set('speaking')
      const onBarge = () => {
        voice.stop()
        if (alive()) set('listening')
      }
      // Что из ответа уже прозвучало: остальные его слова эхом в микрофоне быть не могут
      const said = () => voice.said()
      // Обычные «уши» слышат и новый вопрос; где их нет — распознавание на устройстве ловит хотя бы слово остановки
      const way: StopBy = text.length < OVERHEAR_MIN_CHARS ? 'tap'
        : canOverhear(!recordsForServer(stt), tts) ? 'speech' : canStopByWord(tts) ? 'word' : 'tap'
      const ears = way === 'speech'
        ? overhear({ spoken: text, said, onDuck: (on) => voice.duck(on), onBarge, onInterim: (t) => { if (alive()) setInterim(t) } })
        : way === 'word' ? stopEars({ spoken: text, said, onBarge }) : null
      overhearing.current = ears
      setStopBy(way)
      // Микрофон не открылся (запретили, занят) — подсказку «остановите голосом» убираем сразу, а не когда ответ дозвучит
      if (ears) void ears.result.then(() => { if (alive() && overhearing.current === ears && !ears.barged()) setStopBy('tap') })
      // Сервер не ответил, и реплику читает голос устройства: его звук из микрофона не вычесть — поверх не слушаем
      const watch = ears ? window.setInterval(() => { if (voice.byDevice()) ears.cancel() }, 250) : undefined
      const spoken = await voice.speak(text)
      window.clearInterval(watch)
      if (alive() && !spoken) setNote(NOTE_MUTE)
      if (!ears) return null
      if (!ears.barged()) ears.speechEnded()
      const heard = await ears.result
      await ears.closed
      if (overhearing.current === ears) overhearing.current = null
      if (alive()) setStopBy('tap')
      return alive() ? heard : null
    }
    /** @param quiet без сигнала «говорите»: человек попросил подождать, слушаем молча */
    const hear = async (quiet = false): Promise<Heard> => {
      setInterim('')
      set('listening')
      // Запись для сервера ждёт конца сигнала — иначе он попал бы в неё и сошёл за начало речи. Браузер распознаёт сам и на
      // сигнал не отзывается: слушать начинаем сразу — кто заговорил, едва услышав сигнал, первого слова не теряет
      if (!quiet) {
        if (recordsForServer(stt)) await voice.cue()
        else void voice.cue()
      }
      // Пока звучал сигнал, разговор закончили или нажали кнопку на экране — слушать уже незачем
      if (!alive() || manual.current) return { error: 'silent' }
      const l = listen({
        server: stt,
        onInterim: (t) => { if (alive()) setInterim(t) },
        onLevel: (v) => { if (alive()) latest.current.onLevel?.(v) },
        topic,
        unfinished: (t) => latest.current.unfinished?.(t) ?? unfinished(t),
      })
      listening.current = l
      const heard = await l.result
      if (listening.current === l) listening.current = null
      return heard
    }
    void (async () => {
      // Был ли уже хоть один вопрос (для подсказки «не услышал»)
      let anyQuestion = false
      // Что держим в уме между репликами: карточку, на которую можно ответить словом; непрочитанный остаток длинного
      // ответа; что сказали последним («повтори»); звучал ли уже вопрос «Подтвердить?» целиком
      const held: { card: TalkAnswer | null; rest: Portions | null; last: string; asked: boolean; warned: boolean } =
        { card: null, rest: null, last: '', asked: false, warned: false }
      // Что человек сказал поверх ответа — это его следующая реплика
      let over: Heard | null = null
      // «Подожди»: сколько ещё раз слушаем молча
      let patience = 0
      // Свой экран: сколько раз подряд врач промолчал
      let hushes = 0
      // Уже переспрашивали «не слышно» — второй раз подряд не будем
      let reasked = false
      let ended: TalkEnd = 'silent'
      /** Сказать ответ (или его порцию) и запомнить — на «повтори». */
      const answerAloud = async (text: string) => {
        held.last = text
        over = await tell(text)
      }
      /** Произнести ответ: карточку — целиком, длинный текст — порцией с вопросом «Читать дальше?». */
      const aloud = async (answer: TalkAnswer) => {
        if (answer.say !== undefined) {
          held.rest = null
          held.last = ''
          if (answer.say) await answerAloud(speakable(answer.say, latest.current.maxChars ?? SPEECH_MAX_CHARS))
          return
        }
        if (answer.yes || answer.choices?.length) {
          held.rest = null
          await answerAloud(speakable(spokenAnswer(answer, held.asked), latest.current.maxChars ?? SPEECH_MAX_CHARS))
          if (answer.yes) held.asked = true
          return
        }
        const max = latest.current.maxChars ?? SPEECH_MAX_CHARS
        const portion = take(portions(answer.text, max), max)
        held.rest = portion.rest
        await answerAloud(portion.say)
      }
      /** Прощаемся. Но если карточка ждёт «да», сначала один раз спрашиваем прямо: false — разговор продолжается. */
      const leave = async (said: string): Promise<boolean> => {
        if (held.card?.yes && !held.warned) {
          held.warned = true
          setInterim(said)
          await answerAloud(NOT_CONFIRMED)
          return false
        }
        await say(farewell(said))
        return true
      }
      /** Пока ответ готовится, не молчим: «Секунду», потом «Ещё немного». */
      const think = () => {
        let ready = false
        let saying: Promise<unknown> = Promise.resolve()
        let again: number | undefined
        const first = window.setTimeout(() => {
          if (ready || !alive()) return
          saying = voice.speak(filler())
          again = window.setTimeout(() => {
            if (ready || !alive()) return
            saying = saying.then(() => (ready || !alive() ? null : voice.speak(FILLER_LONG)))
          }, FILLER_AGAIN_MS)
        }, FILLER_AFTER_MS)
        return async () => {
          ready = true
          window.clearTimeout(first)
          window.clearTimeout(again)
          // Реплика уже звучит — дадим договорить: оборванное «Секу…» хуже лишней полсекунды
          await saying
        }
      }
      /** Получить ответ и произнести его; false — разговор за это время прервали или он окончен («всё»). */
      const reply = async (get: () => Promise<TalkAnswer>): Promise<boolean> => {
        anyQuestion = true
        set('thinking')
        // Прежний ответ с экрана убираем: под новым вопросом он сбивал бы с толку
        setAnswer(null)
        held.rest = null
        over = null
        const thought = think()
        let answer: TalkAnswer
        try {
          answer = await get()
        } catch {
          answer = { text: ASK_FAILED }
        }
        await thought()
        if (!alive()) return false
        held.card = answer
        held.warned = false
        setAnswer(answer)
        setInterim('')
        await aloud(answer)
        if (alive() && answer.end) {
          finish('stop')
          return false
        }
        return alive()
      }
      /** Разговор окончен: микрофон выключен, экран знает почему. */
      const finish = (why: TalkEnd) => {
        if (held.card?.yes) setNote((said) => said ?? NOTE_PENDING)
        set('off')
        setInterim('')
        latest.current.onEnd?.(why)
      }
      if (first) {
        if (!(await reply(first))) return
      } else if (!own) await say(hello)
      while (alive()) {
        // Нажали кнопку карточки или подсказку, пока «Альтрон» говорил
        if (manual.current) {
          const act = manual.current
          manual.current = null
          if (!(await reply(act))) return
          continue
        }
        // Перебили голосом — реплика уже есть; иначе слушаем
        const interrupted: Heard | null = over
        over = null
        // Короткие реплики готовим заранее, по одной на реплику человека: пока он говорит, сервер озвучки свободен, а к
        // ответу — снова занят только ответом
        if (!interrupted) voice.keep(ready ? [...ready, ...READY_PHRASES] : READY_PHRASES)
        const heard = interrupted ?? await hear(patience > 0 || hushes > 0)
        if (!alive()) return
        latest.current.onLevel?.(0)
        // …или пока слушал: запись бросили ради нажатия — это не «промолчали»
        if (manual.current) continue
        if ('error' in heard) {
          // Попросили подождать — ждём молча
          if (heard.error === 'silent' && patience > 0) {
            patience--
            continue
          }
          // Позвали и молчат или слов не разобрать — живой человек переспросит. Один раз: дальше разговор окончен
          if (heard.error !== 'denied' && !reasked && (!anyQuestion || heard.error === 'failed')) {
            reasked = true
            await say(heard.error === 'failed' ? NOT_CLEAR : NOT_HEARD)
            continue
          }
          // Врач замолчал — работает или вспоминает: слушаем дальше без сигнала, но не бесконечно
          if (own && anyQuestion && heard.error === 'silent' && hushes < OWN_HUSHES) {
            hushes++
            continue
          }
          // Промолчали после ответа — разговор окончен молча; не сказали ничего с самого начала — подскажем
          setNote(heard.error === 'denied' ? (own ? NOTE_DENIED_OWN : NOTE_DENIED) : heard.error === 'failed' ? (own ? NOTE_FAILED_OWN : NOTE_FAILED)
            : anyQuestion ? null : own ? NOTE_SILENT_OWN : NOTE_SILENT)
          ended = heard.error === 'silent' ? 'silent' : 'failed'
          break
        }
        patience = 0
        hushes = 0
        reasked = false
        const named = stripWakeWord(heard.text)
        // Перебили: «стоп, а кто завтра первый?» — слово, которым перебили, вопросу не нужно. Прощание («спасибо») свой экран
        // разбирает сам: у него может остаться незаписанное
        const question = (interrupted ? afterHush(named) : named) || (own && isGoodbye(named) ? named : '')
        if (interrupted && !question) {
          // Только остановили ответ. «Спасибо», «пока» — прощаемся; «стоп», «понял» — молча слушаем дальше
          if (isStopPhrase(named) && isGoodbye(named)) {
            if (!(await leave(named))) continue
            ended = 'stop'
            break
          }
          // «Хорошо», «ладно» поверх карточки, которая ждёт «да», — не согласие (слова могли смешаться с его голосом) и не
          // молчание в ответ: спрашиваем ещё раз, коротко, и слушаем уже в тишине
          if (held.card?.yes && yesNo(named, held.card.text) === 'yes') {
            await answerAloud(CONFIRM_SHORT)
            continue
          }
          if (command(named) === 'wait') patience = WAIT_TURNS
          continue
        }
        // «Не надо» поверх ответа: отказываться не от чего (ни карточки, ни «Читать дальше?») — значит, просто остановили
        if (interrupted && yesNo(question) === 'no' && !held.card?.no && !held.rest) continue
        // Только обращение по имени — ждём сам вопрос
        if (!question) {
          await say(GREETING)
          continue
        }
        // Слова разговора — их исполняем сами, без сервера
        const said = command(question)
        // «Повтори» после ответа своего экрана — ему: он знает, что записал. После ответа помощника — повторяем сами
        const word = own && said === 'repeat' && held.card?.say !== undefined ? null : said
        if (word === 'repeat') {
          setInterim(question)
          if (held.last) await answerAloud(held.last)
          else await say(NOTHING_TO_REPEAT)
          continue
        }
        if (word === 'wait') {
          setInterim(question)
          await say(COMMAND_REPLY.wait)
          patience = WAIT_TURNS
          continue
        }
        if (word === 'louder' || word === 'quieter' || word === 'slower' || word === 'faster') {
          setInterim(question)
          const done = word === 'louder' ? voice.louder(1) : word === 'quieter' ? voice.louder(-1) : word === 'faster' ? voice.faster(1) : voice.faster(-1)
          await say(done ? COMMAND_REPLY[word] : COMMAND_LIMIT[word])
          // Попросили поверх ответа — он оборвался: читаем снова, уже как просили
          if (done && interrupted && held.last) await answerAloud(held.last)
          continue
        }
        // Предложили читать дальше: «да», «дальше» — следующая порция; «нет» — не надо; остальное — новый вопрос
        if (held.rest) {
          if (word === 'more' || yesNo(question) === 'yes') {
            setInterim(question)
            const portion = take(held.rest, latest.current.maxChars ?? SPEECH_MAX_CHARS)
            held.rest = portion.rest
            await answerAloud(portion.say)
            continue
          }
          if (yesNo(question) === 'no') {
            setInterim(question)
            held.rest = null
            await say('Хорошо.')
            continue
          }
        }
        // «Дальше» поверх ответа, у которого продолжения нет, — просто остановили
        if (interrupted && word === 'more') continue
        // «Всё», «хватит» свой экран разбирает сам: сначала записать. Но карточку помощника без ответа не бросаем
        if (isStopPhrase(question) && (!own || (held.card?.yes && !held.warned))) {
          if (!(await leave(question))) continue
          ended = 'stop'
          break
        }
        setInterim(question)
        setAsked(question)
        const card = held.card
        // Запасные варианты той же фразы — без обращения и без повторов главного
        const variants = (heard.variants ?? []).map(stripWakeWord).filter((v) => v && v !== question)
        // Короткое слово распознаётся хуже всего («да» → «та», «до»): на одно слово в ответ на карточку смотрим и запасные
        // варианты. Длинную фразу так не перечитываем — случайное «да» из запасного варианта подтвердило бы запись
        const spoken = question.trim().includes(' ') ? [question] : [question, ...variants.filter((v) => !v.trim().includes(' '))]
        const decision = spoken.map((v) => yesNo(v, card?.text)).find((d) => d !== null) ?? null
        const labels = card?.choices?.map((c) => c.label) ?? []
        const choice = labels.length > 0 ? spoken.map((v) => pickChoice(v, labels)).find((c) => c >= 0) ?? -1 : -1
        // Согласие, сказанное поверх ответа, изменением не делаем: слова могли смешаться с голосом самого «Альтрона».
        // Переспрашиваем — и слушаем уже в тишине. Отказ принимаем сразу: он ничего не меняет
        if (interrupted && ((decision === 'yes' && card?.yes) || choice >= 0)) {
          await answerAloud(card?.yes ? CONFIRM_SHORT : choicesPhrase(labels, true) || CONFIRM_SHORT)
          continue
        }
        const get = decision === 'yes' && card?.yes ? card.yes
          : decision === 'no' && card?.no ? card.no
            : choice >= 0 ? card!.choices![choice]!.pick
              : () => latest.current.ask(question, variants.length > 0 ? variants : undefined, interrupted ? true : undefined)
        if (!(await reply(get))) return
      }
      if (alive()) finish(ended)
    })()
  }, [set])

  /**
   * Нажатие на экране вместо слова: кнопка карточки («Да», вариант) или подсказка («Кто следующий?»). «Альтрон»
   * замолкает или перестаёт слушать и отвечает на нажатие; разговор не шёл — начинается с этого ответа.
   *
   * @param label что показать как вопрос (подпись кнопки)
   */
  const press = useCallback((action: () => Promise<TalkAnswer>, label?: string) => {
    // Уже отвечает — второе нажатие не ставим в очередь: ответ на первое изменит карточку
    if (now.current === 'thinking') return
    if (label) setAsked(label)
    if (now.current === 'off') {
      start(action)
      return
    }
    manual.current = action
    listening.current?.cancel()
    overhearing.current?.cancel()
    appSpeaker().stop()
  }, [start])

  /** Новый разговор с чистого листа: прошлый вопрос и ответ с экрана убрать. */
  const clear = useCallback(() => {
    setAsked('')
    setAnswer(null)
    setNote(null)
  }, [])

  /** Нажатие на шар: пока слушает — «я договорил»; пока говорит — остановить ответ и слушать дальше. */
  const tap = useCallback(() => {
    if (state === 'listening') {
      // Перебили голосом и договорили — берём сказанное
      overhearing.current?.stop()
      listening.current?.stop()
    } else if (state === 'speaking') {
      overhearing.current?.cancel()
      appSpeaker().stop()
    }
  }, [state])

  return { state, interim, note, asked, answer, stopBy, start, stop, tap, press, clear, supported: canListen(setup.stt) }
}
