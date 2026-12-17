import type { Schemas } from '../api/client'
import { DoctorFilter, type DoctorOption } from '../layout/DoctorFilter'
import { doctorOptions } from '../layout/doctorOptions'
import { SHARED_OPTION } from './ownerOption'

type Me = Schemas['BookingViewsMe']
type Doctor = Schemas['DoctorView']


/**
 * «Чей склад» в формах склада (приход по накладной, поставка, новый материал, перенос) — тем же списком врачей, что
 * «Чья касса» и «Чьё расписание»: фото или цветной кружок врача, «(я)», ✓ у выбранного (владелец 2026-12-17: «фильтр
 * врачей поменяй» — был голый список имён). Значение как у прежнего Select: '' — общий, иначе id врача строкой.
 */
export function OwnerPick({ me, doctors, value, onChange, readOnly = false }: {
  me: Me
  doctors: readonly Doctor[]
  value: string
  onChange: (value: string) => void
  readOnly?: boolean
}) {
  const options: DoctorOption<number | 'shared'>[] = [SHARED_OPTION, ...doctorOptions(doctors, { me, sub: () => 'склад врача' })]
  return (
    <DoctorFilter label="Чей склад" variant="card" className="stock-owner" options={options} all={false} readOnly={readOnly}
      value={value === '' ? 'shared' : Number(value)} onChange={(v) => onChange(v == null || v === 'shared' ? '' : String(v))} />
  )
}
