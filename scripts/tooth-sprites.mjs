// Спрайты зубов зубной формулы (src/medical/RealTooth) — из форм 3D-атласа, без стоков.
//   node scripts/tooth-sprites.mjs   — src/assets/teeth/side.webp (вид сбоку с корнями), top.webp (жевательная
//                                      поверхность) и src/medical/toothSprites.gen.ts (где на картинке шейка и коронка)
//   TOOTH_SPRITES_URL=http://localhost:5173 … — взять уже запущенный vite dev (иначе скрипт поднимает свой на :5198)
// Как работает: vite dev отдаёт служебную страницу tools/tooth-sprites/index.html, она строит девять форм
// (jawModel.ts) и рисует их three.js своим материалом (tools/tooth-sprites/look.ts) с прозрачным фоном вчетверо крупнее
// нужного (сглаживание при уменьшении); ffmpeg уменьшает и жмёт в WebP.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { drawn, ROOT, webp } from './tooth-page.mjs'

const OUT = path.join(ROOT, 'src/assets/teeth')
const GEN = path.join(ROOT, 'src/medical/toothSprites.gen.ts')
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'tooth-sprites-'))

fs.mkdirSync(OUT, { recursive: true })
try {
  const r = await drawn('index.html', 'sprites')
  const n = r.order.length
  for (const [name, png, width] of [['side', r.side, (r.sideCell.w / r.ss) * n], ['top', r.top, (r.topCell / r.ss) * n]]) {
    const src = path.join(TMP, `${name}.png`)
    fs.writeFileSync(src, Buffer.from(png.split(',')[1], 'base64'))
    webp(src, path.join(OUT, `${name}.webp`), width)
    console.log(`  ${name}.webp: ${Math.round(fs.statSync(path.join(OUT, `${name}.webp`)).size / 1024)} КБ`)
  }
  fs.writeFileSync(GEN, `// Создано scripts/tooth-sprites.mjs — не править руками: node scripts/tooth-sprites.mjs
/**
 * Спрайты зубов (src/assets/teeth): порядок форм в полосе, размер клетки (px) и где на картинке вида сбоку
 * (в единицах рисунка 40 × 72) шейка, кончик коронки и середина коронки с полушириной — к ним привязаны
 * пометки состояния (кариес, пломба, коронка, поверхности).
 */
export const SPRITE_ORDER = ${JSON.stringify(r.order)} as const

export type SpriteShape = (typeof SPRITE_ORDER)[number]

export const SIDE_CELL = ${JSON.stringify({ w: r.sideCell.w / r.ss, h: r.sideCell.h / r.ss })} as const
export const TOP_CELL = ${r.topCell / r.ss}

export const SPRITE_META: Record<SpriteShape, { neck: number; tip: number; cx: number; hw: number }> = ${JSON.stringify(r.meta, null, 2).replace(/"(\w+)":/g, '$1:')}

/**
 * Каналы по корням картинки (единицы рисунка 40 × 72): от камеры пульпы к верхушке каждого видимого корня —
 * по ним рисуются «Пульпа удалена» и «Каналы запломбированы» (V296).
 */
export const SPRITE_CANALS: Record<SpriteShape, readonly (readonly [number, number])[][]> = ${JSON.stringify(r.canals).replace(/"(\w+)":/g, '\n  $1: ')}
`)
} finally {
  fs.rmSync(TMP, { recursive: true, force: true })
}
