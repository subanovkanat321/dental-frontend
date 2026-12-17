import * as THREE from 'three'

/**
 * Белый зуб (2026-12-17, владелец: «а что если белый зуб? 🦷»): общий у «большого зуба» (src/tooth3d) и у ролика
 * «Как двигается зуб» атласа. Над десной (y > 0 в осях зуба, начало — шейка) — плотная белая эмаль, ниже — светлый
 * полупрозрачный корень; края плотнее, как на рентгене, — внутри видно нерв и каналы.
 */
export function whiteTooth(mat: THREE.MeshPhysicalMaterial): THREE.MeshPhysicalMaterial {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vToothY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvToothY = position.y;')
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vToothY;')
      .replace('#include <opaque_fragment>', `
        float edge = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.0);
        float enamel = smoothstep(-0.06, 0.06, vToothY);
        diffuseColor.a = clamp(diffuseColor.a * mix(0.7, 1.9, edge) * mix(0.6, 1.65, enamel), 0.0, 1.0);
        outgoingLight = mix(outgoingLight, outgoingLight * vec3(0.93, 0.95, 1.0), 1.0 - enamel);
        outgoingLight += emissive * (0.4 + edge * 0.8) * mix(0.6, 1.0, enamel);
        #include <opaque_fragment>`)
  }
  mat.customProgramCacheKey = () => 'tooth-white'
  return mat
}
