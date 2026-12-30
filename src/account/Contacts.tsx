import { usePlatformInfo } from '../api/platform'
import { ContactLinks } from '../lib/ContactLinks'

/** Написать команде Tish: Telegram, WhatsApp (если задан), почта — из «Сведений о платформе». Телефона нет (владелец 2026-12-30: «позвонить вообще не надо»). */
export function DeveloperContacts() {
  const info = usePlatformInfo().data
  if (!info?.supportUrl && !info?.supportWhatsapp && !info?.supportEmail) {
    return <p className="hint">Контакты команды Tish пока не заданы — напишите обращение: «Помощь» → «Написать в поддержку».</p>
  }
  return (
    <div className="actions">
      {info.supportUrl && <a className="btn primary" href={info.supportUrl} target="_blank" rel="noopener noreferrer">Разработчикам в Telegram</a>}
      <ContactLinks className={null} whatsapp={info.supportWhatsapp} />
      {info.supportEmail && <a className="btn" href={`mailto:${info.supportEmail}`}>Написать на почту</a>}
    </div>
  )
}
