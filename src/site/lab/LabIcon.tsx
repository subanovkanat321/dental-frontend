import { LineIcon, type LineIconName } from '../../layout/LineIcon'

export type LabIconName = LineIconName

/** Значок кабинета лаборатории: рисунки общие с приложением пациента (layout/LineIcon), класс — свой. */
export function LabIcon({ name, size = 20 }: { name: LabIconName; size?: number }) {
  return <LineIcon name={name} size={size} className="lab-ico" />
}
