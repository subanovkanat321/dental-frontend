import { speechRecognition, type Recognition } from '../lib/speech'
import { isMobile } from '../pwa/pwa'
import { overheard, spokenWords, wordsFrom, wordsOf } from './echo'
import { CONTINUE_WAIT_MS, unfinished } from './heard'
import type { Heard } from './listener'

/**
 * «Уши» «Альтрона»: слушать, пока он сам говорит (владелец, 2026-12-25: «я говорю… а он не слушает, пока не ответит до
 * конца»). Живого собеседника перебивают словом — и он замолкает и слушает; так же здесь: сказали «стоп», «подожди» или
 * сразу новый вопрос — ответ обрывается, а сказанное становится следующей репликой, с первого слова.
 * <p>
 * Как это устроено. Микрофон берём с подавлением эха — браузер вычитает из него звук, который играет сам, — и отдаём
 * эту дорожку распознаванию браузера. Что всё же распозналось из собственного ответа, отсеивает сравнение со словами
 * ответа (voice/echo.ts). Дальше — по числу слов человека: два — «Альтрон» говорит тише («слышу вас»), три или одно
 * слово, которым ответ останавливают («стоп», «хорошо», «понятно», «дальше», «спасибо», «не надо»), — замолкает.
 * <p>
 * Только на компьютере, в Chrome и Edge, и только когда отвечает голос сервера. Причины: на телефоне включённый
 * микрофон меняет звук ответа (и проверить это здесь негде); старый браузер не умеет распознавать дорожку с
 * подавлением эха, а без него в распознавание уходил бы сам ответ; голос устройства звучит мимо браузера, и вычесть
 * его нечем. На остальных устройствах ответ останавливают нажатием на шар, а кто включил «Звать голосом» — ещё и словом:
 * его ловит распознавание на самом устройстве (voice/stopEars.ts).
 */

/** Сколько слов человека нужно, чтобы «Альтрон» замолчал (слова, которым перебивают, хватает одного)… */
export const BARGE_WORDS = 3
/** …и чтобы заговорил тише. */
export const DUCK_WORDS = 2
/** Сколько ждём следующего слова человека. Не дождались — это была ослышка: слова отбрасываем, громкость возвращаем. */
export const FOREIGN_WINDOW_MS = 2000
/** Человек перебил и замолчал: фраза закончена, если браузер отметил её законченной и столько тихо… */
export const AFTER_FINAL_MS = 700
/** …или, если не отметил, столько. */
export const AFTER_INTERIM_MS = 1600
/** Дольше одну реплику не слушаем. */
export const MAX_OVERHEAR_MS = 30_000
/** Ответ отзвучал, а человек заговорил на его последних словах: столько ждём продолжения. */
export const TAIL_MS = 900
/** Ответы короче этого поверх не слушаем: перебивать нечего. */
export const OVERHEAR_MIN_CHARS = 40
/** Браузер сам закрывает распознавание в тишине — открываем снова, но не больше стольких раз за ответ. */
const MAX_RESTARTS = 6
/** Сеанс распознавания, проживший меньше этого, — сбой, а не тишина: заново не открываем. */
const SHORT_SESSION_MS = 1000

// До перезагрузки приложения больше не слушаем поверх ответа: микрофон запретили или «уши» дважды ошиблись
let deaf = false
let mistakes = 0

export type Ears = {
  /** Что человек сказал поверх ответа, с первого своего слова; null — не перебивал. */
  result: Promise<Heard | null>
  /** Микрофон отпущен — можно слушать обычным способом. */
  closed: Promise<void>
  /** Ответ отзвучал: человек уже говорит — дослушаем его, нет — закончим. */
  speechEnded: () => void
  /** Человек договорил (нажали на шар) — взять то, что сказано. */
  stop: () => void
  /** Бросить: слушать больше не нужно. */
  cancel: () => void
  /** Человек перебил — сейчас говорит он. */
  barged: () => boolean
}

