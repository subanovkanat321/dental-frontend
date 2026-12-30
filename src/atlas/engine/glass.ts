import * as THREE from 'three'

/**
 * Стеклянный зуб: середина почти прозрачная, край плотнее — форма читается на светлом фоне, а нерв и каналы видны ясно. Общий у рассказов
 * о каналах (learn/scene) и у «Как лечили» (tooth3d). Начало координат геометрии — шейка: выше — эмаль, ниже — корень потеплее.
 * Нужны два: изнанка рисуется раньше того, что внутри, лицо — позже.
 *
 * @param amount общая сила 0…1: меняется плавно, когда зуб становится прозрачным
 */
export function glassMaterial(side: THREE.Side, amount: { value: number } = { value: 1 }): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.18, clearcoat: 0.8, clearcoatRoughness: 0.15, transparent: true, depthWrite: false, side })
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.glassAmount = amount
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vUp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvUp = position.y;')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vUp;\nuniform float glassAmount;')
      .replace('#include <opaque_fragment>', `
          float rim = pow(1.0 - clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0), 1.7);
          float crown = smoothstep(-0.1, 0.1, vUp);
          diffuseColor.a = (${side === THREE.BackSide ? '0.10 + rim * 0.12' : 'mix(0.16, 0.34, crown) + rim * 0.75'}) * glassAmount;
          outgoingLight = mix(outgoingLight, mix(vec3(0.50, 0.33, 0.14), vec3(0.20, 0.36, 0.42), crown), rim * 0.75 + 0.16 * (1.0 - crown));
          #include <opaque_fragment>`)
  }
  mat.customProgramCacheKey = () => `tooth-glass-${side}`
  return mat
}
