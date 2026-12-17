import * as THREE from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * «Студийный» зуб (2026-12-17, владелец прислал сайт-пример с фарфоровыми 3D-зубами: «я имел в виду такие зубы, когда
 * пациент будет видеть своё лечение»): матовый фарфор при мягком свете фотостудии вместо «рентгена».
 *
 * Свет считаем сами, в шейдере, а не лампами сцены: так зуб одинаков на любом фоне и на любом телефоне, без карты
 * окружения. Слагаемые:
 * - основной свет сверху слева и мягкий заполняющий справа, с «обёрткой» (wrap): теневая сторона не чёрная, как у
 *   фарфора, который подсвечивает сам себя;
 * - светлый край по контуру (подповерхностное рассеяние «на глаз») — тёплый, как у живой эмали;
 * - блик от большого вертикального софтбокса и узкий блик по краю (френель) — зуб «влажный», а не пластиковый;
 * - мягкое сжатие пересветов: белое не выгорает в плоское пятно.
 *
 * Изнанка (видна только в разрезе — см. {@link cutCap}) — плоская заливка цветом среза: так срез выглядит сплошным
 * слоем без отдельной «крышки».
 */
export interface Porcelain {
  /** Сила подсветки (0 — обычный вид): «подготовка зуба» в рассказе подсвечивает зуб */
  glow: { value: number }
  /** Цвет среза над шейкой (эмаль) и ниже (корень) — изнанка в разрезе */
  capTop: { value: THREE.Color }
  capRoot: { value: THREE.Color }
}

export interface PorcelainOptions {
  /** Цвет корня (ниже шейки, y < 0 в осях зуба) — теплее эмали; нет — как эмаль */
  root?: THREE.ColorRepresentation
  /** Срез: эмаль и корень; нет — цвет материала */
  capTop?: THREE.ColorRepresentation
  capRoot?: THREE.ColorRepresentation
  /** Блеск: 1 — эмаль, больше — глазурованная керамика коронки, меньше — матовая кость */
  gloss?: number
}

export function porcelain(mat: THREE.MeshStandardMaterial, o: PorcelainOptions = {}): Porcelain {
  const u: Porcelain = {
    glow: { value: 0 },
    capTop: { value: new THREE.Color(o.capTop ?? mat.color) },
    capRoot: { value: new THREE.Color(o.capRoot ?? o.capTop ?? mat.color) },
  }
  const root = new THREE.Color(o.root ?? mat.color)
  const gloss = o.gloss ?? 1
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uGlow = u.glow
    shader.uniforms.uCapTop = u.capTop
    shader.uniforms.uCapRoot = u.capRoot
    shader.uniforms.uRoot = { value: root }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vToothY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvToothY = position.y;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vToothY;
        uniform float uGlow;
        uniform vec3 uCapTop;
        uniform vec3 uCapRoot;
        uniform vec3 uRoot;`)
      .replace('#include <opaque_fragment>', `
        {
          // Над шейкой — эмаль, ниже — корень (мягкий переход 0.12 по высоте)
          float enamel = smoothstep(-0.08, 0.04, vToothY);
          if (!gl_FrontFacing) {
            // Изнанка = срез: плоский слой, чуть темнее к краю кадра нет — ровная заливка
            outgoingLight = mix(uCapRoot, uCapTop, enamel);
          } else {
            vec3 n = normalize(normal);
            vec3 v = normalize(vViewPosition);
            vec3 base = mix(uRoot, diffuseColor.rgb, enamel);
            float key = dot(n, normalize(vec3(-0.55, 0.72, 0.45)));
            float fill = dot(n, normalize(vec3(0.8, 0.25, 0.45)));
            float wrapKey = clamp((key + 0.45) / 1.45, 0.0, 1.0);
            float wrapFill = clamp((fill + 0.3) / 1.3, 0.0, 1.0);
            float facing = clamp(dot(n, v), 0.0, 1.0);
            float rim = pow(1.0 - facing, 2.2);
            float light = 0.5 + 0.42 * wrapKey * wrapKey + 0.14 * wrapFill + 0.1 * rim;
            vec3 col = base * light;
            // Тёплое свечение по контуру — свет проходит сквозь край эмали
            col += vec3(0.075, 0.05, 0.025) * rim * (0.6 + 0.4 * enamel);
            // Блик софтбокса сверху слева и узкий блик по краю
            vec3 r = reflect(-v, n);
            vec2 box = (r.xy - vec2(-0.5, 0.42)) / vec2(0.2, 0.46);
            float strip = exp(-dot(box, box) * 1.6) * smoothstep(-0.1, 0.4, r.z);
            float edge = pow(max(0.0, dot(n, normalize(vec3(0.82, 0.2, 0.52)))), 26.0);
            col += vec3(0.22 * strip + 0.12 * edge) * ${gloss.toFixed(3)} * (0.35 + 0.65 * enamel);
            col += uGlow * vec3(0.06, 0.22, 0.2);
            // Мягкое сжатие светлого: без выгоревших пятен
            vec3 over = max(col - 0.86, 0.0);
            outgoingLight = min(col, vec3(0.86)) + 0.12 * (1.0 - exp(-over / 0.12));
          }
        }
        #include <opaque_fragment>`)
  }
  mat.customProgramCacheKey = () => `porcelain-${gloss}`
  return u
}

