import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js'
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js'

import { useBack } from '../../lib/back'
import { useDialog } from '../../lib/useDialog'
import type { LinkLang } from '../linkPage'
import { teethText } from './labTeethTexts'
import '../../jaw3d/jaw3d.css'

type State = 'loading' | 'ok' | 'bad' | 'offline'

/** Файл → модель. Пустой или чужой файл (архив с именем .stl) загрузчик читает «успешно», но без точек или с NaN — это тоже ошибка. */
function parse(name: string, data: ArrayBuffer): THREE.BufferGeometry {
  const geo = /\.ply$/i.test(name) ? new PLYLoader().parse(data) : new STLLoader().parse(data)
  geo.computeBoundingBox()
  const size = geo.boundingBox!.getSize(new THREE.Vector3())
  if (!geo.getAttribute('position')?.count || !Number.isFinite(size.x + size.y + size.z) || size.length() === 0) throw new Error('empty')
  geo.center()
  // Нормали всегда свои: сканеры часто пишут в файл нули, и модель выходила чёрной
  geo.computeVertexNormals()
  return geo
}

/** Скан из файлов заказа (STL, PLY) — на весь экран, прямо в браузере: повернуть, приблизить, узнать размер. Чанк грузится по кнопке. */
export default function LabStl({ lang, url, name, onClose }: { lang: LinkLang; url: string; name: string; onClose: () => void }) {
  const t = teethText(lang)
  const box = useRef<HTMLDivElement>(null)
  const shut = useRef<HTMLButtonElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const home = useRef<() => void>(() => {})
  const [state, setState] = useState<State>('loading')
  const [size, setSize] = useState<string>()
  const [attempt, setAttempt] = useState(0)
  useBack(onClose)
  useDialog(onClose, box, shut)

  useEffect(() => {
    const el = canvas.current!
    let dead = false
    let stop = () => {}
    const abort = new AbortController()
    const show = (geo: THREE.BufferGeometry) => {
      const renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true, alpha: true })
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
      const scene = new THREE.Scene()
      const colored = geo.getAttribute('color') != null
      const material = new THREE.MeshStandardMaterial({ color: colored ? '#ffffff' : '#e9dcc3', vertexColors: colored, roughness: 0.55, side: THREE.DoubleSide })
      scene.add(new THREE.Mesh(geo, material), new THREE.HemisphereLight('#ffffff', '#5b6b78', 1.6))
      const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 5000)
      // Свет едет с камерой: с какой стороны ни посмотри, рельеф виден
      const lamp = new THREE.DirectionalLight('#ffffff', 2.2)
      lamp.position.set(0.6, 0.8, 1)
      camera.add(lamp)
      scene.add(camera)
      const controls = new OrbitControls(camera, el)
      geo.computeBoundingSphere()
      const far = geo.boundingSphere!.radius
      const draw = () => renderer.render(scene, camera)
      const whole = () => {
        const fov = Math.min(camera.fov, 2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect)))
        const d = far / Math.sin(THREE.MathUtils.degToRad(fov / 2))
        camera.near = d / 100
        camera.far = d * 10
        camera.updateProjectionMatrix()
        camera.position.set(0, -d * 0.55, d * 0.83)
        controls.target.set(0, 0, 0)
        controls.minDistance = far * 0.2
        controls.maxDistance = d * 3
        controls.update()
        draw()
      }
      const fit = () => {
        const { width, height } = el.parentElement!.getBoundingClientRect()
        renderer.setSize(width, height, false)
        camera.aspect = width / Math.max(1, height)
        camera.updateProjectionMatrix()
        draw()
      }
      // Рисуем только когда крутят: батарея телефона целее
      controls.addEventListener('change', draw)
      const watch = new ResizeObserver(fit)
      watch.observe(el.parentElement!)
      fit()
      whole()
      home.current = whole
      stop = () => { watch.disconnect(); controls.dispose(); geo.dispose(); material.dispose(); renderer.dispose() }
    }
    fetch(url, { signal: abort.signal }).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new TypeError('http')))).then((data) => {
      if (dead) return
      const geo = parse(name, data)
      const s = geo.boundingBox!.getSize(new THREE.Vector3())
      show(geo)
      setSize([s.x, s.y, s.z].map((x) => Math.round(x)).join(' × '))
      setState('ok')
    }).catch((e: unknown) => { if (!dead) setState(e instanceof TypeError ? 'offline' : 'bad') })
    return () => { dead = true; abort.abort(); stop() }
  }, [url, name, attempt])

  return createPortal(
    <div ref={box} className="jaw3d lab-stl" role="dialog" aria-modal="true" aria-label={name}>
      <div className="jaw3d-stage">
        <div className="jaw3d-bar">
          <div><h2>{name}</h2>{size && <p className="num">{t('size', { size })}</p>}</div>
          <button ref={shut} type="button" className="jaw3d-close" onClick={onClose} aria-label={t('shut')}>✕</button>
        </div>
        <div className="jaw3d-view">
          <canvas ref={canvas} className="jaw3d-canvas" role="img" aria-label={t('stl', { name })} hidden={state !== 'ok'} />
          {state === 'loading' && <p className="jaw3d-loading" role="status">{t('reading')}</p>}
          {(state === 'bad' || state === 'offline') && <p className="jaw3d-loading" role="alert">{t(state === 'bad' ? 'badFile' : 'noNet')}</p>}
        </div>
        <div className="jaw3d-modes">
          {state === 'ok' && <button type="button" onClick={() => home.current()}>{t('whole')}</button>}
          {state === 'offline' && <button type="button" onClick={() => { setState('loading'); setAttempt((n) => n + 1) }}>{t('again')}</button>}
        </div>
        {state === 'ok' && <p className="jaw3d-hint">{t('turn')}</p>}
      </div>
    </div>,
    document.body,
  )
}