export type EarsOptions = {
  /** Что произносит «Альтрон» — эти слова в услышанном человеку не приписываем */
  spoken: string
  /**
   * Что из этого уже начало звучать (voice/speaker: said); null — неизвестно, тогда считаем, что всё. До остальных слов
   * он ещё не дошёл, и эхом они быть не могут: «дальше» посреди ответа сказал человек, хотя ответ и кончается вопросом
   * «Читать дальше?»
   */
  said?: () => string | null
  /** Человек заговорил поверх ответа — говорить тише (true); показалось — вернуть громкость */
  onDuck: (on: boolean) => void
  /** Человек перебил — замолчать */
  onBarge: () => void
  /** Что человек говорит прямо сейчас */
  onInterim?: (text: string) => void
}

/**
 * Можно ли слушать поверх ответа на этом устройстве.
 *
 * @param browserListens речь распознаёт браузер (а не запись для сервера)
 * @param serverSpeaks отвечает голос сервера (а не устройства)
 */
export function canOverhear(browserListens: boolean, serverSpeaks: boolean): boolean {
  if (deaf || !browserListens || !serverSpeaks || typeof navigator === 'undefined') return false
  const Speech = speechRecognition()
  // Распознавание с дорожки микрофона появилось вместе с этим свойством
  if (!Speech || !('processLocally' in Speech.prototype)) return false
  if (!/Chrome\/\d/.test(navigator.userAgent) || isMobile()) return false
  return typeof navigator.mediaDevices?.getUserMedia === 'function'
}

