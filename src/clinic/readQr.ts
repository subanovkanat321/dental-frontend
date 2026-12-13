/**
 * Прочитать QR с картинки прямо в браузере (jsQR, грузится только по кнопке): МБанк и другие банки по «Поделиться»
 * часто отдают не ссылку, а картинку QR — её сохраняют в галерею или делают скриншот. Картинка никуда не уходит:
 * читаем на устройстве и вписываем текст QR в поле. Большие фото уменьшаем — QR читается и так, а память не тратим.
 *
 * @return текст QR или null — на картинке QR не нашли
 */
export async function readQrFromImage(file: Blob): Promise<string | null> {
  const [{ default: jsQR }, bitmap] = await Promise.all([import('jsqr'), loadImage(file)])
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const w = Math.max(1, Math.round(bitmap.width * scale))
  const h = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  // Белый фон: у PNG с прозрачностью тёмный QR на прозрачном иначе не отличить от фона
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(bitmap, 0, 0, w, h)
  const data = ctx.getImageData(0, 0, w, h)
  return jsQR(data.data, w, h, { inversionAttempts: 'attemptBoth' })?.data?.trim() || null
}

const MAX_SIDE = 1600

async function loadImage(file: Blob): Promise<CanvasImageSource & { width: number; height: number }> {
  if (typeof createImageBitmap === 'function') return createImageBitmap(file)
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return img
  } finally {
    URL.revokeObjectURL(url)
  }
}
