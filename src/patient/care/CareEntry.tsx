import './care.css'

/** Вход в экран карточкой: значок, заголовок, подпись и «›» — «🦷 Мои зубы», «🪥 Чистка зубов», тема для чтения. */
export function CareEntry({ icon, title, hint, onClick, label }: { icon: string; title: string; hint?: string; onClick: () => void; label?: string }) {
  return (
    <button type="button" className="care-entry" onClick={onClick} aria-label={label}>
      <span className="care-entry-icon" aria-hidden="true">{icon}</span>
      <span className="care-entry-text">
        <strong>{title}</strong>
        {hint && <span className="hint">{hint}</span>}
      </span>
      <span className="chevron" aria-hidden="true">›</span>
    </button>
  )
}
