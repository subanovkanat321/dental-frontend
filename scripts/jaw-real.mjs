// Настоящая челюсть для 3D-атласа («Челюсть», вид «как на КТ») — из открытой анатомической базы BodyParts3D.
//   node scripts/jaw-real.mjs   — src/atlas/models/jaw.glb (кости и 28 зубов на своих местах, сжатие meshopt) и
//                                 src/atlas/geometry/realJaw.gen.ts (зубы: шейка, ось, кончик, верхушка, каналы корней;
//                                 нижнечелюстной канал, пазухи, ось суставов)
// Источник: BodyParts3D (c) The Database Center for Life Science, CC BY-SA 2.1 Japan — STL-копия базы
// в репозитории github.com/Kevin-Mattheus-Moerman/BodyParts3D (версия 3.0 / 20110915). См. src/atlas/models/CREDITS.md.
//
// В базе всё стоит на своих местах (зубы в лунках, прикус сомкнут) — поэтому берём «как есть», без расстановки:
//   1. скачиваем STL в кэш ~/.cache/tish-teeth, сшиваем вершины;
//   2. оси базы (x — влево у пациента, y — назад, z — вверх, мм) → оси атласа (x — влево, y — вверх, z — вперёд,
//      единица 9 мм); середина — между центральными резцами, плоскость смыкания верхних зубов — на y = JAW_GAP;
//      нижняя челюсть с зубами опущена на CLOSE_DY: «Сомкнуть» поднимает её ровно в прикус базы;
//   3. упрощаем (meshoptimizer), сглаживаем (Таубин), нормали;
//   4. у каждого зуба — ось (главная ось разброса точек), шейка (самое узкое сечение у границы коронки), кончик и
//      верхушка; каналы корней — середины сечений корня по слоям, слои связаны в линии;
//   5. нижнечелюстной канал — от отверстия на внутренней стороне ветви под верхушками моляров к подбородочному
//      отверстию между премолярами (на наружной поверхности кости); пазуха — над верхушками 6–7;
//   6. пишем GLB: позиции int16, нормали int8 (KHR_mesh_quantization), буферы сжаты EXT_meshopt_compression.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const OUT_GLB = path.join(ROOT, 'src/atlas/models/jaw.glb')
const OUT_GEN = path.join(ROOT, 'src/atlas/geometry/realJaw.gen.ts')
const CACHE = path.join(os.homedir(), '.cache/tish-teeth')
const COMMIT = '2c83c698788cff57f6317bddcf712e7acfbea7d8'
const RAW = `https://raw.githubusercontent.com/Kevin-Mattheus-Moerman/BodyParts3D/${COMMIT}/assets/BodyParts3D_data/stl`

const mo = await import(process.env.MESHOPT_MODULE ?? 'meshoptimizer')
const { MeshoptEncoder, MeshoptSimplifier } = mo
await MeshoptEncoder.ready
await MeshoptSimplifier.ready

const MM = 1 / 9
// Как в jawModel.ts / bite.ts (проверяет тест realJaw.test.ts)
const JAW_GAP = 0.45
const CLOSE_DY = 2 * JAW_GAP + 0.17

/** Зубы: FDI → FMA. Третьих моляров в базе нет. */
const TEETH = {
  11: 55681, 12: 55680, 13: 55798, 14: 55689, 15: 55688, 16: 55698, 17: 55697,
  21: 55682, 22: 55683, 23: 55799, 24: 55690, 25: 55691, 26: 55699, 27: 55700,
  31: 57143, 32: 57141, 33: 55687, 34: 55693, 35: 55692, 36: 55704, 37: 55703,
  41: 57142, 42: 57140, 43: 55686, 44: 55694, 45: 55695, 46: 55705, 47: 55706,
}
/** Учебная высота коронки к ширине (Wheeler) — где искать шейку. */
const CROWN_RATIO = { 1: 10.5 / 8.5, 2: 9 / 6.5, 3: 10 / 7.5, 4: 8.5 / 7, 5: 8.5 / 6.5, 6: 7.5 / 10, 7: 7 / 9 }
const CROWN_RATIO_LOWER = { 1: 9 / 5, 2: 9.5 / 5.5, 3: 11 / 7, 4: 8.5 / 7, 5: 8 / 7, 6: 7.5 / 11, 7: 7 / 10.5 }
/** Кости: имя → [FMA…] и сколько треугольников оставить. */
const BONES = {
  mandible: { fma: [52748], tris: 36000 },
  maxilla: { fma: [53649, 53650, 53655, 53656], tris: 40000 },
}

