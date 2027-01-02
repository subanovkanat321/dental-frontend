import { fetchBlob } from '../api/client'
import { serverChunks, speechChunks } from './speechText'

/**
 * Голос «Альтрона»: произнести ответ. Два способа:
 * — сервер (`POST /api/assist/speak`, если владелец включил озвучку): mp3 играем через Web Audio — звук разрешается одним
 *   нажатием в начале разговора и дальше играет без нажатий (iPhone иначе не даёт), а правилам страницы (CSP) не нужен
 *   `blob:` для медиа. Звук просим по кускам ({@link serverChunks}): пока звучит один, готовится следующий — первое
 *   слово слышно через долю секунды, а не когда сервер озвучит весь ответ;
 * — голос самого устройства (`speechSynthesis`): русский голос, по возможности встроенный, — текст никуда не уходит.
 *   Какой именно — {@link russianVoice}: из встроенных выбираем лучший и мужской (владелец 2026-12-23: «серьёзный
 *   грамотный голос»), читаем без спешки.
 * Сервер не ответил (нет озвучки, потолок на сутки, сеть, не уложился в срок) — голосом устройства звучит только эта
 * реплика (или её остаток, если начало уже прозвучало); следующая снова просит сервер: из-за одной заминки весь разговор
 * шёл чужим и более тихим голосом (владелец, 2026-12-25: «периодически меняется звук на системный»). Поэтому быстрый
 * отказ (сервер занят, сеть моргнула) сначала повторяем ({@link RETRY_PAUSE_MS}), а после отказов подряд
 * ({@link SERVER_FAILS_MAX}) сервер не ждём только {@link SERVER_REST_MS} — потом пробуем снова, уже с коротким сроком.
 * Громкость ответа ({@link Speaker.level}) — для шара на экране «Альтрона»: он движется вместе с голосом.
 * <p>
 * Один на приложение: «разбудить» звук нужно прямо в нажатии («Помощь → Альтрон»), а окно чата появляется позже.
 */
export type Speaker = {
  /**
   * Начало разговора: говорит ли сервер. Прежний отказ сервера забываем. `warm` — фраза, с которой разговор начинается
   * («Слушаю.»): её звук просим сразу и держим в памяти — в следующих разговорах она звучит без ожидания. Сам запрос
   * уходит в начале каждого разговора: по нему сервер озвучки заранее «разогревает» голос, простоявший без дела.
   */
  begin: (options: { server: boolean; warm?: string }) => void
  /** Произнести. true — прозвучало (или прервали {@link Speaker.stop}); false — говорить нечем: ответ только на экране. */
  speak: (text: string) => Promise<boolean>
  /** Замолчать сейчас же (нажали на кружок, закрыли чат). */
  stop: () => void
  /** Вызвать прямо из обработчика нажатия: браузеры разрешают звук только после действия человека. */
  unlock: () => void
  /** Короткий тихий сигнал «ваша очередь говорить» — чтобы не смотреть на экран. Ждём, пока отзвучит: не записать его. */
  cue: () => Promise<void>
  /**
   * Громкость ответа прямо сейчас, 0…1 — шар «Альтрона» движется с голосом. Звук сервера меряем по-настоящему (в тишине
   * между его кусками — 0); у голоса устройства звук нам не виден — null (шар тогда движется по словам:
   * {@link Speaker.words}).
   */
  level: () => number | null
  /** Сколько слов голос устройства уже произнёс в этом разговоре — шар отмечает каждое лёгким толчком. */
  words: () => number
  /**
   * Приготовить звук короткой реплики заранее («Секунду.», «Хорошо.») и держать в памяти — такая реплика звучит сразу,
   * без ожидания сервера. За вызов — одна, первая из списка, которой в памяти ещё нет: зовут в начале каждой реплики
   * человека, пока сервер озвучки свободен. Голосу устройства это не нужно.
   */
  keep: (phrases: string[]) => void
  /**
   * Приглушить ответ (true) или вернуть громкость (false): человек что-то сказал поверх ответа, но ещё не ясно,
   * перебивает ли, — живой собеседник в такой момент говорит тише (voice/ears.ts).
   */
  duck: (on: boolean) => void
  /** «Громче» (1) или «тише» (−1) — на шаг, до конца работы приложения. false — дальше некуда. */
  louder: (step: 1 | -1) => boolean
  /** «Быстрее» (1) или «медленнее» (−1) — на шаг. false — дальше некуда. */
  faster: (step: 1 | -1) => boolean
  /**
   * Сейчас говорит голос устройства, а не сервер. Его звук идёт мимо браузера, и из микрофона браузер его не вычитает —
   * слушать поверх такого ответа нельзя (voice/ears.ts).
   */
  byDevice: () => boolean
  /**
   * Что из реплики уже начало звучать голосом сервера: её куски от первого до нынешнего. До остальных слов он ещё не
   * дошёл — эхом в микрофоне они быть не могут: «дальше» посреди ответа сказал человек, хотя ответ и кончается вопросом
   * «Читать дальше?» (voice/ears.ts). null — сервер сейчас не говорит или ещё не начал.
   */
  said: () => string | null
}

