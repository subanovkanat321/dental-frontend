import type { Ears } from './ears'
import type { Heard } from './listener'
import { loadModel, wakeEnabled, wakeSupported } from './wake'

/**
 * «Уши» на самом устройстве: слово, которым ответ «Альтрона» останавливают, — там, где обычные «уши» (voice/ears.ts) не
 * работают: на телефоне, в Safari и Firefox (владелец, 2027-01-02: «сделай так, чтобы Альтрона можно было остановить,
 * чтобы он дальше не читал: хорошо, стоп, дальше и т. д.»; врачи говорят с ним с телефона).
 * <p>
 * Распознаёт тот же распознаватель, что ждёт имя (voice/wake.ts): маленькая модель прямо в браузере, звук никуда не
 * уходит. Поэтому и включается тем же пунктом «Помощь → Звать голосом»: модель уже скачана, микрофон этим людям привычен.
 * Всем подряд не включаем: модель — 45 МБ, а открытый микрофон на телефоне может менять звук ответа.
 * <p>
 * Нового вопроса здесь не расслышать — только слова остановки; сказали — «Альтрон» замолкает и слушает уже обычным
 * способом. Главная забота — не остановить самого себя: подавление эха оставляет в микрофоне тихий остаток голоса, и
 * маленькая модель слышит в нём что придётся. Три защиты (подобраны на голосе сервера, см. voice/stopWords.ts):
 * словарь — слова ответа и обычные слова клиники, чтобы было под что подгонять; слово остановки не в счёт, если в уже
 * прозвучавшем есть оно само или слово с тем же началом («стоит» — «стой», «всего» — «всё», «сто пятьдесят» — «стоп»);
 * и слово должно продержаться в черновике {@link HOLD_MS} или прийти законченной фразой с полной уверенностью.
 * Ошибиться лучше в сторону «не услышал»: шар под пальцем есть всегда.
 */

/** Слова, которыми ответ останавливают, — как их пишет модель (с «ё»: «все» для неё другое слово). */
export const DEVICE_STOPS: readonly string[] = ['стоп', 'стой', 'стойте', 'хватит', 'достаточно', 'довольно', 'хорошо', 'ладно', 'окей', 'понятно',
  'понял', 'поняла', 'ясно', 'всё', 'тихо', 'подожди', 'подождите', 'погоди', 'спасибо', 'благодарю', 'дальше', 'далее', 'остановись', 'замолчи']
/** «Не надо», «не нужно», «не читай» — два слова, смысл тот же. */
const AFTER_NOT: readonly string[] = ['надо', 'нужно', 'читай']
const NOT = 'не'
const STOPS = new Set(DEVICE_STOPS)

/** Столько слово остановки должно простоять в черновике распознавания на своём месте. */
export const HOLD_MS = 400
/** С такой уверенностью слово засчитываем из законченной фразы. Ниже — модель гадала: имя пациента сходило за «окей». */
export const FINAL_CONF = 0.9
/** Дольше одного ответа не слушаем. */
const MAX_MS = 60_000

// До перезагрузки приложения больше не пробуем: микрофон запретили или модель не загрузилась
let deaf = false

/**
 * Можно ли здесь остановить ответ словом, которое распознаёт само устройство.
 *
 * @param serverSpeaks отвечает голос сервера: его звук браузер вычитает из микрофона, голос устройства — нет
 */
export function canStopByWord(serverSpeaks: boolean): boolean {
  return !deaf && serverSpeaks && wakeEnabled() && wakeSupported()
}

const plain = (word: string) => word.replace(/ё/g, 'е')

/** Слова текста, как их знает модель: кириллицей, строчными, «ё» — как написано. */
export function cyrillicWords(text: string): string[] {
  return text.toLowerCase().match(/[а-яё]+/g) ?? []
}

/** В тексте есть число, которое читается со словом «сто» или «ста»: единица в разряде сотен («150», «42 100», «100 000»). */
export function saysHundred(text: string): boolean {
  for (const number of text.match(/\d+(?:[ \u00a0]\d{3})*/g) ?? []) {
    let digits = number.replace(/\D/g, '')
    while (digits.length >= 3) {
      if (digits[digits.length - 3] === '1') return true
      digits = digits.slice(0, -3)
    }
  }
  return false
}