/**
 * Сглаживание поверхности: в модели BodyParts3D у коронки видны грани и ступеньки. Сшиваем вершины, несколько
 * проходов сглаживания Таубина (сглаживает, но почти не «сдувает» форму, в отличие от простого усреднения) и
 * плавные нормали. Цвета вершин не нужны (их считает шейдер) — убираем.
 */
export function smoothSurface(src: THREE.BufferGeometry, passes = 6): THREE.BufferGeometry {
  const clean = new THREE.BufferGeometry()
  clean.setAttribute('position', src.getAttribute('position').clone())
  if (src.index) clean.setIndex(src.index.clone())
  const geo = mergeVertices(clean, 1e-4)
  clean.dispose()
  const pos = geo.getAttribute('position') as THREE.BufferAttribute
  const idx = geo.getIndex()!
  const n = pos.count
  const near: Set<number>[] = Array.from({ length: n }, () => new Set<number>())
  for (let i = 0; i < idx.count; i += 3) {
    const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2)
    near[a]!.add(b).add(c); near[b]!.add(a).add(c); near[c]!.add(a).add(b)
  }
  const p = pos.array as Float32Array
  const tmp = new Float32Array(p.length)
  const step = (k: number) => {
    for (let i = 0; i < n; i++) {
      const nb = near[i]!
      let x = 0, y = 0, z = 0
      for (const j of nb) { x += p[j * 3]!; y += p[j * 3 + 1]!; z += p[j * 3 + 2]! }
      const m = nb.size || 1
      tmp[i * 3] = p[i * 3]! + k * (x / m - p[i * 3]!)
      tmp[i * 3 + 1] = p[i * 3 + 1]! + k * (y / m - p[i * 3 + 1]!)
      tmp[i * 3 + 2] = p[i * 3 + 2]! + k * (z / m - p[i * 3 + 2]!)
    }
    p.set(tmp)
  }
  for (let i = 0; i < passes; i++) { step(0.5); step(-0.53) }
  pos.needsUpdate = true
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  return geo
}

/**
 * Внутренний слой для разреза: та же поверхность, сдвинутая внутрь по нормалям — на `enamel` над шейкой (там под
 * эмалью дентин) и на волосок ниже (корень — дентин до самого края). Изнанка этого слоя в разрезе — дентин.
 */
export function insetSurface(src: THREE.BufferGeometry, enamel: number): THREE.BufferGeometry {
  const geo = src.clone()
  const pos = geo.getAttribute('position') as THREE.BufferAttribute
  const nor = geo.getAttribute('normal') as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i)
    const d = 0.006 + enamel * THREE.MathUtils.smoothstep(y, -0.02, 0.14)
    pos.setXYZ(i, pos.getX(i) - nor.getX(i) * d, y - nor.getY(i) * d, pos.getZ(i) - nor.getZ(i) * d)
  }
  pos.needsUpdate = true
  geo.computeVertexNormals()
  return geo
}

/** Плоская заливка без света — изнанка внутренних частей в разрезе (дентин, пульпа). */
export function cutCap(color: THREE.ColorRepresentation): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
}

/**
 * Перенос в оси зуба бывает зеркальным (у части зубов базис левый): треугольники тогда «вывернуты», и шейдер
 * принимает лицевую сторону за изнанку — зуб заливается цветом среза. Возвращаем обход вершин против часовой.
 */
export function bakeMatrix(geo: THREE.BufferGeometry, m: THREE.Matrix4): void {
  geo.applyMatrix4(m)
  if (m.determinant() >= 0) return
  // Индексы у моделей общие на все показы (realGeometry их не копирует) — разворачиваем свою копию, иначе следующий
  // показ того же зуба развернул бы их обратно
  const shared = geo.getIndex()
  const idx = shared ? shared.clone() : null
  if (idx) {
    geo.setIndex(idx)
    for (let i = 0; i < idx.count; i += 3) { const b = idx.getX(i + 1); idx.setX(i + 1, idx.getX(i + 2)); idx.setX(i + 2, b) }
    idx.needsUpdate = true
  } else {
    for (const name of Object.keys(geo.attributes)) {
      const a = geo.getAttribute(name) as THREE.BufferAttribute
      for (let i = 0; i < a.count; i += 3) {
        for (let k = 0; k < a.itemSize; k++) {
          const b = a.getComponent(i + 1, k); a.setComponent(i + 1, k, a.getComponent(i + 2, k)); a.setComponent(i + 2, k, b)
        }
      }
      a.needsUpdate = true
    }
  }
  if (geo.getAttribute('normal')) geo.computeVertexNormals()
}
