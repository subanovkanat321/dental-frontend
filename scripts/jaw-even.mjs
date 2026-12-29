// Ровная челюсть для «Зубов в 3D»: зубы одной стороны на гладкой дуге и десна обеих челюстей.
//   node scripts/jaw-even.mjs   — src/jaw3d/scene/even.glb и src/jaw3d/scene/even.gen.ts
// Считаем заранее, а не на телефоне: десна — это поле на 2 млн точек, секунды работы. Исходник — src/atlas/models/jaw.glb
// (BodyParts3D, CC BY-SA 2.1 JP), расстановка — tools/jaw-gum/arch.ts, десна — tools/jaw-gum/gum.ts.
import fs from 'node:fs'
import path from 'node:path'

import { MeshoptSimplifier } from 'meshoptimizer'
import { rolldown } from 'rolldown'

import { writeGlb } from './glb.mjs'

const ROOT = path.resolve(import.meta.dirname, '..')
const entry = '\0even'
const bundle = await rolldown({
  input: entry, platform: 'node', logLevel: 'silent',
  plugins: [{
    name: 'even',
    resolveId: (id) => id === entry || id.endsWith('?url') ? (id === entry ? entry : '\0url') : null,
    load: (id) => id === entry
      ? ['src/atlas/geometry/realJaw.ts', 'tools/jaw-gum/arch.ts', 'tools/jaw-gum/gum.ts'].map((f) => `export * from ${JSON.stringify(path.join(ROOT, f))}`).join('\n')
      : id === '\0url' ? "export default ''" : null,
  }],
})
const { output } = await bundle.generate({ format: 'esm', codeSplitting: false })
const { parseJawGlb, buildArch, buildGum } = await import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString('base64')}`)

const file = fs.readFileSync(path.join(ROOT, 'src/atlas/models/jaw.glb'))
const meshes = await parseJawGlb(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength))
await MeshoptSimplifier.ready

const items = [], meta = {}
const r = (v) => Math.round(v * 1e4) / 1e4
for (const jaw of ['upper', 'lower']) {
  const arch = buildArch(jaw, meshes)
  for (const t of arch.filter((x) => x.s < 0)) {
    items.push([`t${t.fdi}`, { pos: t.positions, idx: t.indices }, { source: 'BodyParts3D' }])
    meta[t.fdi] = { neck: t.neck.map(r), along: t.along.map(r), out: t.out.map(r), crown: r(t.crown), root: r(t.root), canals: t.canals.map((c) => c.map((p) => p.map(r))) }
  }
  const { mesh } = buildGum(jaw, arch, 0.045)
  const [idx, error] = MeshoptSimplifier.simplify(mesh.indices, mesh.positions, 3, 17000 * 3, 0.01)
  const used = new Map(), pos = []
  const out = Uint32Array.from(idx, (i) => { let n = used.get(i); if (n === undefined) { n = used.size; used.set(i, n); pos.push(...mesh.positions.subarray(i * 3, i * 3 + 3)) } return n })
  console.log(`  десна ${jaw}: ${mesh.indices.length / 3} → ${out.length / 3} треугольников, ошибка ${error.toFixed(4)}`)
  items.push([`gum-${jaw}`, { pos: Float32Array.from(pos), idx: out }, {}])
}
const glb = writeGlb(items, 'scripts/jaw-even.mjs')
fs.writeFileSync(path.join(ROOT, 'src/jaw3d/scene/even.glb'), glb)
fs.writeFileSync(path.join(ROOT, 'src/jaw3d/scene/even.gen.ts'), `// Создано scripts/jaw-even.mjs — не править руками: node scripts/jaw-even.mjs
/** Зубы правой стороны на ровной дуге: шейка, направление вдоль дуги назад и наружу, высота коронки, длина корня, каналы. */
export interface EvenTooth { neck: number[]; along: number[]; out: number[]; crown: number; root: number; canals: number[][][] }
export const EVEN_TEETH: Record<number, EvenTooth> = {
${Object.entries(meta).map(([k, v]) => `  ${k}: ${JSON.stringify(v)},`).join('\n')}
}
`)
console.log(`  even.glb: ${Math.round(glb.length / 1024)} КБ`)