/** Что «Альтрон» уже произнёс — чтобы не принять его собственные слова за слово человека. */
export type Said = { words: string[]; hundred: boolean }

export function saidOf(text: string): Said {
  return { words: cyrillicWords(text).map(plain), hundred: saysHundred(text) }
}

/**
 * Слово остановки могло прозвучать в самом ответе: там есть оно или слово с тем же началом — три буквы, у слова в три
 * буквы — две («всё» — «всего», «вскоре»). Маленькая модель путает их запросто, а настоящего «стоп» от «сто п…» по звуку
 * не отличить.
 */
export function ownEcho(stop: string, said: Said): boolean {
  const word = plain(stop)
  const start = word.slice(0, word.length <= 3 ? 2 : 3)
  if (said.hundred && start === 'сто') return true
  return said.words.some((w) => w.startsWith(start))
}

/**
 * Словарь распознавателя на один ответ: слова остановки, слова самого ответа, числа словами (в тексте они цифрами) и
 * обычные слова клиники. Имён в нём может не оказаться: модель их не знает — это не страшно, см. {@link FINAL_CONF}.
 * <p>
 * «Не надо» стоит в словаре ещё и парой: по словарю модель считает, какие слова ходят вместе, и без пары слышит
 * безударное «не» через раз как «ни» (проверено в браузере) — а «ни надо» остановкой не считается.
 */
export function stopGrammar(answer: string, fillers: readonly string[], numerals: readonly string[]): string[] {
  const own = [...DEVICE_STOPS, ...AFTER_NOT.map((word) => `${NOT} ${word}`), NOT, ...AFTER_NOT]
  const rest = new Set([...cyrillicWords(answer), ...fillers, ...(/\d/.test(answer) ? numerals : [])])
  for (const word of own) rest.delete(word)
  return [...own, ...rest, '[unk]']
}

/** Слово остановки в услышанном: где стоит и что сказано («хватит», «не надо»). */
export type StopWord = { at: number; text: string }

/** Слова остановки среди услышанных, кроме тех, что могли прозвучать в самом ответе. */
export function stopsIn(tokens: readonly string[], said: Said): StopWord[] {
  const found: StopWord[] = []
  tokens.forEach((word, at) => {
    if (STOPS.has(word)) {
      if (!ownEcho(word, said)) found.push({ at, text: word })
      return
    }
    // «Не надо»: в ответе этих двух слов подряд быть не должно («не надо волноваться» — это он сам)
    if (at === 0 || tokens[at - 1] !== NOT || !AFTER_NOT.includes(word)) return
    const own = said.words.some((w, i) => w === word && said.words[i - 1] === NOT)
    if (!own) found.push({ at: at - 1, text: `${NOT} ${word}` })
  })
  return found
}

/**
 * Слушать, пока «Альтрон» говорит, и остановить его по слову. Тот же вид, что у обычных «ушей», — разговору всё равно,
 * какие из них работают.
 */
