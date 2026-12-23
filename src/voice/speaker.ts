import { fetchBlob } from '../api/client'
import { speechChunks } from './speechText'

/**
 * Голос «Альтрона»: произнести ответ. Два способа:
 * — сервер (`POST /api/assist/speak`, если владелец включил озвучку): mp3 играем через Web Audio — звук разрешается одним
 *   нажатием в начале разговора и дальше играет без нажатий (iPhone иначе не даёт), а правилам страницы (CSP) не нужен
 *   `blob:` для медиа;
 * — голос самого устройства (`speechSynthesis`): русский голос, по возможности встроенный, — текст никуда не уходит.
 * Сервер не ответил (нет озвучки, потолок на сутки, сеть) — эта и следующие реплики разговора звучат голосом устройства.
 * <p>
 * Один на приложение: «разбудить» звук нужно прямо в нажатии («Помощь → Альтрон»), а окно чата появляется позже.
 */
export type Speaker = {
  /** Начало разговора: говорит ли сервер. Прежний отказ сервера забываем. */
  begin: (options: { server: boolean }) => void
  /** Произнести. true — прозвучало (или прервали {@link Speaker.stop}); false — говорить нечем: ответ только на экране. */
  speak: (text: string) => Promise<boolean>
  /** Замолчать сейчас же (нажали на кружок, закрыли чат). */
  stop: () => void
  /** Вызвать прямо из обработчика нажатия: браузеры разрешают звук только после действия человека. */
  unlock: () => void
  /** Короткий тихий сигнал «ваша очередь говорить» — чтобы не смотреть на экран. Ждём, пока отзвучит: не записать его. */
  cue: () => Promise<void>
}

type AudioContextClass = typeof AudioContext

function audioContextClass(): AudioContextClass | null {
  if (typeof window === 'undefined') return null
  return window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioContextClass }).webkitAudioContext ?? null
}

/**
 * Русский голос устройства: сначала встроенный (текст не уходит в сеть), потом любой русский. Список ещё пуст —
 * undefined (говорим голосом по умолчанию с языком ru-RU); голоса есть, а русского нет — null.
 */
export function russianVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null | undefined {
  if (voices.length === 0) return undefined
  const ru = voices.filter((v) => v.lang.toLowerCase().replace('_', '-').startsWith('ru'))
  return ru.find((v) => v.localService && v.default) ?? ru.find((v) => v.localService) ?? ru.find((v) => v.default) ?? ru[0] ?? null
}

/** Умеет ли браузер говорить сам (голос устройства). В окне Telegram на Android — нет: там нужна озвучка сервера. */
export function canSpeakHere(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function'
}

const CUE_MS = 240

export function createSpeaker(): Speaker {
  let context: AudioContext | null = null
  let source: AudioBufferSourceNode | null = null
  // Говорит ли сервер в этом разговоре: один отказ — и до конца разговора голос устройства (не ждём отказа каждый раз)
  let server = false
  // Номер текущей реплики: stop() и новая реплика обрывают прежнюю
  let turn = 0
  let finish: (() => void) | null = null
  // Говорит ли сейчас голос устройства: чужую (беззвучную «будящую») реплику не отменяем
  let deviceSpeaking = false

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
    if (source) {
      source.onended = null
      try { source.stop() } catch { /* уже остановлен */ }
      source = null
    }
    if (deviceSpeaking && canSpeakHere()) window.speechSynthesis.cancel()
    deviceSpeaking = false
    finish?.()
    finish = null
  }

  const fromServer = async (text: string, mine: number): Promise<boolean> => {
    const ctx = audio()
    if (!ctx) throw new Error('no audio')
    const blob = await fetchBlob('/api/assist/speak', { text })
    const sound = await ctx.decodeAudioData(await blob.arrayBuffer())
    if (mine !== turn) return true
    if (ctx.state === 'suspended') await ctx.resume().catch(() => {})
    await new Promise<void>((resolve) => {
      const node = ctx.createBufferSource()
      node.buffer = sound
      node.connect(ctx.destination)
      node.onended = () => {
        if (source === node) source = null
        resolve()
      }
      source = node
      finish = resolve
      node.start()
    })
    return true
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
        u.rate = 1.05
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
      if (server) {
        try {
          return await fromServer(text, mine)
        } catch {
          server = false
          if (mine !== turn) return true
        }
      }
      try {
        return await fromDevice(text, mine)
      } catch {
        return false
      } finally {
        if (mine === turn) finish = null
      }
    },
    stop: stopNow,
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
