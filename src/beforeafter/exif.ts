/**
 * Время съёмки из EXIF фото с фотоаппарата — без библиотек: только тег DateTimeOriginal (или DateTimeDigitized,
 * DateTime) из блока APP1 «Exif» в начале JPEG. Читаем первые 256 КБ файла: EXIF всегда в начале, а целиком
 * 20-мегабайтный кадр в память не нужен.
 *
 * Смещение часового пояса камеры в EXIF обычно не пишут (OffsetTimeOriginal есть не у всех) — время считаем местным
 * временем Бишкека, на часах камеры врача оно и стоит.
 */

const HEAD_BYTES = 256 * 1024

const DATE_TIME = 0x0132
const EXIF_IFD = 0x8769
const DATE_TIME_ORIGINAL = 0x9003
const DATE_TIME_DIGITIZED = 0x9004

/** «2026:12:07 14:03:22» → «2026-12-07T14:03:22»; мусор и нули («0000:00:00 …») — null. */
export function exifDateTime(text: string): string | null {
  const m = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(text.trim())
  if (!m) return null
  const [, y, mo, d, h, mi, s] = m
  if (Number(y) < 1990 || Number(mo) < 1 || Number(mo) > 12 || Number(d) < 1 || Number(d) > 31 || Number(h) > 23 || Number(mi) > 59) return null
  return `${y}-${mo}-${d}T${h}:${mi}:${s}`
}

/** Время съёмки JPEG из байтов начала файла: «2026-12-07T14:03:22» (местное) или null — нет EXIF или времени. */
export function shotTimeOf(buffer: ArrayBuffer): string | null {
  const view = new DataView(buffer)
  if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return null
  let pos = 2
  while (pos + 4 <= view.byteLength) {
    if (view.getUint8(pos) !== 0xff) return null
    const marker = view.getUint8(pos + 1)
    // Начались сами данные картинки — EXIF дальше не бывает
    if (marker === 0xda || marker === 0xd9) return null
    const size = view.getUint16(pos + 2)
    if (marker === 0xe1 && pos + 10 <= view.byteLength && view.getUint32(pos + 4) === 0x45786966 && view.getUint16(pos + 8) === 0) {
      return fromTiff(view, pos + 10, Math.min(view.byteLength, pos + 2 + size))
    }
    pos += 2 + size
  }
  return null
}

function fromTiff(view: DataView, start: number, end: number): string | null {
  if (start + 8 > end) return null
  const order = view.getUint16(start)
  if (order !== 0x4949 && order !== 0x4d4d) return null
  const little = order === 0x4949
  const u16 = (at: number) => view.getUint16(at, little)
  const u32 = (at: number) => view.getUint32(at, little)
  /** Теги одного каталога (IFD): номер → смещение записи. */
  const entries = (ifd: number): Map<number, number> => {
    const map = new Map<number, number>()
    const at = start + ifd
    if (at + 2 > end) return map
    const count = u16(at)
    for (let i = 0; i < count; i++) {
      const entry = at + 2 + i * 12
      if (entry + 12 > end) break
      map.set(u16(entry), entry)
    }
    return map
  }
  const ascii = (entry: number | undefined): string | null => {
    if (entry == null) return null
    const length = u32(entry + 4)
    // Дата — 20 байт, всегда по смещению (в саму запись помещается только 4)
    const at = length > 4 ? start + u32(entry + 8) : entry + 8
    if (at + length > end) return null
    let text = ''
    for (let i = 0; i < length; i++) {
      const c = view.getUint8(at + i)
      if (c === 0) break
      text += String.fromCharCode(c)
    }
    return exifDateTime(text)
  }
  const ifd0 = entries(u32(start + 4))
  const exifPointer = ifd0.get(EXIF_IFD)
  const exif = exifPointer == null ? new Map<number, number>() : entries(u32(exifPointer + 8))
  return ascii(exif.get(DATE_TIME_ORIGINAL)) ?? ascii(exif.get(DATE_TIME_DIGITIZED)) ?? ascii(ifd0.get(DATE_TIME))
}

/** Время съёмки файла: читает только начало; не JPEG или нет EXIF — null. */
export async function readShotTime(file: Blob): Promise<string | null> {
  try {
    return shotTimeOf(await file.slice(0, HEAD_BYTES).arrayBuffer())
  }
  catch {
    return null
  }
}
