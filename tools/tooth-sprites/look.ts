/**
 * Свой цвет и материал картинок зубной формулы — отдельно от 3D-атласа: атлас (src/atlas/engine/materials.ts,
 * jawModel.toothColor) остаётся как есть, а картинки формулы владелец одобрил в палитре 2026-12-02 (e8feaba).
 */
import * as THREE from 'three'

import { applySurface } from '../../src/atlas/engine/surface'
import { CEJ_ARC, CROWN_H, type JawShape } from '../../src/atlas/geometry/jawModel'
import { clamp01, smoothstep } from '../../src/atlas/geometry/sdf'

const lin = (c: number) => c ** 2.2

/**
 * Цвет зуба по вершинам, как у живого зуба на фото: эмаль — тёплая серо-бежевая слоновая кость; у шейки эмаль
 * тонкая и чуть желтее (просвечивает дентин); режущий край резцов и клыков полупрозрачный — сероголубой; клыки
 * чуть желтее резцов. Корень — цемент того же тона, темнее к верхушке; граница эмали и цемента мягкая.
 */
export function spriteToothColor(shape: JawShape, x: number, y: number, z: number, out: Float32Array, o: number): void {
  const front = shape.startsWith('incisor') || shape.startsWith('canine')
  const h = CROWN_H[shape]
  const prox = (x * x) / (x * x + z * z + 1e-6)
  const cej = -0.04 + CEJ_ARC[shape] * prox
  const enamel = smoothstep(cej - 0.05, cej + 0.06, y)
  const t = clamp01((y - cej) / (h - cej))
  // Тело эмали чуть светлее и холоднее цемента — коронка отделяется от корня тоном, без линии
  let r = 0.935, g = 0.92, b = 0.885
  // У шейки эмаль тонкая — теплее, просвечивает дентин
  const neck = 1 - smoothstep(0.0, 0.45, t)
  r += (0.905 - r) * neck; g += (0.85 - g) * neck; b += (0.75 - b) * neck
  if (shape.startsWith('canine')) { r -= 0.005; g -= 0.015; b -= 0.03 }
  if (front) {
    const edge = smoothstep(0.72, 1.0, t) * 0.6
    r += (0.78 - r) * edge; g += (0.81 - g) * edge; b += (0.85 - b) * edge
  } else {
    const tip = smoothstep(0.85, 1.05, t) * 0.45
    r += (0.94 - r) * tip; g += (0.93 - g) * tip; b += (0.9 - b) * tip
  }
  const apex = smoothstep(-0.2, -1.6, y)
  const cr = 0.84 - 0.07 * apex, cg = 0.78 - 0.08 * apex, cb = 0.675 - 0.08 * apex
  out[o] = lin(cr + (r - cr) * enamel)
  out[o + 1] = lin(cg + (g - cg) * enamel)
  out[o + 2] = lin(cb + (b - cb) * enamel)
}

/** Какой зуб сейчас рисуется: высота коронки (единицы модели) и резец/клык ли он — sprites.ts ставит перед кадром. */
export const spriteUniforms = { uCrownH: { value: 1 }, uFront: { value: 0 } }

export function setSpriteShape(shape: JawShape): void {
  spriteUniforms.uCrownH.value = CROWN_H[shape]
  spriteUniforms.uFront.value = shape.startsWith('incisor') || shape.startsWith('canine') ? 1 : 0
}

/** Коронка (1) или корень (0) — по высоте над шейкой (шейка на y = 0), с мягким переходом. */
const CROWN_MASK = 'smoothstep(-0.08, 0.06, vSurfPos.y)'

/**
 * Что делает зуб «живым» поверх цвета по вершинам (всё — в шейдере, по координатам модели):
 * - эмаль глянцевая, корень матовый: шероховатость и лак зависят от высоты над шейкой;
 * - режущий край резцов и клыков просвечивает сероголубым — сильнее у самого края и по контуру (там эмаль тоньше
 *   всего на просвет), у бугров жевательных — едва;
 * - корень у контура чуть темнее и теплее — читается круглым, а не плоской заливкой;
 * - тёплое свечение «из глубины» на теневой стороне коронки — дентин светит сквозь эмаль;
 * - неоднородный тон эмали: крупные пятна и мелкая зернистость.
 */
