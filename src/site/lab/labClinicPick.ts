import { useEffect, useState } from 'react'

import type { Schemas } from '../../api/client'
import { getJson, shortName } from '../web'
import { matches } from './labListTexts'

export type TishClinic = Schemas['LabClientViewsTishClinic']
/** Выбрали клинику Tish; doctor — конкретный врач, если известен. */
export type Picked = { clinic: TishClinic; doctor?: string }

const MAX = 5

/** Подходящие клиники; дальше — врачи: ищут и так и так. Ничего не написали — первые клиники каталога. */
export function found(clinics: TishClinic[], query: string): Picked[] {
  const q = query.trim()
  if (!q) return clinics.slice(0, MAX).map((clinic) => ({ clinic }))
  const byName = clinics.filter((c) => matches(q, c.name)).map((clinic): Picked => ({ clinic }))
  const byDoctor = clinics.flatMap((clinic) => clinic.doctors.filter((d) => matches(q, d)).map((doctor): Picked => ({ clinic, doctor })))
  return [...byName, ...byDoctor].slice(0, MAX)
}

/** Как клиника будет записана у лаборатории: «Улыбка» или «Улыбка · Айбек Т.». */
export const pickedName = ({ clinic, doctor }: Picked) => (doctor ? `${clinic.name} · ${shortName(doctor)}` : clinic.name).slice(0, 80)

/** Каталог один на кабинет: форма открывается часто, клиники меняются редко. */
let cache: Promise<TishClinic[]> | null = null
export function useTishClinics(): TishClinic[] {
  const [list, setList] = useState<TishClinic[]>([])
  useEffect(() => {
    let live = true
    cache ??= getJson<Schemas['LabClientViewsTishClinic'][]>('/web/l/clinics').then((r) => {
      if (!r.data?.length) cache = null // не ответил или пусто — в следующий раз спросим снова
      return r.data ?? []
    })
    void cache.then((l) => { if (live) setList(l) })
    return () => { live = false }
  }, [])
  return list
}
