// Зубы для ряда на листе «План лечения» (src/print/PlanPanoChart): 16 настоящих зубов в одном масштабе и свете.
//   node scripts/tooth-row.mjs   — src/assets/teeth/row/u1…u8, l1…l8.webp и src/medical/toothRow.gen.ts (шейка, край коронки,
//                                  каналы по корням, контур)
//   TOOTH_SPRITES_URL=http://localhost:5173 … — взять уже запущенный vite dev (иначе скрипт поднимает свой на :5198)
// Рисует страница tools/tooth-sprites/row.html (row.ts) из src/atlas/models/jaw.glb; почему отдельно от side.webp — там же.
// По файлу на зуб, а не полосой: лист картинкой (sheetImage) встраивает картинку в каждый зуб целиком.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { drawn, ROOT, webp } from './tooth-page.mjs'

const OUT = path.join(ROOT, 'src/assets/teeth/row')
const GEN = path.join(ROOT, 'src/medical/toothRow.gen.ts')
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'tooth-row-'))

fs.mkdirSync(OUT, { recursive: true })
try {
  const r = await drawn('row.html', 'row')
  const names = Object.keys(r.teeth)
  let size = 0
  names.forEach((name, i) => {
    const src = path.join(TMP, `${name}.png`), dest = path.join(OUT, `${name}.webp`)
    fs.writeFileSync(src, Buffer.from(r.cells[i].split(',')[1], 'base64'))
    webp(src, dest, r.cell.w, 86)
    size += fs.statSync(dest).size
  })
  console.log(`  ${names.length} зубов, ${Math.round(size / 1024)} КБ`)
  const teeth = names.map((name) => `  ${name}: ${JSON.stringify(r.teeth[name]).replace(/"(\w+)":/g, '$1: ').replace(/"/g, "'").replace(/,(?=\w+: )/g, ', ')},`)
  fs.writeFileSync(GEN, `// Создано scripts/tooth-row.mjs — не править руками: node scripts/tooth-row.mjs
import type { RootRole } from './canals'

/**
 * Зубы ряда на листе плана (src/assets/teeth/row): u1…u8 — верхние (1-я четверть), l1…l8 — нижние (3-я), номер — место от
 * середины. Единицы рисунка — 40 × 72: шейка, край коронки, её середина и полуширина, край десны (от шейки к коронке:
 * посередине зуба и на сколько выше у соседей), каналы по корням (какой корень — roots) и контур зуба.
 */
export type RowTooth = {
  neck: number; tip: number; cx: number; hw: number; gum: readonly [number, number]
  roots: readonly RootRole[]; canals: readonly (readonly (readonly [number, number])[])[]; outline: string
}

export const ROW_TEETH: Record<${names.map((n) => `'${n}'`).join(' | ')}, RowTooth> = {
${teeth.join('\n')}
}
`)
} finally {
  fs.rmSync(TMP, { recursive: true, force: true })
}
