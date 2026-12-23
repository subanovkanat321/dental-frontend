import './talk.css'

/** Значок голосового помощника — микрофон, линейный, как остальные значки приложения. */
export function TalkIcon() {
  return (
    <svg className="talk-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.8}
      strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7" />
    </svg>
  )
}
