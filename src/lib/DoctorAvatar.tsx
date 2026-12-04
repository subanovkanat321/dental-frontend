import { DoctorArt } from './DoctorArt'
import type { ArtDoctor } from './doctorArt'

/**
 * Кружок врача в CRM: фото, а без фото — его рисунок (тот же, что на сайте клиники и в профиле), а не буква.
 * Цвет врача — рамкой кружка: колонку по-прежнему узнать по цвету. Для экранного диктора скрыт — имя рядом текстом.
 */
export function DoctorAvatar({ doc, color, className }: { doc: ArtDoctor & { photoUrl?: string | null }; color?: string; className?: string }) {
  const ring = color ? { boxShadow: `0 0 0 2px ${color}` } : undefined
  const cls = `avatar doctor-avatar${className ? ` ${className}` : ''}`
  return doc.photoUrl
    ? <img className={`${cls} photo`} src={doc.photoUrl} alt="" style={ring} />
    : <span className={`${cls} art`} style={ring} aria-hidden="true"><DoctorArt doc={doc} /></span>
}
