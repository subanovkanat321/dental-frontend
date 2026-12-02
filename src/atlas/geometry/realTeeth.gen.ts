// Создано scripts/tooth-meshes.mjs — не править руками: node scripts/tooth-meshes.mjs
/**
 * Размеры настоящих форм зубов (BodyParts3D, src/atlas/models/teeth.glb) в единицах атласа (9 мм), шейка на y = 0:
 * высота коронки (до режущего края или бугров), длина корня, ширина (мезио-дистально, +x — дистально) и
 * толщина (губно-язычно) коронки, сдвиг середины коронки по x.
 */
export const REAL_TEETH = {
  incisorUpperCentral: {
    crownH: 1.208,
    rootLen: 1.775,
    width: 0.959,
    depth: 0.739,
    center: -0.166
  },
  incisorUpperLateral: {
    crownH: 1.255,
    rootLen: 1.923,
    width: 0.88,
    depth: 0.735,
    center: -0.065
  },
  canineUpper: {
    crownH: 1.331,
    rootLen: 2.034,
    width: 0.969,
    depth: 0.908,
    center: -0.067
  },
  premolarUpper: {
    crownH: 0.965,
    rootLen: 2.061,
    width: 0.787,
    depth: 1.013,
    center: -0.002
  },
  molarUpper: {
    crownH: 0.895,
    rootLen: 1.687,
    width: 1.177,
    depth: 1.179,
    center: 0.178
  },
  incisorLower: {
    crownH: 1.153,
    rootLen: 2.077,
    width: 0.624,
    depth: 0.689,
    center: -0.031
  },
  canineLower: {
    crownH: 1.382,
    rootLen: 1.777,
    width: 0.847,
    depth: 0.791,
    center: -0.016
  },
  premolarLower: {
    crownH: 1.043,
    rootLen: 1.602,
    width: 0.867,
    depth: 0.925,
    center: 0.055
  },
  molarLower: {
    crownH: 0.912,
    rootLen: 1.435,
    width: 1.28,
    depth: 1.197,
    center: 0.053
  }
} as const
