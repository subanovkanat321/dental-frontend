import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'

/**
 * «Студийная» картинка атласа (2026-12-16, владелец: «у diagnocat 3D супер-пупер, у нас простой»): обработка кадра после
 * рендера, как в 3D-роликах.
 *
 * - GTAO (ambient occlusion по экрану) — мягкая темнота в щелях: между зубами, у шейки в десне, в фиссурах. Даёт объём,
 *   который не дают обычные тени от лампы.
 * - Фон — прозрачный: светлый градиент рисует страница (CSS), холст кладётся поверх. Свечения бликов (bloom) нет с
 *   2026-12-30: на светлом фоне его не видно, а прозрачность холста оно портит.
 * - MSAA 4× у буфера — края как у обычного рендера со сглаживанием; OutputPass — та же тональная кривая.
 *
 * Слабое устройство — без обработки (обычный рендер); тормозит — engine выключает её первой ({@link Post.off}).
 */
export interface Post {
  render(): void
  setSize(width: number, height: number, pixelRatio: number): void
  /** Выключить обработку насовсем (медленно): дальше — обычный рендер. */
  off(): void
  readonly on: boolean
  dispose(): void
}

export function createPost(
  renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera,
  { enabled }: { enabled: boolean },
): Post {
  if (!enabled) {
    return {
      render: () => renderer.render(scene, camera),
      setSize: () => {},
      off: () => {},
      on: false,
      dispose: () => {},
    }
  }
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 })
  const composer = new EffectComposer(renderer, target)
  composer.addPass(new RenderPass(scene, camera))
  const ao = new GTAOPass(scene, camera, 1, 1)
  // Радиус — в единицах сцены (зуб ≈ 1): щели и фиссуры, а не «грязь» по всей модели
  ao.updateGtaoMaterial({ radius: 0.18, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 16 })
  ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 })
  ao.blendIntensity = 0.85
  // Десна и кость — двусторонние: без этого AO «видит» корни сквозь их обратные грани (тёмные полосы на десне)
  ao.normalMaterial.side = THREE.DoubleSide
  composer.addPass(ao)
  composer.addPass(new OutputPass())
  let on = true
  let frames = 0
  // Прозрачный холст и полупрозрачное в кадре: буфер обработки складывает их неверно — зубы выходили серыми или
  // пересвеченными, по-разному на разных компьютерах. Такой кадр рисуем напрямую
  let direct = false
  return {
    render() {
      // Полупрозрачное в кадре (десна челюсти, «насквозь») — AO рисует его как сплошное, и сквозь него
      // проступают тёмные контуры корней. Там — без обработки; проверка раз в 20 кадров (обход сцены дешёвый, но не бесплатный)
      if (on && frames++ % 20 === 0) {
        direct = hasSeeThrough(scene)
      }
      if (on && !direct) composer.render()
      else renderer.render(scene, camera)
    },
    setSize(width, height, pixelRatio) {
      composer.setPixelRatio(pixelRatio)
      composer.setSize(width, height)
    },
    off() {
      on = false
    },
    get on() {
      return on
    },
    dispose() {
      ao.dispose()
      composer.dispose()
      target.dispose()
    },
  }
}

function hasSeeThrough(scene: THREE.Scene): boolean {
  let found = false
  scene.traverseVisible((o) => {
    if (found || !(o as THREE.Mesh).isMesh) return
    const mat = (o as THREE.Mesh).material
    for (const m of Array.isArray(mat) ? mat : [mat]) {
      if (m.visible && m.transparent && m.opacity < 0.98 && !(m as THREE.ShadowMaterial).isShadowMaterial) found = true
    }
  })
  return found
}