export function overhear(options: EarsOptions): Ears {
  const whole = spokenWords(options.spoken)
  let saidText: string | null = null
  let saidWords = whole
  // echo — слушаем поверх ответа; human — человек перебил, дослушиваем его; closed — закончили
  let phase: 'echo' | 'human' | 'closed' = 'echo'
  let stream: MediaStream | null = null
  let listener: Recognition | null = null
  // Услышанное в прежних сеансах распознавания (браузер закрывает сеанс в тишине) и в текущем
  let before = ''
  let current = ''
  // Последняя часть услышанного отмечена браузером как законченная фраза
  let settled = false
  // С какого слова считаем слова человека (до него — отброшенные ослышки) и с какого началась его речь
  let since = 0
  let from = -1
  let ducked = false
  // Ответ отзвучал; сколько слов человека было услышано к этому времени
  let ended = false
  let atEnd = 0
  let waitedMore = false
  let restarts = 0
  let started = 0
  let doubt: number | undefined
  let quiet: number | undefined
  let limit: number | undefined
  let settle!: (heard: Heard | null) => void
  const result = new Promise<Heard | null>((resolve) => { settle = resolve })
  let release!: () => void
  const closed = new Promise<void>((resolve) => { release = resolve })
  const all = () => [before, current].filter(Boolean).join(' ')
  const isClosed = () => phase === 'closed'
  /** Слова, которые «Альтрон» к этому времени мог произнести: уже зазвучавшая часть ответа; отзвучал — весь ответ. */
  const spoken = () => {
    const now = ended ? null : options.said?.() ?? null
    if (now === null) return whole
    if (now !== saidText) {
      saidText = now
      saidWords = spokenWords(now)
    }
    return saidWords
  }

  const close = (heard: Heard | null) => {
    if (phase === 'closed') return
    phase = 'closed'
    window.clearTimeout(doubt)
    window.clearTimeout(quiet)
    window.clearTimeout(limit)
    if (ducked) options.onDuck(false)
    ducked = false
    stream?.getTracks().forEach((t) => t.stop())
    stream = null
    const l = listener
    listener = null
    if (l) {
      try {
        if (l.abort) l.abort()
        else l.stop()
      } catch { /* уже закрыт */ }
      // Браузер подтверждает закрытие событием; не подтвердил — ждать не будем
      window.setTimeout(release, 250)
    } else release()
    settle(heard)
  }

  /** Человек договорил: его слова — следующая реплика. Слов не оказалось — «уши» ошиблись. */
  const finish = () => {
    if (phase !== 'human') return
    const text = wordsFrom(all(), from).trim()
    if (!text && ++mistakes >= 2) deaf = true
    close(text ? { text } : null)
  }

  const hush = () => {
    window.clearTimeout(quiet)
    quiet = window.setTimeout(() => {
      // Фраза оборвана на полуслове («запиши на…») — подождём продолжения, один раз
      if (!waitedMore && unfinished(wordsFrom(all(), from))) {
        waitedMore = true
        quiet = window.setTimeout(finish, CONTINUE_WAIT_MS)
        return
      }
      finish()
    }, settled ? AFTER_FINAL_MS : AFTER_INTERIM_MS)
  }

  const barge = (at: number) => {
    phase = 'human'
    from = at
    window.clearTimeout(doubt)
    // Голос замолкает совсем — громкость он вернёт сам
    ducked = false
    options.onBarge()
    options.onInterim?.(wordsFrom(all(), from))
    window.clearTimeout(limit)
    limit = window.setTimeout(finish, MAX_OVERHEAR_MS)
    hush()
  }

  const judge = () => {
    if (phase === 'closed') return
    if (phase === 'human') {
      options.onInterim?.(wordsFrom(all(), from))
      hush()
      return
    }
    const heard = overheard(all(), spoken(), since)
    if (heard.foreign === 0) return
    // Ответ уже отзвучал: любое новое слово — человек продолжает говорить
    if (heard.control || heard.foreign >= BARGE_WORDS || (ended && heard.foreign > atEnd)) {
      barge(heard.from)
      return
    }
    if (ended) return
    if (doubt === undefined) {
      doubt = window.setTimeout(() => {
        doubt = undefined
        if (phase !== 'echo') return
        // Продолжения нет — ослышка: эти слова больше не считаем
        since = wordsOf(all()).length
        if (ducked) options.onDuck(false)
        ducked = false
      }, FOREIGN_WINDOW_MS)
    }
    if (heard.foreign >= DUCK_WORDS && !ducked) {
      ducked = true
      options.onDuck(true)
    }
  }

  const session = () => {
    const Speech = speechRecognition()
    const track = stream?.getAudioTracks()[0]
    if (!Speech || !track) {
      close(null)
      return
    }
    const l = new Speech()
    listener = l
    l.lang = 'ru-RU'
    l.continuous = true
    l.interimResults = true
    l.maxAlternatives = 1
    started = Date.now()
    l.onresult = (e) => {
      if (listener !== l) return
      let text = ''
      let final = false
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i]
        if (!r) continue
        text += ` ${r[0].transcript}`
        final = r.isFinal
      }
      current = text.trim()
      settled = final
      judge()
    }
    l.onerror = (e) => {
      if (listener !== l) return
      // Микрофон запретили или он занят — больше не пробуем
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed' || e.error === 'audio-capture') {
        deaf = true
        close(null)
      }
    }
    l.onend = () => {
      if (listener !== l) {
        release()
        return
      }
      listener = null
      if (phase === 'human') {
        finish()
        return
      }
      if (phase !== 'echo') return
      // Браузер закрыл сеанс сам (тишина). Сразу после открытия — сбой: распознавание недоступно
      if (Date.now() - started < SHORT_SESSION_MS) {
        if (++mistakes >= 2) deaf = true
        close(null)
        return
      }
      if (ended || restarts >= MAX_RESTARTS) {
        close(null)
        return
      }
      restarts++
      before = all()
      current = ''
      session()
    }
    try {
      l.start(track)
    } catch {
      listener = null
      deaf = true
      close(null)
    }
  }

  void (async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
    } catch {
      deaf = true
      close(null)
      return
    }
    // Пока браузер открывал микрофон, ответ успел закончиться
    if (isClosed()) {
      stream.getTracks().forEach((t) => t.stop())
      stream = null
      return
    }
    session()
  })()

  return {
    result,
    closed,
    speechEnded() {
      if (phase !== 'echo' || ended) return
      ended = true
      window.clearTimeout(doubt)
      doubt = undefined
      atEnd = overheard(all(), whole, since).foreign
      // Человек не говорил — слушать поверх больше нечего
      if (atEnd === 0) {
        close(null)
        return
      }
      // Заговорил на последних словах — ждём, продолжит ли
      limit = window.setTimeout(() => { if (phase === 'echo') close(null) }, TAIL_MS)
    },
    stop() {
      if (phase === 'human') finish()
      else close(null)
    },
    cancel() {
      close(null)
    },
    barged: () => phase === 'human',
  }
}

/** Между тестами: забыть отказы и ошибки. */
export function resetEars(): void {
  deaf = false
  mistakes = 0
}
