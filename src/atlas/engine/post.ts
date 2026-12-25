import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'

/**
 * «Студийная» картинка атласа (2026-12-16, владелец: «у diagnocat 3D супер-пупер, у нас простой»): обработка кадра после
 * рендера, как в 3D-роликах.
 *
 * - GTAO (ambient occlusion по экрану) — мягкая темнота в щелях: между зубами, у шейки в десне, в фиссурах. Даёт объём,
 *   который не дают обычные тени от лампы.
 * - Bloom — лёгкое свечение только самых ярких бликов (влажная эмаль, металл импланта): «дорогой» глянец.
 * - Фон — в самой сцене (градиент с виньеткой, как был в CSS): bloom и AO затирают прозрачность холста.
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
  { enabled, transparent }: { enabled: boolean; transparent: boolean },
): Post {
  const background = transparent ? null : backgroundTexture()
  scene.background = background
  if (!enabled) {
    return {
      render: () => renderer.render(scene, camera),
      setSize: () => {},
      off: () => {},
      on: false,
      dispose: () => background?.dispose(),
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
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.12, 0.3, 0.97)
  // Свечение складывается и в прозрачность — на прозрачном холсте вокруг модели был бы «туман»
  bloom.enabled = !transparent
  composer.addPass(bloom)
  composer.addPass(new OutputPass())
  let on = true
  let frames = 0
  // Прозрачный холст (сайт) и полупрозрачное в кадре: буфер обработки складывает их неверно — зубы выходили серыми или
  // пересвеченными, по-разному на разных компьютерах. Такой кадр рисуем напрямую
  let direct = false
  return {
    render() {
      // Полупрозрачное в кадре (десна челюсти, «насквозь») — AO рисует его как сплошное, и сквозь него
      // проступают тёмные контуры корней. Там — без AO; проверка раз в 20 кадров (обход сцены дешёвый, но не бесплатный)
      if (on && frames++ % 20 === 0) {
        ao.enabled = !hasSeeThrough(scene)
        direct = transparent && !ao.enabled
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
      bloom.dispose()
      composer.dispose()
      target.dispose()
      background?.dispose()
    },
  }
}

/** Фон сцены: тот же тёмный градиент с виньеткой, что был у холста в CSS (atlas.css, `.atlas`). */
function backgroundTexture(): THREE.Texture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 512
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const g = ctx.createRadialGradient(256, 215, 0, 256, 215, 400)
    g.addColorStop(0, '#36465a')
    g.addColorStop(0.45, '#1f2a37')
    g.addColorStop(1, '#0b1016')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 512, 512)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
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
