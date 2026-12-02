// Настоящие формы зубов для 3D-атласа и картинок формулы — из открытой анатомической базы BodyParts3D.
//   node scripts/tooth-meshes.mjs   — src/atlas/models/teeth.glb (девять форм, сжатие meshopt) и
//                                     src/atlas/geometry/realTeeth.gen.ts (размеры коронок, где шейка)
// Источник: BodyParts3D (c) The Database Center for Life Science, CC BY-SA 2.1 Japan — STL-копия базы
// в репозитории github.com/Kevin-Mattheus-Moerman/BodyParts3D (версия 3.0 / 20110915). См. src/atlas/models/CREDITS.md.
//
// Что делает скрипт (всё детерминированно — повторный запуск даёт тот же файл):
//   1. скачивает STL нужных зубов (и соседей — по ним считается направление дуги) в кэш ~/.cache/tish-teeth;
//   2. сшивает вершины (в STL у каждого треугольника свои), переводит в «оси формы» атласа:
//      ось зуба (главная ось разброса точек, PCA) — вверх, коронкой к +y; +x — дистально (по дуге от середины),
//      +z — к губе/щеке; единица — 9 мм, как у всего атласа;
//   3. находит шейку (границу эмали и цемента): самое узкое сечение около средней доли коронки по учебникам —
//      и ставит её на y = 0;
//   4. упрощает сетку (meshoptimizer) до 3–5 тыс. треугольников, сглаживает нормали, считает затенение
//      впадин (AO) лучами по самой сетке — фиссуры и щели между буграми темнее;
//   5. пишет GLB: позиции int16, нормали int8, AO uint8 (KHR_mesh_quantization) и сжатие EXT_meshopt_compression.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const OUT_GLB = path.join(ROOT, 'src/atlas/models/teeth.glb')
const OUT_GEN = path.join(ROOT, 'src/atlas/geometry/realTeeth.gen.ts')
const CACHE = path.join(os.homedir(), '.cache/tish-teeth')
/** Коммит репозитория-копии: файлы не поменяются под нами. */
const COMMIT = '2c83c698788cff57f6317bddcf712e7acfbea7d8'
const RAW = `https://raw.githubusercontent.com/Kevin-Mattheus-Moerman/BodyParts3D/${COMMIT}/assets/BodyParts3D_data/stl`

// meshoptimizer — зависимость three (есть в node_modules после npm ci); можно указать путь вручную
const mo = await import(process.env.MESHOPT_MODULE ?? 'meshoptimizer')
const { MeshoptEncoder, MeshoptSimplifier } = mo
await MeshoptEncoder.ready
await MeshoptSimplifier.ready

/**
 * Зубы базы (FMA — номер в онтологии анатомии): верхние — первой четверти (правые), нижние — третьей (левые):
 * так атлас и картинки формулы получают форму без зеркала (см. jawModel, toothSprites).
 * mesial/distal — соседи по дуге (для направления «дистально»); crownMM/widthMM — высота и ширина коронки по
 * учебнику (Wheeler): шейку ставим так, чтобы коронка этого зуба была в учебной пропорции к его ширине.
 */
const TEETH = {
  incisorUpperCentral: { fma: 55681, name: 'right upper central incisor (11)', mesial: 55682, distal: 55680, crownMM: 10.5, widthMM: 8.5, tris: 4000 },
  incisorUpperLateral: { fma: 55680, name: 'right upper lateral incisor (12)', mesial: 55681, distal: 55798, crownMM: 9, widthMM: 6.5, tris: 4000 },
  canineUpper: { fma: 55798, name: 'right upper canine (13)', mesial: 55680, distal: 55689, crownMM: 10, widthMM: 7.5, tris: 4000 },
  premolarUpper: { fma: 55689, name: 'right upper first premolar (14)', mesial: 55798, distal: 55688, crownMM: 8.5, widthMM: 7, tris: 4500 },
  molarUpper: { fma: 55698, name: 'right upper first molar (16)', mesial: 55688, distal: 55697, crownMM: 7.5, widthMM: 10, tris: 5500 },
  incisorLower: { fma: 57143, name: 'left lower central incisor (31)', mesial: 57142, distal: 57141, crownMM: 9, widthMM: 5, tris: 3500 },
  canineLower: { fma: 55687, name: 'left lower canine (33)', mesial: 57141, distal: 55693, crownMM: 11, widthMM: 7, tris: 4000 },
  premolarLower: { fma: 55693, name: 'left lower first premolar (34)', mesial: 55687, distal: 55692, crownMM: 8.5, widthMM: 7, tris: 4000 },
  molarLower: { fma: 55704, name: 'left lower first molar (36)', mesial: 55692, distal: 55703, crownMM: 7.5, widthMM: 11, tris: 5500 },
}
const MM = 1 / 9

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