const LIVE = /* glsl */ `
{
  float crownM = ${CROWN_MASK};
  float tt = clamp(vSurfPos.y / uCrownH, 0.0, 1.0);
  float nv = clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0);
  float rim = pow(1.0 - nv, 2.0);
  // Граница прозрачной полосы неровная (доли роста, маммелоны) — сдвигаем её шумом
  float edgeT = tt + 0.05 * (sNoise(vSurfPos * 14.0) - 0.5);
  float incisal = uFront * smoothstep(0.55, 0.88, edgeT) * (0.6 + 0.4 * rim);
  float cusp = (1.0 - uFront) * smoothstep(0.82, 1.05, tt) * rim;
  // После тональной компрессии: светлая эмаль упирается в белый, и затемнение цвета до освещения почти не видно
  gl_FragColor.rgb *= mix(vec3(1.0), vec3(0.78, 0.83, 0.92), clamp(incisal * 0.85 + cusp * 0.3, 0.0, 1.0));
  gl_FragColor.rgb *= mix(vec3(1.0), vec3(0.86, 0.82, 0.76), rim * (1.0 - crownM) * 0.5);
  // Тонкий тёплый ореол у контура коронки ближе к шейке: эмаль там тонкая, просвечивает дентин
  gl_FragColor.rgb *= mix(vec3(1.0), vec3(1.0, 0.94, 0.84), rim * crownM * (1.0 - smoothstep(0.1, 0.5, tt)) * 0.5);
}
`

/** Материал эмали картинок: эмаль — тонкий размытый лак и лёгкий тёплый «бархат», корень матовый. */
export function spriteMaterial(): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.38, clearcoat: 0.7, clearcoatRoughness: 0.14,
    specularIntensity: 0.6, sheen: 0.25, sheenRoughness: 0.6, sheenColor: new THREE.Color('#fff1e0') })
  // Рельеф эмали (перикиматы) сильнее, чем было (0,45): при рисунке вчетверо крупнее он не рябит
  applySurface(m, { kind: 'tooth', ao: true, sss: 0.22, sssColor: '#f6dcc2' }, 0.8)
  const base = m.onBeforeCompile
  const atlasGrain = 'diffuseColor.rgb *= 0.97 + 0.05 * sNoise(sp * 9.0);'
  const need = (src: string, what: string) => {
    if (!src.includes(what)) throw new Error(`Шейдер three.js/surface.ts изменился: нет «${what}»`)
  }
  m.onBeforeCompile = (shader, renderer) => {
    base.call(m, shader, renderer)
    shader.uniforms.uCrownH = spriteUniforms.uCrownH
    shader.uniforms.uFront = spriteUniforms.uFront
    let f = shader.fragmentShader
    for (const w of [atlasGrain, '#include <roughnessmap_fragment>', '#include <lights_physical_fragment>', '#include <tonemapping_fragment>']) need(f, w)
    f = f.replace('#include <common>', '#include <common>\nuniform float uCrownH;\nuniform float uFront;')
      .replace(atlasGrain, 'diffuseColor.rgb *= 0.955 + 0.07 * sNoise(sp * 9.0) + 0.035 * sNoise(sp * 38.0) * sFade(38.0, pix);')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(0.7, roughnessFactor, ${CROWN_MASK});`)
      .replace('#include <tonemapping_fragment>', `#include <tonemapping_fragment>
${LIVE}`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
material.clearcoat *= mix(0.1, 1.0, ${CROWN_MASK});
#endif`)
    shader.fragmentShader = f
  }
  m.customProgramCacheKey = () => 'tooth-sprite'
  return m
}
