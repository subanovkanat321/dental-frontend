/**
 * Тестовый «JPEG» с EXIF-временем съёмки — только заголовок (SOI + APP1 Exif), без картинки: для разбора времени
 * и раскладки по приёмам. Так же устроены кадры фотоаппарата: IFD0 → указатель на Exif IFD → DateTimeOriginal.
 * @param little порядок байтов II (Intel, Canon) или MM (Motorola, Nikon)
 */
export function jpegWithShotTime(dateTime: string, little = true): Uint8Array {
  const text = new TextEncoder().encode(`${dateTime}\0`) // 20 байт
  const tiff = new DataView(new ArrayBuffer(8 + 2 + 12 + 4 + 2 + 12 + 4 + text.length))
  const u16 = (at: number, v: number) => tiff.setUint16(at, v, little)
  const u32 = (at: number, v: number) => tiff.setUint32(at, v, little)
  tiff.setUint16(0, little ? 0x4949 : 0x4d4d)
  u16(2, 42)
  u32(4, 8)
  // IFD0: одна запись — указатель на Exif IFD
  u16(8, 1)
  u16(10, 0x8769); u16(12, 4); u32(14, 1); u32(18, 26)
  u32(22, 0)
  // Exif IFD: DateTimeOriginal, ASCII, 20 байт по смещению 44
  u16(26, 1)
  u16(28, 0x9003); u16(30, 2); u32(32, text.length); u32(36, 44)
  u32(40, 0)
  new Uint8Array(tiff.buffer).set(text, 44)
  const body = new Uint8Array(6 + tiff.byteLength)
  body.set([0x45, 0x78, 0x69, 0x66, 0, 0])
  body.set(new Uint8Array(tiff.buffer), 6)
  const out = new Uint8Array(4 + 2 + body.length + 2)
  out.set([0xff, 0xd8, 0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 0xff])
  out.set(body, 6)
  out.set([0xff, 0xd9], 6 + body.length)
  return out
}