// ---------- загрузка ----------
async function stl(fma) {
  const file = path.join(CACHE, `FMA${fma}.stl`)
  if (!fs.existsSync(file)) {
    fs.mkdirSync(CACHE, { recursive: true })
    const res = await fetch(`${RAW}/FMA${fma}.stl`)
    if (!res.ok) throw new Error(`FMA${fma}: HTTP ${res.status}`)
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()))
  }
  return fs.readFileSync(file)
}

/** Бинарный STL → сшитые вершины (мм, оси базы) и индексы. */
function parseStl(buf) {
  const n = buf.readUInt32LE(80)
  const map = new Map()
  const pos = []
  const idx = []
  for (let t = 0; t < n; t++) {
    const tri = []
    for (let v = 0; v < 3; v++) {
      const o = 84 + t * 50 + 12 + v * 12
      const x = buf.readFloatLE(o), y = buf.readFloatLE(o + 4), z = buf.readFloatLE(o + 8)
      const key = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`
      let i = map.get(key)
      if (i === undefined) { i = pos.length / 3; map.set(key, i); pos.push(x, y, z) }
      tri.push(i)
    }
    if (tri[0] !== tri[1] && tri[1] !== tri[2] && tri[0] !== tri[2]) idx.push(...tri)
  }
  return { pos: new Float64Array(pos), idx: new Uint32Array(idx) }
}

/** Склеить несколько сеток в одну. */
function merge(parts) {
  let nv = 0, ni = 0
  for (const p of parts) { nv += p.pos.length; ni += p.idx.length }
  const pos = new Float64Array(nv), idx = new Uint32Array(ni)
  let ov = 0, oi = 0
  for (const p of parts) {
    pos.set(p.pos, ov)
    for (let i = 0; i < p.idx.length; i++) idx[oi + i] = p.idx[i] + ov / 3
    ov += p.pos.length; oi += p.idx.length
  }
  return { pos, idx }
}

// ---------- линейная алгебра ----------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l) }
const scale = (a, s) => a.map((v) => v * s)
const r3 = (v) => Math.round(v * 1000) / 1000
const p3 = (a) => a.map(r3)

function eigen(m) {
  const a = m.map((r) => [...r])
  const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
  for (let sweep = 0; sweep < 50; sweep++) {
    for (let p = 0; p < 2; p++) for (let q = p + 1; q < 3; q++) {
      if (Math.abs(a[p][q]) < 1e-12) continue
      const th = (a[q][q] - a[p][p]) / (2 * a[p][q])
      const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1))
      const c = 1 / Math.sqrt(t * t + 1), s = t * c
      for (let k = 0; k < 3; k++) { const akp = a[k][p], akq = a[k][q]; a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq }
      for (let k = 0; k < 3; k++) { const apk = a[p][k], aqk = a[q][k]; a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk }
      for (let k = 0; k < 3; k++) { const vkp = v[k][p], vkq = v[k][q]; v[k][p] = c * vkp - s * vkq; v[k][q] = s * vkp + c * vkq }
    }
  }
  return [0, 1, 2].map((i) => ({ val: a[i][i], vec: [v[0][i], v[1][i], v[2][i]] })).sort((x, y) => y.val - x.val)
}

/** Главная ось разброса по площади поверхности. */
function longAxis(pos, idx) {
  let A = 0
  const c = [0, 0, 0]
  const tri = []
  for (let t = 0; t < idx.length; t += 3) {
    const p = [0, 1, 2].map((k) => [pos[idx[t + k] * 3], pos[idx[t + k] * 3 + 1], pos[idx[t + k] * 3 + 2]])
    const area = Math.hypot(...cross(sub(p[1], p[0]), sub(p[2], p[0]))) / 2
    const m = [0, 1, 2].map((k) => (p[0][k] + p[1][k] + p[2][k]) / 3)
    tri.push([area, m]); A += area
    for (let k = 0; k < 3; k++) c[k] += m[k] * area
  }
  for (let k = 0; k < 3; k++) c[k] /= A
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]
  for (const [area, m] of tri) {
    const d = sub(m, c)
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i][j] += area * d[i] * d[j]
  }
  return { center: c, axes: eigen(C) }
}

// ---------- сетка ----------
function vertexNormals(pos, idx) {
  const n = new Float64Array(pos.length)
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3
    const fn = cross([pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]], [pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]])
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) n[v + k] += fn[k]
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1
    n[i] /= l; n[i + 1] /= l; n[i + 2] /= l
  }
  return n
}

function taubin(pos, idx, iters) {
  const nv = pos.length / 3
  const nb = Array.from({ length: nv }, () => new Set())
  for (let t = 0; t < idx.length; t += 3) for (let k = 0; k < 3; k++) {
    nb[idx[t + k]].add(idx[t + (k + 1) % 3]); nb[idx[t + k]].add(idx[t + (k + 2) % 3])
  }
  const step = (f) => {
    const next = new Float64Array(pos)
    for (let v = 0; v < nv; v++) {
      if (!nb[v].size) continue
      const m = [0, 0, 0]
      for (const u of nb[v]) for (let k = 0; k < 3; k++) m[k] += pos[u * 3 + k]
      for (let k = 0; k < 3; k++) next[v * 3 + k] = pos[v * 3 + k] + f * (m[k] / nb[v].size - pos[v * 3 + k])
    }
    pos.set(next)
  }
  for (let i = 0; i < iters; i++) { step(0.5); step(-0.53) }
}

/** Упростить до tris треугольников, перенумеровать, сгладить. */
function simplify(mesh, tris, smooth) {
  const f32 = new Float32Array(mesh.pos)
  const target = Math.min(mesh.idx.length, tris * 3)
  const [simp] = MeshoptSimplifier.simplify(mesh.idx, f32, 3, target, 0.02, [])
  const [remap, unique] = MeshoptSimplifier.compactMesh(simp)
  const pos = new Float64Array(unique * 3)
  for (let v = 0; v < remap.length; v++) if (remap[v] !== 0xffffffff) for (let k = 0; k < 3; k++) pos[remap[v] * 3 + k] = mesh.pos[v * 3 + k]
  if (smooth) taubin(pos, simp, smooth)
  return { pos, idx: simp }
}

// ---------- оси ----------
/** Мм базы → единицы атласа (без сдвига). */
const toAtlas = (x, y, z) => [x * MM, z * MM, -y * MM]
function convert(mesh) {
  const pos = new Float64Array(mesh.pos.length)
  for (let i = 0; i < pos.length; i += 3) {
    const [x, y, z] = toAtlas(mesh.pos[i], mesh.pos[i + 1], mesh.pos[i + 2])
    pos[i] = x; pos[i + 1] = y; pos[i + 2] = z
  }
  return { pos, idx: mesh.idx }
}
function shift(mesh, d) {
  for (let i = 0; i < mesh.pos.length; i += 3) for (let k = 0; k < 3; k++) mesh.pos[i + k] += d[k]
}
const verts = (mesh) => { const out = []; for (let i = 0; i < mesh.pos.length; i += 3) out.push([mesh.pos[i], mesh.pos[i + 1], mesh.pos[i + 2]]); return out }

// ---------- зубы ----------
/** Ось зуба (к коронке), шейка, кончик, верхушка. */
function toothFrame(fdi, mesh) {
  const upper = fdi < 30
  const { center, axes } = longAxis(mesh.pos, mesh.idx)
  let ax = axes[0].vec
  if (dot(ax, [0, upper ? -1 : 1, 0]) < 0) ax = scale(ax, -1)
  const vs = verts(mesh)
  const h = vs.map((p) => dot(sub(p, center), ax))
  const hi = Math.max(...h), lo = Math.min(...h)
  // Ширина: разброс поперёк оси у коронки
  const side = norm(cross(ax, [0, 0, 1]))
  const crownSide = vs.filter((_, i) => h[i] > hi - 0.4).map((p) => dot(p, side))
  const width = Math.max(...crownSide) - Math.min(...crownSide)
  const n = fdi % 10
  const ratio = (upper ? CROWN_RATIO : CROWN_RATIO_LOWER)[n]
  const prior = hi - width * ratio
  // Уточнить по самому узкому сечению в окне ±4 % длины
  const L = hi - lo
  let best = prior, bestW = Infinity
  for (let k = -10; k <= 10; k++) {
    const y = prior + (k / 10) * 0.04 * L
    const band = vs.filter((_, i) => Math.abs(h[i] - y) < 0.012 * L)
    if (band.length < 8) continue
    const s2 = norm(cross(ax, side))
    const a = band.map((p) => dot(p, side)), b = band.map((p) => dot(p, s2))
    const w = (Math.max(...a) - Math.min(...a)) + (Math.max(...b) - Math.min(...b))
    const score = w * (1 + 0.03 * (k / 10) ** 2)
    if (score < bestW) { bestW = score; best = y }
  }
  // Середина шейки
  const ring = vs.filter((_, i) => Math.abs(h[i] - best) < 0.02)
  const neck = ring.reduce((s, p) => add(s, p), [0, 0, 0]).map((v) => v / ring.length)
  const tipV = vs[h.indexOf(hi)], apexV = vs[h.indexOf(lo)]
  return { axis: ax, neck, tip: add(neck, scale(ax, hi - best)), tipPoint: tipV, apex: apexV, rootLen: best - lo, crownH: hi - best, h, center }
}

/** Каналы корней: середины сечений корня по слоям (кластеры точек в плоскости поперёк оси), связанные в линии. */
function rootCanals(mesh, f) {
  const vs = verts(mesh)
  const ax = f.axis
  const u = norm(cross(ax, Math.abs(ax[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1]))
  const w = cross(ax, u)
  const hNeck = dot(sub(f.neck, f.center), ax)
  const depthOf = (p) => hNeck - dot(sub(p, f.center), ax) // 0 — шейка, растёт к верхушке
  const BANDS = 14
  const levels = []
  for (let b = 0; b < BANDS; b++) {
    const d0 = 0.08 * f.rootLen + (b / BANDS) * 0.86 * f.rootLen
    const band = vs.filter((p) => Math.abs(depthOf(p) - d0) < 0.05 * f.rootLen).map((p) => [dot(p, u), dot(p, w), p])
    // Кластеры в плоскости: одиночная связь с порогом 0,9 мм
    const groups = []
    const used = new Array(band.length).fill(false)
    for (let i = 0; i < band.length; i++) {
      if (used[i]) continue
      const g = [i]; used[i] = true
      for (let q = 0; q < g.length; q++) {
        const a = band[g[q]]
        for (let j = 0; j < band.length; j++) {
          if (used[j]) continue
          if (Math.hypot(a[0] - band[j][0], a[1] - band[j][1]) < 0.1) { used[j] = true; g.push(j) }
        }
      }
      if (g.length >= 6) groups.push(g.map((k) => band[k][2]))
    }
    levels.push(groups.map((g) => g.reduce((s, p) => add(s, p), [0, 0, 0]).map((v) => v / g.length)))
  }
  // Линии: от камеры у шейки вниз к ближайшему центру следующего слоя
  const chamber = add(f.neck, scale(f.axis, 0.15 * f.crownH))
  const lines = (levels[0].length ? levels[0] : [f.neck]).map((p) => [chamber, p])
  for (let b = 1; b < BANDS; b++) {
    const used = new Set()
    for (const line of lines) {
      const end = line[line.length - 1]
      let best = -1, dist = 0.18
      levels[b].forEach((p, k) => { const d = Math.hypot(...sub(p, end)); if (d < dist) { dist = d; best = k } })
      if (best >= 0) { line.push(levels[b][best]); used.add(best) }
    }
    levels[b].forEach((p, k) => {
      if (used.has(k)) return
      const from = lines.map((l) => l[l.length - 1]).reduce((a, c) => (Math.hypot(...sub(c, p)) < Math.hypot(...sub(a, p)) ? c : a))
      lines.push([from, p])
    })
  }
  // Короткие обрывки (меньше трети корня) — не каналы
  return lines.filter((l) => l.length >= BANDS / 3).map((l) => l.map(p3))
}

// ---------- геометрия для поиска поверхности ----------
/** Пересечение луча с сеткой: ближайшее t > 0 (или null). */
function rayHit(mesh, o, d) {
  let best = null
  const P = mesh.pos, I = mesh.idx
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3
    const e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]]
    const e2 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]]
    const p = cross(d, e2)
    const det = dot(e1, p)
    if (Math.abs(det) < 1e-12) continue
    const inv = 1 / det
    const s = [o[0] - P[a], o[1] - P[a + 1], o[2] - P[a + 2]]
    const uu = dot(s, p) * inv
    if (uu < 0 || uu > 1) continue
    const q = cross(s, e1)
    const vv = dot(d, q) * inv
    if (vv < 0 || uu + vv > 1) continue
    const tt = dot(e2, q) * inv
    if (tt > 1e-4 && (best === null || tt < best)) best = tt
  }
  return best
}

// ---------- сборка ----------
console.log('Скачиваю и разбираю STL…')
const teethRaw = {}
for (const [fdi, fma] of Object.entries(TEETH)) teethRaw[fdi] = convert(parseStl(await stl(fma)))
const bonesRaw = {}
for (const [name, b] of Object.entries(BONES)) {
  const parts = []
  for (const fma of b.fma) parts.push(convert(parseStl(await stl(fma))))
  bonesRaw[name] = merge(parts)
}

// Середина и начало координат: x — середина между центральными резцами, z — их режущие края, y — смыкание верхних
const frame0 = {}
for (const fdi of Object.keys(TEETH)) frame0[fdi] = toothFrame(Number(fdi), teethRaw[fdi])
const mid = scale(add(frame0[11].tipPoint, frame0[21].tipPoint), 0.5)
const upperTips = Object.keys(TEETH).filter((f) => f < 30).map((f) => frame0[f].tipPoint[1])
const occl = upperTips.reduce((s, v) => s + v, 0) / upperTips.length
const origin = [-mid[0], JAW_GAP - occl, -mid[2]]
const lowerShift = [origin[0], origin[1] - CLOSE_DY, origin[2]]
for (const fdi of Object.keys(TEETH)) shift(teethRaw[fdi], Number(fdi) < 30 ? origin : lowerShift)
shift(bonesRaw.maxilla, origin)
shift(bonesRaw.mandible, lowerShift)

console.log('Зубы: оси, шейки, каналы…')
const teeth = {}
const teethMeta = {}
for (const fdi of Object.keys(TEETH)) {
  const raw = teethRaw[fdi]
  const f = toothFrame(Number(fdi), raw)
  const canals = rootCanals(raw, f)
  const m = simplify(raw, 3200, 3)
  teeth[fdi] = m
  teethMeta[fdi] = { neck: p3(f.neck), axis: p3(f.axis), tip: p3(f.tip), apex: p3(f.apex), crownH: r3(f.crownH), rootLen: r3(f.rootLen), canals }
  console.log(`  ${fdi}: ${raw.idx.length / 3} → ${m.idx.length / 3} треуг.; коронка ${(f.crownH * 9).toFixed(1)} мм, корень ${(f.rootLen * 9).toFixed(1)} мм, каналов ${canals.length}`)
}

console.log('Кости…')
const bones = {}
for (const [name, b] of Object.entries(BONES)) {
  bones[name] = simplify(bonesRaw[name], b.tris, 2)
  console.log(`  ${name}: ${bonesRaw[name].idx.length / 3} → ${bones[name].idx.length / 3} треуг., ${bones[name].pos.length / 3} вершин`)
}

// Нижнечелюстной канал каждой стороны
console.log('Нижнечелюстной канал, пазухи, суставы…')
const mand = bones.mandible
const mandVerts = verts(mand)
function nerveCanal(sign) {
  const q = sign > 0 ? 30 : 40
  const ap = (n) => teethMeta[q + n].apex
  // Отверстие на ветви: середина ветви на высоте чуть ниже плоскости смыкания, за последним моляром на ~1,7
  const z7 = ap(7)[2]
  const ramus = mandVerts.filter((p) => p[0] * sign > 0.5 && p[2] < z7 - 1.4 && p[2] > z7 - 2.4 && Math.abs(p[1] - (JAW_GAP - CLOSE_DY - 0.6)) < 0.5)
  const rc = ramus.length ? ramus.reduce((s, p) => add(s, p), [0, 0, 0]).map((v) => v / ramus.length) : [sign * 4, JAW_GAP - CLOSE_DY - 0.6, z7 - 1.9]
  // К языку (−x у левой стороны) до внутренней поверхности
  const inward = [-sign, 0, 0]
  const tIn = rayHit(mand, rc, inward)
  const foramen = tIn != null ? add(rc, scale(inward, Math.max(0, tIn - 0.05))) : rc
  // Под верхушками 7, 6, 5 — на 0,45 ниже
  const under = (n) => { const a = ap(n); return [a[0], a[1] - 0.45, a[2]] }
  // Подбородочное отверстие: между 4 и 5, посередине высоты тела, на наружной поверхности
  const a4 = ap(4), a5 = ap(5)
  const m45 = scale(add(a4, a5), 0.5)
  const out = norm([m45[0], 0, m45[2] + 2.2]) // от середины дуги наружу
  const inner = [m45[0], m45[1] - 0.1, m45[2]]
  const tOut = rayHit(mand, inner, out)
  const mental = tOut != null ? add(inner, scale(out, tOut)) : add(inner, scale(out, 0.5))
  const before = add(inner, scale(out, (tOut ?? 0.5) * 0.45))
  return [foramen, [foramen[0] * 0.98, foramen[1] - 0.9, foramen[2] + 0.6], under(7), under(6), under(5), before, mental].map(p3)
}
const nerve = { left: nerveCanal(1), right: nerveCanal(-1) }

// Пазухи: над верхушками 6–7, дно — у верхушек
function sinus(sign) {
  const q = sign > 0 ? 20 : 10
  const a6 = teethMeta[q + 6].apex, a7 = teethMeta[q + 7].apex
  const c = scale(add(a6, a7), 0.5)
  const ry = 0.6
  return { center: p3([c[0] - sign * 0.15, c[1] + ry + 0.02, c[2] + 0.1]), radii: [0.62, ry, 1.1] }
}
const sinuses = { left: sinus(1), right: sinus(-1) }

// Суставы: верх головок нижней челюсти (в положении «сомкнуто» — поднять на CLOSE_DY)
function condyle(sign) {
  const side = mandVerts.filter((p) => p[0] * sign > 1)
  const top = side.reduce((a, p) => (p[1] > a[1] ? p : a))
  return p3([top[0], top[1] + CLOSE_DY - 0.15, top[2]])
}
const condyles = { left: condyle(1), right: condyle(-1) }

// ---------- GLB ----------
function writeGlb(items) {
  const chunks = []
  let offset = 0
  const push = (bytes) => {
    const o = offset
    chunks.push(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength))
    offset += bytes.byteLength
    const pad = (4 - (offset % 4)) % 4
    if (pad) { chunks.push(Buffer.alloc(pad)); offset += pad }
    return o
  }
  let fallback = 0
  const json = {
    asset: { version: '2.0', generator: 'Tish scripts/jaw-real.mjs', copyright: 'BodyParts3D, (c) The Database Center for Life Science, CC BY-SA 2.1 JP; changes: Tish' },
    extensionsUsed: ['EXT_meshopt_compression', 'KHR_mesh_quantization'],
    extensionsRequired: ['EXT_meshopt_compression', 'KHR_mesh_quantization'],
    scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], accessors: [], bufferViews: [], buffers: [],
  }
  const view = (data, count, stride, mode, target) => {
    const enc = MeshoptEncoder.encodeGltfBuffer(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), count, stride, mode)
    const o = push(enc)
    const bv = {
      buffer: 1, byteOffset: fallback, byteLength: count * stride, target,
      extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: o, byteLength: enc.byteLength, byteStride: stride, count, mode } },
    }
    if (mode === 'ATTRIBUTES') bv.byteStride = stride
    fallback += Math.ceil((count * stride) / 4) * 4
    json.bufferViews.push(bv)
    return json.bufferViews.length - 1
  }
  items.forEach(([name, t, extras], k) => {
    const nrm = vertexNormals(t.pos, t.idx)
    const idx = new Uint32Array(t.idx)
    const nv = t.pos.length / 3
    if (nv > 65535) throw new Error(`${name}: ${nv} вершин — больше uint16`)
    const [remap] = MeshoptEncoder.reorderMesh(idx, true, true)
    const order = new Uint32Array(nv)
    for (let v = 0; v < nv; v++) order[remap[v]] = v
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < t.pos.length; i += 3) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], t.pos[i + c]); hi[c] = Math.max(hi[c], t.pos[i + c]) }
    const ext = Math.max(...hi.map((h, c) => h - lo[c]))
    const q = ext / 65534
    const mid = hi.map((h, c) => (h + lo[c]) / 2)
    const P = new Int16Array(nv * 4), N = new Int8Array(nv * 4)
    for (let n = 0; n < nv; n++) {
      const v = order[n]
      for (let c = 0; c < 3; c++) {
        P[n * 4 + c] = Math.round((t.pos[v * 3 + c] - mid[c]) / q)
        N[n * 4 + c] = Math.round(nrm[v * 3 + c] * 127)
      }
    }
    const qmin = [0, 1, 2].map((c) => Math.round((lo[c] - mid[c]) / q)), qmax = [0, 1, 2].map((c) => Math.round((hi[c] - mid[c]) / q))
    const a0 = json.accessors.length
    json.accessors.push(
      { bufferView: view(P, nv, 8, 'ATTRIBUTES', 34962), componentType: 5122, count: nv, type: 'VEC3', min: qmin, max: qmax },
      { bufferView: view(N, nv, 4, 'ATTRIBUTES', 34962), componentType: 5120, normalized: true, count: nv, type: 'VEC3' },
      { bufferView: view(new Uint16Array(idx), idx.length, 2, 'TRIANGLES', 34963), componentType: 5123, count: idx.length, type: 'SCALAR' },
    )
    json.meshes.push({ name, primitives: [{ attributes: { POSITION: a0, NORMAL: a0 + 1 }, indices: a0 + 2 }] })
    json.nodes.push({ name, mesh: k, translation: mid.map((v) => Math.round(v * 1e6) / 1e6), scale: [q, q, q].map((s) => Number(s.toPrecision(8))), extras })
    json.scenes[0].nodes.push(k)
  })
  json.buffers.push({ byteLength: offset }, { byteLength: fallback, extensions: { EXT_meshopt_compression: { fallback: true } } })
  const bin = Buffer.concat(chunks)
  let js = Buffer.from(JSON.stringify(json))
  js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)])
  const head = Buffer.alloc(12)
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8)
  const jh = Buffer.alloc(8); jh.writeUInt32LE(js.length, 0); jh.writeUInt32LE(0x4e4f534a, 4)
  const bh = Buffer.alloc(8); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4)
  return Buffer.concat([head, jh, js, bh, bin])
}

const items = [
  ['mandible', bones.mandible, { source: 'BodyParts3D FMA52748 (mandible)' }],
  ['maxilla', bones.maxilla, { source: 'BodyParts3D FMA53649, FMA53650 (maxilla), FMA53655, FMA53656 (palatine bone)' }],
  ...Object.keys(TEETH).map((fdi) => [`t${fdi}`, teeth[fdi], { source: `BodyParts3D FMA${TEETH[fdi]}` }]),
]
const glb = writeGlb(items)
fs.writeFileSync(OUT_GLB, glb)
console.log(`  jaw.glb: ${Math.round(glb.length / 1024)} КБ`)

const gen = `// Создано scripts/jaw-real.mjs — не править руками: node scripts/jaw-real.mjs
/**
 * Настоящая челюсть (BodyParts3D, src/atlas/models/jaw.glb) в единицах атласа (9 мм): x — влево у пациента, y — вверх,
 * z — вперёд. Нижняя челюсть — в «разведённом» положении модели (на CLOSE_DY ниже прикуса), как и её сетки в файле.
 * У зуба: середина шейки, ось к коронке, кончик коронки (метка), верхушка корня, высота коронки и длина корня,
 * каналы корней (линии от камеры пульпы к верхушке).
 */
export const REAL_JAW_TEETH: Record<number, { neck: number[]; axis: number[]; tip: number[]; apex: number[]; crownH: number; rootLen: number; canals: number[][][] }> = ${JSON.stringify(teethMeta)}

/** Нижнечелюстной канал: от отверстия на ветви к подбородочному отверстию (левая и правая сторона). */
export const REAL_JAW_NERVE: { left: number[][]; right: number[][] } = ${JSON.stringify(nerve)}

/** Гайморовы пазухи: центр и полуоси (x, y, z). */
export const REAL_JAW_SINUS: { left: { center: number[]; radii: number[] }; right: { center: number[]; radii: number[] } } = ${JSON.stringify(sinuses)}

/** Верх головок нижней челюсти в положении «сомкнуто» (ось суставов). */
export const REAL_JAW_CONDYLES: { left: number[]; right: number[] } = ${JSON.stringify(condyles)}
`
fs.writeFileSync(OUT_GEN, gen)
console.log(`  realJaw.gen.ts: ${Math.round(gen.length / 1024)} КБ`)