/** Бинарный STL → сшитые вершины (в мм, оси базы: x — влево у пациента, y — назад, z — вверх) и индексы. */
function parseStl(buf) {
  const n = buf.readUInt32LE(80)
  const map = new Map()
  const pos = []
  const idx = new Uint32Array(n * 3)
  for (let t = 0; t < n; t++) {
    for (let v = 0; v < 3; v++) {
      const o = 84 + t * 50 + 12 + v * 12
      const x = buf.readFloatLE(o), y = buf.readFloatLE(o + 4), z = buf.readFloatLE(o + 8)
      const key = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`
      let i = map.get(key)
      if (i === undefined) { i = pos.length / 3; map.set(key, i); pos.push(x, y, z) }
      idx[t * 3 + v] = i
    }
  }
  // Вырожденные треугольники (две одинаковые вершины после сшивки) — выкинуть
  const keep = []
  for (let t = 0; t < n; t++) {
    const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2]
    if (a !== b && b !== c && a !== c) keep.push(a, b, c)
  }
  return { pos: new Float64Array(pos), idx: new Uint32Array(keep) }
}

function centroid(pos) {
  const c = [0, 0, 0]
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) c[k] += pos[i + k]
  return c.map((v) => v / (pos.length / 3))
}

// ---------- линейная алгебра ----------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const norm = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l) }
const scale = (a, s) => a.map((v) => v * s)

/** Собственные векторы симметричной 3×3 (метод Якоби): [значения по убыванию, векторы]. */
function eigen(m) {
  const a = m.map((r) => [...r])
  const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
  for (let sweep = 0; sweep < 50; sweep++) {
    for (let p = 0; p < 2; p++) for (let q = p + 1; q < 3; q++) {
      if (Math.abs(a[p][q]) < 1e-12) continue
      const th = (a[q][q] - a[p][p]) / (2 * a[p][q])
      const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1))
      const c = 1 / Math.sqrt(t * t + 1), s = t * c
      for (let k = 0; k < 3; k++) {
        const akp = a[k][p], akq = a[k][q]
        a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq
      }
      for (let k = 0; k < 3; k++) {
        const apk = a[p][k], aqk = a[q][k]
        a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk
      }
      for (let k = 0; k < 3; k++) {
        const vkp = v[k][p], vkq = v[k][q]
        v[k][p] = c * vkp - s * vkq; v[k][q] = s * vkp + c * vkq
      }
    }
  }
  const out = [0, 1, 2].map((i) => ({ val: a[i][i], vec: [v[0][i], v[1][i], v[2][i]] }))
  return out.sort((x, y) => y.val - x.val)
}

/** Ось зуба: главная ось разброса точек по площади поверхности (не по числу вершин — сетка неравномерная). */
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

// ---------- шейка ----------
/** Полуширины сечения на высоте y (по x и по z) — вершины в тонком слое. */
function sliceWidth(pos, y, band) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, n = 0
  for (let i = 0; i < pos.length; i += 3) {
    if (Math.abs(pos[i + 1] - y) > band) continue
    n++
    x0 = Math.min(x0, pos[i]); x1 = Math.max(x1, pos[i]); z0 = Math.min(z0, pos[i + 2]); z1 = Math.max(z1, pos[i + 2])
  }
  return n < 8 ? null : { x: x1 - x0, z: z1 - z0 }
}

/**
 * Шейка (граница эмали и цемента). Сначала — по пропорции: высота коронки = ширина зуба × (учебная высота /
 * учебная ширина): так коронка в атласе и на картинке выглядит как в учебнике, даже если зуб базы длиннее.
 * Затем уточняем в окне ±2 % длины по самому узкому сечению (у шейки зуб сужается). Шире окно не берём: корень
 * однокорневого зуба сужается и дальше, и поиск «съехал» бы к верхушке.
 */
function findNeck(pos, spec) {
  let lo = Infinity, hi = -Infinity, x0 = Infinity, x1 = -Infinity
  for (let i = 0; i < pos.length; i += 3) {
    lo = Math.min(lo, pos[i + 1]); hi = Math.max(hi, pos[i + 1]); x0 = Math.min(x0, pos[i]); x1 = Math.max(x1, pos[i])
  }
  const L = hi - lo
  const prior = hi - (x1 - x0) * (spec.crownMM / spec.widthMM)
  let best = prior, bestScore = Infinity
  for (let k = -10; k <= 10; k++) {
    const y = prior + (k / 10) * 0.02 * L
    const w = sliceWidth(pos, y, 0.012 * L)
    if (!w) continue
    const score = (w.x + w.z) * (1 + 0.03 * (k / 10) ** 2)
    if (score < bestScore) { bestScore = score; best = y }
  }
  return best
}

// ---------- нормали, сглаживание, AO ----------
function vertexNormals(pos, idx) {
  const n = new Float64Array(pos.length)
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3
    const fn = cross([pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]], [pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]])
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) n[v + k] += fn[k] // вес — площадь (длина векторного произведения)
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1
    n[i] /= l; n[i + 1] /= l; n[i + 2] /= l
  }
  return n
}

/** Сглаживание Таубина (λ/μ): убирает ступеньки упрощённой сетки, не сжимая форму. */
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

/**
 * Затенение впадин: из каждой вершины 48 лучей по полусфере над поверхностью (косинусное распределение),
 * доля лучей, упёршихся в сам зуб ближе maxDist. Перебор треугольников по сетке-решётке — секунды на зуб.
 */
function ambientOcclusion(pos, idx, nrm, maxDist) {
  const nt = idx.length / 3
  // Решётка ячеек размером maxDist: треугольник — во все ячейки своей рамки
  const cell = maxDist / 2
  let mn = [Infinity, Infinity, Infinity]
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) mn[k] = Math.min(mn[k], pos[i + k])
  mn = mn.map((v) => v - cell)
  const key = (i, j, k) => `${i},${j},${k}`
  const grid = new Map()
  for (let t = 0; t < nt; t++) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
    for (let v = 0; v < 3; v++) for (let k = 0; k < 3; k++) {
      const x = pos[idx[t * 3 + v] * 3 + k]; lo[k] = Math.min(lo[k], x); hi[k] = Math.max(hi[k], x)
    }
    const a = lo.map((x, k) => Math.floor((x - mn[k]) / cell)), b = hi.map((x, k) => Math.floor((x - mn[k]) / cell))
    for (let i = a[0]; i <= b[0]; i++) for (let j = a[1]; j <= b[1]; j++) for (let k = a[2]; k <= b[2]; k++) {
      const kk = key(i, j, k)
      let l = grid.get(kk); if (!l) grid.set(kk, (l = [])); l.push(t)
    }
  }
  // Направления: спираль Фибоначчи по полусфере, косинусное распределение
  const N = 48
  const dirs = []
  for (let i = 0; i < N; i++) {
    const u = (i + 0.5) / N, phi = i * 2.399963
    const r = Math.sqrt(u), h = Math.sqrt(1 - u)
    dirs.push([r * Math.cos(phi), r * Math.sin(phi), h])
  }
  const ao = new Float32Array(pos.length / 3)
  const near = new Set()
  for (let v = 0; v < pos.length / 3; v++) {
    const o = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]]
    const n = [nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]]
    const t1 = norm(Math.abs(n[0]) < 0.9 ? cross(n, [1, 0, 0]) : cross(n, [0, 1, 0]))
    const t2 = cross(n, t1)
    near.clear()
    const c = o.map((x, k) => Math.floor((x - mn[k]) / cell))
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) {
      const l = grid.get(key(c[0] + i, c[1] + j, c[2] + k)); if (l) for (const t of l) near.add(t)
    }
    const tris = [...near].filter((t) => idx[t * 3] !== v && idx[t * 3 + 1] !== v && idx[t * 3 + 2] !== v)
    let hit = 0
    const start = [o[0] + n[0] * 1e-4, o[1] + n[1] * 1e-4, o[2] + n[2] * 1e-4]
    for (const d0 of dirs) {
      const d = [t1[0] * d0[0] + t2[0] * d0[1] + n[0] * d0[2], t1[1] * d0[0] + t2[1] * d0[1] + n[1] * d0[2], t1[2] * d0[0] + t2[2] * d0[1] + n[2] * d0[2]]
      for (const t of tris) {
        // Мёллер — Трумбор
        const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, cc = idx[t * 3 + 2] * 3
        const e1 = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]]
        const e2 = [pos[cc] - pos[a], pos[cc + 1] - pos[a + 1], pos[cc + 2] - pos[a + 2]]
        const p = cross(d, e2)
        const det = dot(e1, p)
        if (Math.abs(det) < 1e-12) continue
        const inv = 1 / det
        const s = [start[0] - pos[a], start[1] - pos[a + 1], start[2] - pos[a + 2]]
        const uu = dot(s, p) * inv
        if (uu < 0 || uu > 1) continue
        const q = cross(s, e1)
        const vv = dot(d, q) * inv
        if (vv < 0 || uu + vv > 1) continue
        const tt = dot(e2, q) * inv
        if (tt > 1e-4 && tt < maxDist) { hit++; break }
      }
    }
    ao[v] = 1 - hit / N
  }
  return ao
}

// ---------- обработка одного зуба ----------
async function processTooth(shape, spec) {
  const { pos: raw, idx: rawIdx } = parseStl(await stl(spec.fma))
  const cm = centroid(parseStl(await stl(spec.mesial)).pos)
  const cd = centroid(parseStl(await stl(spec.distal)).pos)
  const { center, axes } = longAxis(raw, rawIdx)
  const upper = shape.includes('Upper')
  // Коронка верхних — вниз (−z базы), нижних — вверх
  let y = axes[0].vec
  if (dot(y, [0, 0, upper ? -1 : 1]) < 0) y = scale(y, -1)
  // +x — дистально: вдоль дуги от мезиального соседа к дистальному, без составляющей по оси зуба
  const t = sub(cd, cm)
  const x = norm(sub(t, scale(y, dot(t, y))))
  const z = cross(x, y) // к губе/щеке (правая тройка — без зеркала)
  const pos = new Float64Array(raw.length)
  for (let i = 0; i < raw.length; i += 3) {
    const d = [raw[i] - center[0], raw[i + 1] - center[1], raw[i + 2] - center[2]]
    pos[i] = dot(d, x) * MM; pos[i + 1] = dot(d, y) * MM; pos[i + 2] = dot(d, z) * MM
  }
  const neck = findNeck(pos, spec)
  // Середина коронки у шейки — на оси x = z = 0 (зуб стоит на дуге по центру своей ширины)
  let sx = 0, sz = 0, sn = 0
  for (let i = 0; i < pos.length; i += 3) if (Math.abs(pos[i + 1] - neck) < 0.03) { sx += pos[i]; sz += pos[i + 2]; sn++ }
  for (let i = 0; i < pos.length; i += 3) { pos[i] -= sx / sn; pos[i + 1] -= neck; pos[i + 2] -= sz / sn }

  // Упростить: meshoptimizer сохраняет форму (ошибка — доля размера), затем компактно перенумеровать
  const f32 = new Float32Array(pos)
  const target = Math.min(rawIdx.length, spec.tris * 3)
  const [simp] = MeshoptSimplifier.simplify(rawIdx, f32, 3, target, 0.01, [])
  const [remap, unique] = MeshoptSimplifier.compactMesh(simp)
  const p2 = new Float64Array(unique * 3)
  for (let v = 0; v < remap.length; v++) if (remap[v] !== 0xffffffff) for (let k = 0; k < 3; k++) p2[remap[v] * 3 + k] = pos[v * 3 + k]
  taubin(p2, simp, 4)
  const nrm = vertexNormals(p2, simp)
  const ao = ambientOcclusion(p2, simp, nrm, 0.22)

  // Размеры для атласа и картинок
  let tip = -Infinity, apex = Infinity, w0 = Infinity, w1 = -Infinity, d0 = Infinity, d1 = -Infinity
  for (let i = 0; i < p2.length; i += 3) {
    tip = Math.max(tip, p2[i + 1]); apex = Math.min(apex, p2[i + 1])
    if (p2[i + 1] > 0.05) { w0 = Math.min(w0, p2[i]); w1 = Math.max(w1, p2[i]); d0 = Math.min(d0, p2[i + 2]); d1 = Math.max(d1, p2[i + 2]) }
  }
  const tiltDeg = (Math.acos(Math.abs(dot(y, [0, 0, 1]))) * 180) / Math.PI
  console.log(`  ${shape.padEnd(20)} FMA${spec.fma}: ${rawIdx.length / 3} → ${simp.length / 3} треуг., ${unique} вершин; длина ${((tip - apex) * 9).toFixed(1)} мм, коронка ${(tip * 9).toFixed(1)} мм, ширина ${((w1 - w0) * 9).toFixed(1)} мм; наклон в базе ${tiltDeg.toFixed(0)}°; λ ${axes.map((a) => a.val.toFixed(0)).join('/')}`)
  return {
    shape, spec, pos: p2, idx: simp, nrm, ao,
    meta: { crownH: r3(tip), rootLen: r3(-apex), width: r3(w1 - w0), depth: r3(d1 - d0), center: r3((w0 + w1) / 2) },
  }
}
const r3 = (v) => Math.round(v * 1000) / 1000

// ---------- GLB ----------
/**
 * Пишем glTF 2.0 вручную (без зависимостей): у каждой формы — узел с масштабом/сдвигом (позиции int16)
 * и одна сетка. Каждый буфер вершин сжат meshopt; «запасной» буфер пустой (EXT_meshopt_compression fallback).
 */
function writeGlb(teeth) {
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
    asset: { version: '2.0', generator: 'Tish scripts/tooth-meshes.mjs', copyright: 'BodyParts3D, (c) The Database Center for Life Science, CC BY-SA 2.1 JP; changes: Tish' },
    extensionsUsed: ['EXT_meshopt_compression', 'KHR_mesh_quantization'],
    extensionsRequired: ['EXT_meshopt_compression', 'KHR_mesh_quantization'],
    scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], accessors: [], bufferViews: [],
    buffers: [],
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
  teeth.forEach((t, k) => {
    // Порядок вершин и треугольников — под кэш GPU и лучшее сжатие
    const idx = new Uint32Array(t.idx)
    const nv = t.pos.length / 3
    const [remap] = MeshoptEncoder.reorderMesh(idx, true, true)
    const order = new Uint32Array(nv)
    for (let v = 0; v < nv; v++) order[remap[v]] = v
    let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < t.pos.length; i += 3) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], t.pos[i + c]); hi[c] = Math.max(hi[c], t.pos[i + c]) }
    const ext = Math.max(...hi.map((h, c) => h - lo[c]))
    const q = ext / 65534 // шаг квантования (одинаковый по осям — без искажения нормалей)
    const mid = hi.map((h, c) => (h + lo[c]) / 2)
    const P = new Int16Array(nv * 4), N = new Int8Array(nv * 4), A = new Uint8Array(nv * 4)
    for (let n = 0; n < nv; n++) {
      const v = order[n]
      for (let c = 0; c < 3; c++) {
        P[n * 4 + c] = Math.round((t.pos[v * 3 + c] - mid[c]) / q)
        N[n * 4 + c] = Math.round(t.nrm[v * 3 + c] * 127)
      }
      A[n * 4] = Math.round(t.ao[v] * 255)
    }
    const qmin = [0, 1, 2].map((c) => Math.round((lo[c] - mid[c]) / q)), qmax = [0, 1, 2].map((c) => Math.round((hi[c] - mid[c]) / q))
    const a0 = json.accessors.length
    json.accessors.push(
      { bufferView: view(P, nv, 8, 'ATTRIBUTES', 34962), componentType: 5122, count: nv, type: 'VEC3', min: qmin, max: qmax },
      { bufferView: view(N, nv, 4, 'ATTRIBUTES', 34962), componentType: 5120, normalized: true, count: nv, type: 'VEC3' },
      { bufferView: view(A, nv, 4, 'ATTRIBUTES', 34962), componentType: 5121, normalized: true, count: nv, type: 'SCALAR' },
      { bufferView: view(new Uint16Array(idx), idx.length, 2, 'TRIANGLES', 34963), componentType: 5123, count: idx.length, type: 'SCALAR' },
    )
    json.meshes.push({ name: t.shape, primitives: [{ attributes: { POSITION: a0, NORMAL: a0 + 1, _AO: a0 + 2 }, indices: a0 + 3 }] })
    json.nodes.push({
      name: t.shape, mesh: k, translation: mid.map(r6), scale: [q, q, q].map((s) => Number(s.toPrecision(8))),
      extras: { ...t.meta, source: `BodyParts3D FMA${t.spec.fma} (${t.spec.name})` },
    })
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
const r6 = (v) => Math.round(v * 1e6) / 1e6

const teeth = []
for (const [shape, spec] of Object.entries(TEETH)) teeth.push(await processTooth(shape, spec))
const glb = writeGlb(teeth)
fs.writeFileSync(OUT_GLB, glb)
console.log(`  teeth.glb: ${Math.round(glb.length / 1024)} КБ`)
fs.writeFileSync(OUT_GEN, `// Создано scripts/tooth-meshes.mjs — не править руками: node scripts/tooth-meshes.mjs
/**
 * Размеры настоящих форм зубов (BodyParts3D, src/atlas/models/teeth.glb) в единицах атласа (9 мм), шейка на y = 0:
 * высота коронки (до режущего края или бугров), длина корня, ширина (мезио-дистально, +x — дистально) и
 * толщина (губно-язычно) коронки, сдвиг середины коронки по x.
 */
export const REAL_TEETH = ${JSON.stringify(Object.fromEntries(teeth.map((t) => [t.shape, t.meta])), null, 2).replace(/"(\w+)":/g, '$1:')} as const
`)
console.log('  realTeeth.gen.ts')
