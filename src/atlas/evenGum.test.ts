import * as THREE from 'three'
import { expect, it } from 'vitest'

import { followTeeth } from './engine/realBracesScene'

it('десна едет за сдвинутым зубом и возвращается, дальняя стоит на месте', () => {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.1, 0, 0, 5, 0, 0], 3))
  geo.setIndex([0, 1, 2])
  const neck = new THREE.Vector3(), body = new THREE.Object3D()
  const move = followTeeth(geo, [{ neck, body }])
  body.position.set(0, 0, 0.5)
  move()
  const p = geo.getAttribute('position')
  expect(p.getZ(0)).toBeCloseTo(0.5)
  expect(p.getZ(2)).toBe(0)
  body.position.set(0, 0, 0)
  move()
  expect(p.getZ(0)).toBe(0)
})
