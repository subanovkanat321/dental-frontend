/** Кадр камеры ужимаем: QR читается и так, а телефон не греется. */
const FRAME = 640
const EVERY_MS = 150

type Reader = (video: HTMLVideoElement) => Promise<string | null>
type Detector = { detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]> }
type DetectorType = { new (options: { formats: string[] }): Detector; getSupportedFormats: () => Promise<string[]> }

/** Читает сам браузер, если умеет (Android), иначе — jsQR: он грузится только вместе с камерой. */
async function reader(): Promise<Reader> {
  const Native = (window as { BarcodeDetector?: DetectorType }).BarcodeDetector
  if (Native && (await Native.getSupportedFormats().catch(() => [] as string[])).includes('qr_code')) {
    const detector = new Native({ formats: ['qr_code'] })
    return async (video) => (await detector.detect(video).catch(() => []))[0]?.rawValue ?? null
  }
  const { default: jsQR } = await import('jsqr')
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  return async (video) => {
    const scale = Math.min(1, FRAME / Math.max(video.videoWidth, video.videoHeight))
    const w = Math.round(video.videoWidth * scale)
    const h = Math.round(video.videoHeight * scale)
    if (!ctx || !w || !h) return null
    canvas.width = w
    canvas.height = h
    ctx.drawImage(video, 0, 0, w, h)
    return jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' })?.data || null
  }
}

/**
 * Камера ищет QR, пока не остановят: каждый прочитанный текст — в onText. Кадры никуда не уходят — читаем на устройстве.
 *
 * @returns выключить камеру; ошибка — камеры нет или её не разрешили (NotAllowedError)
 */
export async function scanQr(video: HTMLVideoElement, onText: (text: string) => void): Promise<() => void> {
  if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('Камеры нет', 'NotFoundError')
  const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } })
  const off = () => stream.getTracks().forEach((t) => t.stop())
  let on = true
  try {
    video.srcObject = stream
    await video.play()
    const read = await reader()
    const next = async () => {
      if (!on) return
      const text = await read(video)
      if (!on) return
      if (text) onText(text)
      window.setTimeout(() => void next(), EVERY_MS)
    }
    void next()
  } catch (e) {
    off()
    throw e
  }
  return () => {
    on = false
    off()
    video.srcObject = null
  }
}