/** Громкость ответа по просьбе человека: середина — как есть. Выше единицы звук идёт через ограничитель. */
export const VOLUME_STEPS = [0.4, 0.65, 1, 1.5, 2]
/**
 * Темп ответа по просьбе: середина — как есть. Шаги небольшие: звук сервера ускоряем самим проигрыванием, тон при этом
 * чуть меняется, и на большом шаге голос стал бы чужим.
 */
export const PACE_STEPS = [0.86, 0.93, 1, 1.07, 1.14]
/** Во сколько раз тише звучит ответ, пока человек говорит поверх него. */
const DUCK = 0.3

type AudioContextClass = typeof AudioContext

function audioContextClass(): AudioContextClass | null {
  if (typeof window === 'undefined') return null
  return window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioContextClass }).webkitAudioContext ?? null
}

/**
 * Мужские русские голоса устройств: Apple — Yuri, Windows — Pavel, Edge — Dmitry, Android (Google) — варианты «rud» и
 * «ruf» в адресе голоса; остальное — по слову «мужской».
 */
const MALE = /\b(yuri|pavel|dmitr[iy]|maxim|aleksandr|alexander|male)\b|юрий|павел|дмитрий|максим|александр|мужск|ru-ru-x-ru[df]\b/i
/** Улучшенные голоса: их ставят в настройках устройства, звучат заметно живее обычных. */
const BETTER = /enhanced|premium|natural|neural|улучшен|премиум/i

/** Мужской ли голос — по имени и адресу голоса (у Android имя одно на все варианты, вариант виден только в адресе). */
export function isMaleVoice(v: Pick<SpeechSynthesisVoice, 'name' | 'voiceURI'>): boolean {
  return MALE.test(v.name) || MALE.test(v.voiceURI ?? '')
}

/**
 * Насколько голос подходит «Альтрону»: главное — встроенный (текст не уходит в сеть), затем мужской (владелец
 * 2026-12-23: «серьёзный голос»), затем улучшенное качество, при прочих равных — тот, что устройство считает основным.
 */
export function voiceScore(v: SpeechSynthesisVoice): number {
  return (v.localService ? 100 : 0) + (isMaleVoice(v) ? 30 : 0) + (BETTER.test(v.name) ? 20 : 0) + (v.default ? 5 : 0)
}

/**
 * Русский голос устройства — лучший по {@link voiceScore}. Список ещё пуст — undefined (говорим голосом по умолчанию
 * с языком ru-RU); голоса есть, а русского нет — null.
 */
export function russianVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null | undefined {
  if (voices.length === 0) return undefined
  const ru = voices.filter((v) => v.lang.toLowerCase().replace('_', '-').startsWith('ru'))
  // sort устойчив: при равных очках — в порядке устройства
  return [...ru].sort((a, b) => voiceScore(b) - voiceScore(a))[0] ?? null
}

/** Темп голоса устройства: ровно, без спешки — серьёзный тон важнее скорости. */
export const DEVICE_RATE = 1