export function stopEars(options: {
  /** Что произносит «Альтрон» */
  spoken: string
  /** Что из этого уже начало звучать (voice/speaker: said); null — неизвестно, тогда считаем, что всё */
  said?: () => string | null
  /** Сказали слово остановки — замолчать */
  onBarge: () => void
}): Ears {
  let done = false
  let fired = false
  let free = () => {}
  let limit: number | undefined
  // Слово остановки в черновике → таймер, по которому оно сработает, если простоит на месте
  const held = new Map<string, number>()
  let latest: readonly string[] = []
  let settle!: (heard: Heard | null) => void
  const result = new Promise<Heard | null>((resolve) => { settle = resolve })
  let release!: () => void
  const closed = new Promise<void>((resolve) => { release = resolve })

  let saidText: string | null = null
  let saidNow = saidOf(options.spoken)
  const said = (): Said => {
    const now = options.said?.() ?? options.spoken
    if (now !== saidText) {
      saidText = now
      saidNow = saidOf(now)
    }
    return saidNow
  }

  const forget = () => {
    held.forEach((timer) => window.clearTimeout(timer))
    held.clear()
  }
  const close = (heard: Heard | null) => {
    if (done) return
    done = true
    forget()
    window.clearTimeout(limit)
    free()
    free = () => {}
    settle(heard)
    release()
  }
  const fire = (text: string) => {
    if (done) return
    fired = true
    options.onBarge()
    close({ text })
  }

  /** Черновик распознавания: слово остановки должно простоять в нём на своём месте. */
  const partial = (text: string) => {
    if (done) return
    latest = text.split(' ').filter(Boolean)
    const now = new Map(stopsIn(latest, said()).map((s) => [`${s.at} ${s.text}`, s]))
    for (const [key, timer] of held) {
      if (now.has(key)) continue
      window.clearTimeout(timer)
      held.delete(key)
    }
    for (const [key, stop] of now) {
      if (held.has(key)) continue
      held.set(key, window.setTimeout(() => {
        // Сказали подряд («хорошо, спасибо») — берём всё, что успело прозвучать: «спасибо» ещё и прощается
        const rest = stopsIn(latest, said()).filter((s) => s.at >= stop.at).map((s) => s.text)
        fire(rest.length > 0 ? rest.join(' ') : stop.text)
      }, HOLD_MS))
    }
  }

  /** Законченная фраза: верим только словам, в которых модель уверена. */
  const final = (words: ReadonlyArray<{ word: string; conf: number }>) => {
    if (done) return
    // Черновик начинается заново — прежние слова в нём уже не простоят
    forget()
    latest = []
    const sure = new Set(words.map((w, i) => (w.conf >= FINAL_CONF ? i : -1)))
    const stops = stopsIn(words.map((w) => w.word), said()).filter((s) => sure.has(s.text.startsWith(`${NOT} `) ? s.at + 1 : s.at))
    if (stops.length > 0) fire(stops.map((s) => s.text).join(' '))
  }

  void (async () => {
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } })
    } catch {
      deaf = true
      close(null)
      return
    }
    const mute = () => stream.getTracks().forEach((t) => t.stop())
    if (done) return mute()
    free = mute
    try {
      const [model, lists] = await Promise.all([loadModel(), import('./stopWords')])
      if (done) return
      const context = new AudioContext()
      void context.resume()
      const recognizer = new model.KaldiRecognizer(context.sampleRate, JSON.stringify(stopGrammar(options.spoken, lists.STOP_FILLERS, lists.STOP_NUMERALS)))
      recognizer.setWords(true)
      recognizer.on('partialresult', (m) => { if (m.event === 'partialresult') partial(m.result.partial) })
      recognizer.on('result', (m) => { if (m.event === 'result') final(m.result.result ?? []) })
      const source = context.createMediaStreamSource(stream)
      // ScriptProcessor устарел, но есть везде и не требует отдельного файла воркрета — как у вызова по имени
      const processor = context.createScriptProcessor(4096, 1, 1)
      processor.onaudioprocess = (e) => {
        if (!done) recognizer.acceptWaveform(e.inputBuffer)
      }
      source.connect(processor)
      processor.connect(context.destination)
      free = () => {
        processor.onaudioprocess = null
        source.disconnect()
        processor.disconnect()
        recognizer.remove()
        void context.close()
        mute()
      }
      limit = window.setTimeout(() => close(null), MAX_MS)
    } catch {
      // Модель не загрузилась или распознаватель не создался — в этом открытии приложения словом не остановить
      deaf = true
      close(null)
    }
  })()

  return {
    result,
    closed,
    // Ответ отзвучал — останавливать больше нечего
    speechEnded: () => close(null),
    stop: () => close(null),
    cancel: () => close(null),
    barged: () => fired,
  }
}

/** Между тестами: забыть отказы. */
export function resetStopEars(): void {
  deaf = false
}
