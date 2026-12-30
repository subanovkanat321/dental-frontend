import { SCREW_TURNS } from './implantParts'

/**
 * Сборка импланта (2026-12-30, по видео Dentra «What holds the crown in place?»): что где стоит на доле пути p.
 * 0 — всё врозь, 1 — собрано. Считается отдельно от three.js, чтобы проверить тестом: винт не вкручивается раньше,
 * чем сел абатмент, а оборотов ровно столько, сколько позволяет шаг резьбы.
 */
export const KINDS = ['tapered', 'straight', 'ceramic', 'short', 'narrow', 'wide'] as const
export type ImplantKind = typeof KINDS[number]
export type AssemblyStage = 'abutment' | 'screw' | 'crown' | 'done'

/** Сколько оборотов делает винт до упора. */
export const TURNS = 4.8
/** Границы шагов: абатмент, винт, коронка. */
const ABUTMENT_IN = 0.24, SCREW_IN = 0.72
/** Доля шага «винт», пока он только опускается в шахту и ещё не крутится. */
const DROP = 0.35

export const stageOf = (p: number): AssemblyStage => p >= 0.999 ? 'done' : p < ABUTMENT_IN ? 'abutment' : p < SCREW_IN ? 'screw' : 'crown'

const ease = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t) }
const part = (p: number, from: number, to: number) => Math.min(1, Math.max(0, (p - from) / (to - from)))

/** Размеры частей: height — столбик абатмента, stub — его ножка в гнезде, screw — длина винта, crown — высота коронки. */
export type Sizes = { height: number; stub: number; screw: number; crown: number }

/** Насколько каждая часть приподнята над своим местом и сколько винт уже повернулся. */
export function placesAt(p: number, s: Sizes): { abutment: number; screw: number; crown: number; turns: number } {
  const gap = s.height * 0.35
  const up = { abutment: s.stub + gap, screw: s.stub + s.screw + gap * 1.4, crown: s.stub + s.screw * 1.25 + s.height * 0.9 + gap }
  const seated = ease(part(p, 0, ABUTMENT_IN))
  const abutment = up.abutment * (1 - seated)
  const drop = ease(part(p, ABUTMENT_IN, ABUTMENT_IN + (SCREW_IN - ABUTMENT_IN) * DROP))
  // Крутится ровно: рывок в конце выглядел бы как срыв резьбы
  const turned = part(p, ABUTMENT_IN + (SCREW_IN - ABUTMENT_IN) * DROP, SCREW_IN)
  const thread = TURNS * s.screw / SCREW_TURNS
  // Пока садится абатмент, винт и коронка опускаются вместе с ним — расстояние между частями то же
  const high = up.screw - up.abutment * seated
  const screw = thread * (1 - turned) + (high - thread) * (1 - drop)
  const crownHigh = up.crown - up.abutment * seated
  const crown = p < SCREW_IN ? crownHigh + (s.crown * 0.9 - crownHigh) * ease(part(p, ABUTMENT_IN, SCREW_IN)) : s.crown * 0.9 * (1 - ease(part(p, SCREW_IN, 1)))
  return { abutment, screw, crown, turns: TURNS * turned }
}
