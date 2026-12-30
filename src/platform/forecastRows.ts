import type { Schemas } from '../api/client'

/** Тариф из формы; maxDoctors null — без предела (последний). */
export type PriceRow = { name: string; monthSom: number; maxDoctors: number | null }

/** Тариф и цена каждой клиники по числу врачей (0 врачей — как один), со скидкой; сомы целые. */
export function forecastRows(clinics: Schemas['TariffForecastClinicSize'][], tariffs: PriceRow[], discount: number, ai: Map<number, number>) {
  return clinics.map((c) => {
    const tariff = tariffs.find((t) => t.maxDoctors == null || c.doctors <= t.maxDoctors)
    return {
      ...c, tariff: tariff?.name ?? '—', priceSom: Math.round((tariff?.monthSom ?? 0) * (100 - discount) / 100), aiSom: ai.get(c.clinicId) ?? 0,
    }
  })
}
