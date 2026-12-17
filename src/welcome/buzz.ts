/**
 * Звук бормашины для заставки (владелец 2026-11-30: «давай со звуком попробуем», затем «звук не похож на реальный»):
 * синтез Web Audio, без файлов — свист турбины, шипение воздуха и скрежет по зубу (playBuzz). Телефоны дают звук только после касания экрана: AudioContext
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
export function unlockSound(): () => void {
  const onTouch = () => {
    const c = context()
    if (c?.state === 'suspended') void c.resume().catch(() => undefined)
    document.removeEventListener('pointerdown', onTouch, true)
  }
  document.addEventListener('pointerdown', onTouch, true)
  return () => document.removeEventListener('pointerdown', onTouch, true)
}

/** Белый шум (общий буфер на 1 с) — шипение воздуха турбины и скрежет по зубу. */
let noiseBuffer: AudioBuffer | null = null
function noise(c: AudioContext): AudioBufferSourceNode {
  if (!noiseBuffer || noiseBuffer.sampleRate !== c.sampleRate) {
    noiseBuffer = c.createBuffer(1, c.sampleRate, c.sampleRate)
    const data = noiseBuffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  const src = c.createBufferSource()
  src.buffer = noiseBuffer
  src.loop = true
  return src
}

/**
 * Сыграть бормашину (мс). Звук не разрешён — молча ничего. Как у настоящей турбинной бормашины: тонкий свист
 * раскручивается за 0,18 с до ~5 кГц (+ обертон), сверху шипит воздух; посередине бор касается зуба — тон
 * проседает и слышен скрежет; в конце турбина сбегает вниз. Громкость низкая: высокий звук слышен и так.
 */
export function playBuzz(ms = 800): void {
  if (splashSound()) play(ms, 1)
}

/**
 * Свой звук уведомления Tish (бэклог 2026-12-14, владелец: «вжж как бор-машина»): та же бормашина, но короче и тише —
 * в открытом приложении, когда в колокольчике новое (запись, заявка, вопрос пациента). Пуш на телефоне звучит звуком
 * телефона — его сайт не меняет. Выключатель — «Настройки → Оформление → Звук уведомлений» (только этот браузер).
 */
const NOTICE_KEY = 'tish.notice.sound'

export function noticeSound(): boolean {
  try {
    return localStorage.getItem(NOTICE_KEY) !== '0'
  } catch {
    return true
  }
}

export function setNoticeSound(on: boolean): void {
  try {
    localStorage.setItem(NOTICE_KEY, on ? '1' : '0')
  } catch {
    // хранилище закрыто — останется по умолчанию
  }
}

/** «Вжж» уведомления: 0,6 с, громкость чуть больше половины заставки — не пугать пациентов в кабинете. */
export function playNotice(): void {
  if (noticeSound()) play(600, 0.55)
}

function play(ms: number, volume: number): void {
  const c = context()
  if (!c) return
  const go = () => {
    if (c.state !== 'running') return
    const t = c.currentTime
    const dur = Math.max(0.5, ms / 1000)
    const end = t + dur
    const touch = t + dur * 0.35 // бор коснулся зуба
    const lift = t + dur * 0.75 // отпустил

    const out = c.createGain()
    out.gain.setValueAtTime(0, t)
    out.gain.linearRampToValueAtTime(volume, t + 0.05)
    out.gain.setValueAtTime(volume, end - 0.18)
    out.gain.linearRampToValueAtTime(0, end)
    out.connect(c.destination)

    // Свист турбины: частота — раскрутка, просадка под нагрузкой, сбег в конце; дрожь ±35 Гц (LFO 7 Гц)
    const whine = c.createOscillator()
    whine.type = 'sine'
    const f = whine.frequency
    f.setValueAtTime(900, t)
    f.exponentialRampToValueAtTime(5200, t + 0.18)
    f.setValueAtTime(5200, touch)
    f.exponentialRampToValueAtTime(4300, touch + 0.06)
    f.setValueAtTime(4300, lift)
    f.exponentialRampToValueAtTime(5200, lift + 0.06)
    f.setValueAtTime(5200, end - 0.18)
    f.exponentialRampToValueAtTime(2200, end)
    const over = c.createOscillator()
    over.type = 'triangle'
    const wobble = c.createOscillator()
    wobble.frequency.value = 7
    const wobbleDepth = c.createGain()
    wobbleDepth.gain.value = 35
    wobble.connect(wobbleDepth).connect(whine.frequency)
    // Обертон — та же кривая вдвое ниже (гудение корпуса)
    over.frequency.setValueAtTime(450, t)
    over.frequency.exponentialRampToValueAtTime(2600, t + 0.18)
    over.frequency.setValueAtTime(2600, touch)
    over.frequency.exponentialRampToValueAtTime(2150, touch + 0.06)
    over.frequency.setValueAtTime(2150, lift)
    over.frequency.exponentialRampToValueAtTime(2600, lift + 0.06)
    over.frequency.setValueAtTime(2600, end - 0.18)
    over.frequency.exponentialRampToValueAtTime(1100, end)
    const whineGain = c.createGain()
    whineGain.gain.value = 0.1
    const overGain = c.createGain()
    overGain.gain.value = 0.035
    whine.connect(whineGain).connect(out)
    over.connect(overGain).connect(out)

    // Воздух: шум в полосе ~7 кГц, тихо и всё время
    const air = noise(c)
    const airBand = c.createBiquadFilter()
    airBand.type = 'bandpass'
    airBand.frequency.value = 7000
    airBand.Q.value = 0.8
    const airGain = c.createGain()
    airGain.gain.value = 0.05
    air.connect(airBand).connect(airGain).connect(out)

    // Скрежет по зубу: шум ~2,8 кГц, рваный (громкость дёргается 55 раз в секунду), только пока бор касается
    const grind = noise(c)
    const grindBand = c.createBiquadFilter()
    grindBand.type = 'bandpass'
    grindBand.frequency.value = 2800
    grindBand.Q.value = 1.6
    const grindGain = c.createGain()
    grindGain.gain.setValueAtTime(0, t)
    grindGain.gain.setValueAtTime(0, touch)
    grindGain.gain.linearRampToValueAtTime(0.1, touch + 0.04)
    grindGain.gain.setValueAtTime(0.1, lift)
    grindGain.gain.linearRampToValueAtTime(0, lift + 0.04)
    // Рваность — отдельным узлом после огибающей: вне касания огибающая 0, и дёрганье не слышно
    const rattleAmp = c.createGain()
    rattleAmp.gain.value = 0.6
    const rattle = c.createOscillator()
    rattle.type = 'square'
    rattle.frequency.value = 55
    const rattleDepth = c.createGain()
    rattleDepth.gain.value = 0.4
    rattle.connect(rattleDepth).connect(rattleAmp.gain)
    grind.connect(grindBand).connect(grindGain).connect(rattleAmp).connect(out)

    for (const node of [whine, over, wobble, air, grind, rattle]) {
      node.start(t)
      node.stop(end)
    }
  }
  if (c.state === 'suspended') void c.resume().then(go, () => undefined)
  else go()
}
