/**
 * Звук «ззз» бормашины для заставки (владелец 2026-11-30: «давай со звуком попробуем»): синтез Web Audio, без файлов —
 * пила ~190 Гц, дрожь 34 Гц, полоса 1,2 кГц, мягкие края. Телефоны дают звук только после касания экрана: AudioContext
 * будим при первом касании (unlockSound) — тогда «ззз» звучит при возврате в приложение; при самом первом открытии
 * телефон может промолчать, это нормально. Выключатель — «Я → Оформление → Звук заставки» (только этот браузер).
 */
const KEY = 'tish.splash.sound'
let ctx: AudioContext | null = null

export function splashSound(): boolean {
  try {
    return localStorage.getItem(KEY) !== '0'
  } catch {
    return true
  }
}

export function setSplashSound(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? '1' : '0')
  } catch {
    // хранилище закрыто — останется по умолчанию
  }
}

function context(): AudioContext | null {
  if (ctx) return ctx
  const Ctor = typeof window === 'undefined' ? undefined
    : window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  try {
    ctx = new Ctor()
  } catch {
    return null
  }
  return ctx
}

/** Первое касание экрана — разрешение на звук: будим AudioContext заранее, чтобы следующая заставка прозвучала. */
export function unlockSound(): void {
  const onTouch = () => {
    const c = context()
    if (c?.state === 'suspended') void c.resume().catch(() => undefined)
    document.removeEventListener('pointerdown', onTouch, true)
  }
  document.addEventListener('pointerdown', onTouch, true)
}

/** Сыграть «ззз» (мс). Звук не разрешён — молча ничего. */
export function playBuzz(ms = 800): void {
  if (!splashSound()) return
  const c = context()
  if (!c) return
  const go = () => {
    if (c.state !== 'running') return
    const t = c.currentTime
    const end = t + ms / 1000
    const osc = c.createOscillator()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(185, t)
    osc.frequency.linearRampToValueAtTime(205, end)
    const band = c.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = 1200
    band.Q.value = 0.9
    const gain = c.createGain()
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(0.12, t + 0.06)
    gain.gain.setValueAtTime(0.12, end - 0.12)
    gain.gain.linearRampToValueAtTime(0, end)
    // Дрожь «жжж»: громкость пульсирует 34 раза в секунду
    const lfo = c.createOscillator()
    lfo.frequency.value = 34
    const depth = c.createGain()
    depth.gain.value = 0.05
    lfo.connect(depth).connect(gain.gain)
    osc.connect(band).connect(gain).connect(c.destination)
    osc.start(t); lfo.start(t)
    osc.stop(end); lfo.stop(end)
  }
  if (c.state === 'suspended') void c.resume().then(go, () => undefined)
  else go()
}
