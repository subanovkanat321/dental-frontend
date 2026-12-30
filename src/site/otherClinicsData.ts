import { useEffect, useState } from 'react'

import type { Schemas } from '../api/client'
import { distanceKm, type GeoPoint } from '../lib/catalogFilter'
import { matchesQuery } from '../lib/clinicSearch'
import { getJson } from './web'

export type OtherClinic = Schemas['OtherClinicsOtherClinic']
export type OtherRow = { c: OtherClinic; km: number | null }

/** Клиники, которых ещё нет в Tish; показ выключен владельцем, пока грузится или ошибка — пусто. */
export function useOtherClinics(): OtherClinic[] {
  const [all, setAll] = useState<OtherClinic[]>([])
  useEffect(() => {
    void getJson<OtherClinic[]>('/web/clinics/others').then(({ data }) => setAll(data ?? []))
  }, [])
  return all
}

/** Поиск и город — общие со списком клиник Tish; «Рядом со мной» — ближе выше, без точки на карте — в конце. */
export function otherRows(all: OtherClinic[], query: string, city: string, near: GeoPoint | null): OtherRow[] {
  const rows = all.filter((c) => (!city || c.city === city) && matchesQuery([c.name, c.address, c.city], query))
    .map((c) => ({ c, km: near && c.lat != null && c.lon != null ? distanceKm(near, { lat: c.lat, lon: c.lon }) : null }))
  return near ? rows.sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity)) : rows
}