/**
 * Тон голоса устройства (1 — как есть): чуть ниже обычного — спокойнее и серьёзнее. Мужской голос опускаем едва заметно;
 * если мужского на устройстве нет (iPhone без загруженных голосов говорит «Миленой») — заметнее, чтобы не звучал звонко.
 * Ниже 0,8 голос начинает «плыть», поэтому дальше не идём.
 */
export function voicePitch(voice: SpeechSynthesisVoice | undefined): number {
  return voice && isMaleVoice(voice) ? 0.92 : 0.84
}

/** Умеет ли браузер говорить сам (голос устройства). В окне Telegram на Android — нет: там нужна озвучка сервера. */
export function canSpeakHere(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function'
}

const CUE_MS = 240

/**
 * Сколько ждём от сервера звук первого куска ответа. Кусок короткий и готовится за доли секунды, а ждём его в тишине:
 * шесть секунд молчания — уже предел. Не дождались — запрос отменяем, ответ читает голос устройства.
 */
export const FIRST_CHUNK_TIMEOUT_MS = 6000
/**
 * Сколько ждём звук следующих кусков. Они длиннее (секунды синтеза), зато готовятся, пока звучит предыдущий кусок, —
 * человек этого ожидания обычно не слышит, поэтому срок больше.
 */
export const NEXT_CHUNK_TIMEOUT_MS = 12_000
/** Пауза перед повторной просьбой после быстрого отказа: занятому серверу нужна доля секунды. */
export const RETRY_PAUSE_MS = 350
/** Повторяем, только если на повтор остаётся хотя бы столько времени из срока куска: иначе тишина затянулась бы. */
const RETRY_MIN_LEFT_MS = 800
/** Сколько отказов сервера подряд терпим, прежде чем на время перестать просить у него звук… */
const SERVER_FAILS_MAX = 2
/** …и на сколько: заминка сервера (перезапуск, занят резервной копией) не должна оставлять без его голоса весь разговор. */
export const SERVER_REST_MS = 20_000
/** Срок первого куска, когда пробуем сервер после отказов: если он всё ещё молчит, тишина перед ответом будет короткой. */
export const PROBE_TIMEOUT_MS = 2500

/** Сервер не уложился в срок куска — запрос отменили мы сами. */
class Late extends Error {}

export function createSpeaker(): Speaker {
  let context: AudioContext | null = null
  let source: AudioBufferSourceNode | null = null
  // Говорит ли сервер в этом разговоре (после отказов подряд — пауза: restUntil)
  let server = false
  // Номер текущей реплики: stop() и новая реплика обрывают прежнюю
  let turn = 0
  let finish: (() => void) | null = null
  // Идущий запрос звука к серверу (больше одного не бывает): stop() и новая реплика его отменяют — синтезатору незачем
  // готовить то, что уже не прозвучит
  let request: AbortController | null = null
  // Идёт ли ответ голосом сервера: с первого звука до конца последнего куска, включая тишину между кусками
  let serverSpeaking = false
  // Куски этой реплики, которые уже начали звучать, одной строкой
  let saidSoFar: string | null = null
  // Сколько реплик подряд сервер не смог озвучить (до конца): считаем для устройств без своего голоса
  let serverFails = 0
  // До какого времени сервер не спрашиваем (после отказов подряд)
  let restUntil = 0
  // Готовый звук фразы, с которой начинается разговор (обещание — пока запрос ещё идёт; null — не получился)
  const kept = new Map<string, Promise<AudioBuffer | null>>()
  // Говорит ли сейчас голос устройства: чужую (беззвучную «будящую») реплику не отменяем
  let deviceSpeaking = false
  // Громкость звука сервера — для шара: анализатор стоит между источником и динамиком
  let meter: AnalyserNode | null = null
  let samples: Uint8Array<ArrayBuffer> | null = null
  // Слова, произнесённые голосом устройства (его звук нам не виден)
  let spokenWords = 0
  // Громкость и темп по просьбе человека («громче», «помедленнее»): номер шага
  let volume = VOLUME_STEPS.indexOf(1)
  let pace = PACE_STEPS.indexOf(1)
  // Приглушён ли ответ сейчас
  let ducked = false
  // Усилитель между анализатором и динамиком и ограничитель для громкости выше единицы
  let gain: GainNode | null = null
  let limiter: DynamicsCompressorNode | null = null
  let wired: AudioNode | null = null

  /** Громкость на усилителе — сразу или плавно (приглушение: резкий скачок слышен как щелчок). */
  const applyVolume = (smooth = false) => {
    const ctx = context
    if (!ctx || !gain) return
    const level = VOLUME_STEPS[volume]! * (ducked ? DUCK : 1)
    try {
      // Усиление выше единицы без ограничителя хрипит на громких слогах — такой звук ведём через него
      const through = level > 1 && limiter ? limiter : ctx.destination
      if (wired !== through) {
        gain.disconnect()
        gain.connect(through)
        wired = through
      }
      const now = ctx.currentTime
      if (smooth) {
        gain.gain.setTargetAtTime(level, now, 0.04)
        return
      }
      gain.gain.value = level
      // Плавное приглушение могло ещё идти: в Safari оно «перетягивает» значение, выставленное напрямую, — отменяем его
      // и ставим громкость в расписание звука
      gain.gain.cancelScheduledValues(now)
      gain.gain.setValueAtTime(level, now)
    } catch { /* старый браузер — остаётся прежняя громкость */ }
  }

  const audio = (): AudioContext | null => {
    const Context = audioContextClass()
    if (!Context) return null
    try {
      context ??= new Context()
      return context
    } catch {
      return null
    }
  }

  const stopNow = () => {
    turn++
    request?.abort()
    request = null
    if (source) {
      source.onended = null
      try { source.stop() } catch { /* уже остановлен */ }
      source = null
    }
    serverSpeaking = false
    saidSoFar = null
    if (deviceSpeaking && canSpeakHere()) window.speechSynthesis.cancel()
    deviceSpeaking = false
    finish?.()
    finish = null
    // Приглушали, пока человек говорил поверх ответа, — следующая реплика звучит в полный голос
    if (ducked) {
      ducked = false
      applyVolume()
    }
  }

  /**
   * Звук одного куска от сервера. Дольше {@code timeoutMs} ответа не ждём: запрос отменяется, и это — отказ ({@link Late}).
   *
   * @param tracked запрос реплики: его отменяют stop() и новая реплика. Запрос «про запас» (фраза начала разговора) —
   * сам по себе
   */
  const load = async (ctx: AudioContext, chunk: string, timeoutMs: number, tracked = true): Promise<AudioBuffer> => {
    const control = new AbortController()
    if (tracked) request = control
    let late = false
    // Свой таймер, а не AbortSignal.timeout: его нет в Safari до 16. Без причины в abort(): тогда запрос падает с
    // AbortError, и клиент (api/client.ts) не принимает отмену за «сервер не отвечает»
    const timer = window.setTimeout(() => {
      late = true
      control.abort()
    }, timeoutMs)
    let blob: Blob
    try {
      blob = await fetchBlob('/api/assist/speak', { text: chunk }, control.signal)
    } catch (e) {
      throw late ? new Late() : e
    } finally {
      window.clearTimeout(timer)
      if (request === control) request = null
    }
    return ctx.decodeAudioData(await blob.arrayBuffer())
  }

  /**
   * То же, но быстрый отказ (сервер занят, сеть моргнула) — не повод менять голос: просим ещё раз, один, в пределах того же
   * срока. Не уложился в срок или реплику уже прервали — не повторяем.
   *
   * @param mine номер реплики; null — запрос «про запас», его не прерывают
   */
  const patient = async (ctx: AudioContext, chunk: string, timeoutMs: number, mine: number | null): Promise<AudioBuffer> => {
    const started = Date.now()
    try {
      return await load(ctx, chunk, timeoutMs, mine !== null)
    } catch (e) {
      const left = timeoutMs - (Date.now() - started) - RETRY_PAUSE_MS
      if (e instanceof Late || (mine !== null && mine !== turn) || left < RETRY_MIN_LEFT_MS) throw e
      await new Promise((resolve) => window.setTimeout(resolve, RETRY_PAUSE_MS))
      if (mine !== null && mine !== turn) throw e
      return load(ctx, chunk, left, mine !== null)
    }
  }

  /** Проиграть кусок; обещание — когда он отзвучал или его оборвали (stop, новая реплика). */
  const play = (ctx: AudioContext, sound: AudioBuffer): Promise<void> => {
    const node = ctx.createBufferSource()
    node.buffer = sound
    // «Помедленнее», «побыстрее»: темп — самим проигрыванием
    try { node.playbackRate.value = PACE_STEPS[pace]! } catch { /* нет такого свойства — обычный темп */ }
    // Звук идёт так: источник → анализатор (громкость для шара) → усилитель (громкость по просьбе, приглушение) →
    // динамик. Анализатора может не быть (старый браузер, тест) — тогда напрямую, а шар движется сам
    try {
      if (!meter) {
        meter = ctx.createAnalyser()
        meter.fftSize = 256
        try {
          gain = ctx.createGain()
          meter.connect(gain)
          try {
            limiter = ctx.createDynamicsCompressor()
            limiter.threshold.value = -3
            limiter.knee.value = 0
            limiter.ratio.value = 20
            limiter.attack.value = 0.003
            limiter.release.value = 0.1
            limiter.connect(ctx.destination)
          } catch {
            limiter = null
          }
          wired = null
          applyVolume()
        } catch {
          // Усилителя нет — звук идёт как есть: «громче» и «тише» на таком устройстве не работают
          gain = null
          meter.connect(ctx.destination)
        }
      }
      node.connect(meter)
    } catch {
      meter = null
      gain = null
      node.connect(ctx.destination)
    }
    const ended = new Promise<void>((resolve) => {
      node.onended = () => {
        if (source === node) source = null
        resolve()
      }
      finish = resolve
    })
    node.start()
    source = node
    return ended
  }

  /**
   * Ответ голосом сервера — по кускам. Запросы идут по одному и не дальше чем на кусок вперёд: пока кусок звучит,
   * готовится следующий, а после «стоп» сервер не озвучивает то, что уже не прозвучит. Куски играем встык, без своих
   * пауз: паузы между фразами есть в самом звуке.
   *
   * @return null — ответ прозвучал (или его прервали); текст — остаток, который сервер не отдал: его дочитает голос
   * устройства. Не получился первый же кусок — исключение: голос устройства читает ответ целиком
   */
  const fromServer = async (text: string, mine: number, patience: number): Promise<string | null> => {
    const ctx = audio()
    if (!ctx) throw new Error('no audio')
    const chunks = serverChunks(text)
    const first = chunks[0]
    if (first === undefined) return null
    // Фраза начала разговора уже в памяти (или её запрос идёт с самого нажатия) — второй раз не просим
    const ready = chunks.length === 1 ? await kept.get(first) : null
    let sound = ready ?? await patient(ctx, first, patience, mine)
    if (mine !== turn) return null
    if (ctx.state === 'suspended') await ctx.resume().catch(() => {})
    // Пока «будили» звук, разговор могли прервать — играть уже нечего
    if (mine !== turn) return null
    try {
      for (let i = 0; ; i++) {
        const ended = play(ctx, sound)
        serverSpeaking = true
        saidSoFar = chunks.slice(0, i + 1).join(' ')
        // Следующий кусок просим, только когда заиграл этот. Отказ не бросаем, а запоминаем (null): узнаем о нём, когда
        // этот кусок отзвучит
        const after = chunks[i + 1]
        const next = after === undefined ? null : patient(ctx, after, NEXT_CHUNK_TIMEOUT_MS, mine).catch(() => null)
        await ended
        if (mine !== turn || !next) return null
        const loaded = await next
        if (mine !== turn) return null
        // Очередной кусок не получился: начало уже прозвучало — остальное дочитает голос устройства, без повтора
        if (!loaded) return chunks.slice(i + 1).join(' ')
        sound = loaded
      }
    } finally {
      if (mine === turn) serverSpeaking = false
    }
  }

  const fromDevice = async (text: string, mine: number): Promise<boolean> => {
    if (!canSpeakHere()) return false
    const synth = window.speechSynthesis
    const voice = russianVoice(synth.getVoices())
    // Голоса есть, но русского среди них нет — чужой голос прочитает кириллицу тарабарщиной: лучше промолчать
    if (voice === null) return false
    let spoke = false
    deviceSpeaking = true
    for (const chunk of speechChunks(text)) {
      if (mine !== turn) return true
      const ok = await new Promise<boolean>((resolve) => {
        const u = new window.SpeechSynthesisUtterance(chunk)
        u.lang = 'ru-RU'
        if (voice) u.voice = voice
        u.rate = DEVICE_RATE * PACE_STEPS[pace]!
        // Громче своего обычного голос устройства не умеет — только тише
        u.volume = Math.min(1, VOLUME_STEPS[volume]!)
        u.pitch = voicePitch(voice)
        u.onboundary = () => { spokenWords++ }
        // Chrome иногда не присылает onend — не ждём дольше, чем фраза может звучать
        const guard = window.setTimeout(() => resolve(true), 4000 + chunk.length * 130)
        const done = (result: boolean) => {
          window.clearTimeout(guard)
          resolve(result)
        }
        u.onend = () => done(true)
        // interrupted / canceled — нас прервали сами (stop); остальное — голос не сработал
        u.onerror = (e) => done(e.error === 'interrupted' || e.error === 'canceled')
        finish = () => done(true)
        synth.speak(u)
      })
      if (!ok) {
        if (mine === turn) deviceSpeaking = false
        return spoke
      }
      spoke = true
    }
    if (mine === turn) deviceSpeaking = false
    return true
  }

  return {
    begin(options) {
      server = options.server && audioContextClass() != null
      serverFails = 0
      restUntil = 0
      const phrase = options.warm?.trim()
      const ctx = server && phrase ? audio() : null
      if (ctx && phrase) {
        const fresh = patient(ctx, phrase, FIRST_CHUNK_TIMEOUT_MS, null).catch(() => null)
        const had = kept.get(phrase)
        // Звук уже в памяти — он и остаётся (запрос ушёл только «разбудить» сервер); прошлый раз не получился — берём новый
        kept.set(phrase, had ? had.then((sound) => sound ?? fresh) : fresh)
      }
    },
    unlock() {
      const ctx = audio()
      if (ctx?.state === 'suspended') void ctx.resume().catch(() => {})
      // Беззвучная реплика прямо в нажатии «будит» голос устройства на iPhone: дальше он говорит и без нажатий
      // (запасной голос, когда сервер не ответил, и «Слушаю» при запуске из меню «Помощь»)
      if (canSpeakHere() && !window.speechSynthesis.speaking) {
        try {
          const wake = new window.SpeechSynthesisUtterance(' ')
          wake.volume = 0
          window.speechSynthesis.speak(wake)
        } catch { /* не поддерживается — не страшно */ }
      }
    },
    cue() {
      const ctx = context
      if (!ctx || ctx.state !== 'running') return Promise.resolve()
      try {
        // Два коротких тона вверх, тихо: «говорите»
        const now = ctx.currentTime
        const gain = ctx.createGain()
        gain.connect(ctx.destination)
        gain.gain.setValueAtTime(0.0001, now)
        gain.gain.exponentialRampToValueAtTime(0.05, now + 0.02)
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22)
        const tone = ctx.createOscillator()
        tone.type = 'sine'
        tone.frequency.setValueAtTime(660, now)
        tone.frequency.setValueAtTime(880, now + 0.1)
        tone.connect(gain)
        tone.start(now)
        tone.stop(now + CUE_MS / 1000)
      } catch {
        return Promise.resolve()
      }
      return new Promise((resolve) => window.setTimeout(resolve, CUE_MS))
    },
    async speak(text) {
      stopNow()
      const mine = turn
      if (!text.trim()) return true
      // Что читать голосом устройства: весь ответ или только остаток, который не отдал сервер
      let rest = text
      // Начало уже прозвучало голосом сервера — ответ человек слышал, даже если остаток прочитать нечем
      let heard = false
      if (server && Date.now() >= restUntil) {
        try {
          // После отказов подряд сервер пробуем с коротким сроком: молчит по-прежнему — тишина перед ответом недолгая
          const left = await fromServer(text, mine, serverFails >= SERVER_FAILS_MAX ? PROBE_TIMEOUT_MS : FIRST_CHUNK_TIMEOUT_MS)
          if (left === null) {
            // Ответ прозвучал целиком (а не оборван на полуслове) — сервер в порядке
            if (mine === turn) serverFails = 0
            return true
          }
          rest = left
          heard = true
        } catch {
          // Не получился первый же кусок — голос устройства читает весь ответ
        }
        // Прервали (stop, новая реплика): запрос отменили мы сами — это не отказ сервера
        if (mine !== turn) return true
        // Один сбой (сеть моргнула, сервер занят) не должен менять голос на весь разговор. Отказы подряд — сервер не
        // спрашиваем: ждать каждый ответ в тишине незачем. Но недолго: заминка пройдёт — голос сервера вернётся сам
        serverFails++
        if (serverFails >= SERVER_FAILS_MAX) restUntil = Date.now() + SERVER_REST_MS
      }
      try {
        return (await fromDevice(rest, mine)) || heard
      } catch {
        return heard
      } finally {
        if (mine === turn) finish = null
      }
    },
    stop: stopNow,
    keep(phrases) {
      const ctx = server ? audio() : null
      if (!ctx) return
      // Одна за вызов: реплики «про запас» не должны стоять в очереди сервера озвучки перед самим ответом
      const phrase = phrases.find((p) => p.trim() && !kept.has(p))
      if (!phrase) return
      const loading = patient(ctx, phrase, NEXT_CHUNK_TIMEOUT_MS, null).catch(() => null)
      kept.set(phrase, loading)
      // Не получилось — в памяти не держим: в другой раз попросим снова
      void loading.then((sound) => {
        if (!sound && kept.get(phrase) === loading) kept.delete(phrase)
      })
    },
    duck(on) {
      if (ducked === on) return
      ducked = on
      applyVolume(true)
    },
    louder(step) {
      const next = volume + step
      if (next < 0 || next >= VOLUME_STEPS.length) return false
      // Громче своего обычного умеет только голос сервера: его звук идёт через усилитель
      if (step > 0 && VOLUME_STEPS[next]! > 1 && !server) return false
      volume = next
      applyVolume()
      return true
    },
    faster(step) {
      const next = pace + step
      if (next < 0 || next >= PACE_STEPS.length) return false
      pace = next
      return true
    },
    byDevice: () => deviceSpeaking,
    said: () => saidSoFar,
    level() {
      // Говорит не сервер (голос устройства, тишина) или мерить нечем — шар движется сам
      if (!serverSpeaking || !meter) return null
      // Между кусками (прежний отзвучал, следующий ещё готовится) — тишина, а не «мерить нечем»: иначе шар на это время
      // перешёл бы на придуманное движение и «говорил» в тишине
      if (!source) return 0
      samples ??= new Uint8Array(meter.fftSize)
      meter.getByteTimeDomainData(samples)
      // Среднеквадратичное отклонение от тишины (128): речь даёт 0,05–0,3 — растягиваем до 0…1
      let sum = 0
      for (const v of samples) sum += ((v - 128) / 128) ** 2
      return Math.min(1, Math.sqrt(sum / samples.length) * 4)
    },
    words: () => spokenWords,
  }
}

let shared: Speaker | null = null

/** Голос приложения — один на всё: его «будят» нажатием, а говорит он уже из окна чата. */
export function appSpeaker(): Speaker {
  shared ??= createSpeaker()
  return shared
}

/** Замолчать и забыть звуковой контекст — между тестами (в приложении голос живёт, пока открыта вкладка). */
export function resetAppSpeaker(): void {
  shared?.stop()
  shared = null
}
