import type { ReactNode } from 'react'

/**
 * Раздел страницы: без своего фона (фон общий у всей страницы, как у olio.kg), контент — колонка 1120px по центру или узкая
 * 720px (narrow: цены, вопросы — чтобы строки не растягивались). id — якорь навигации; появляется плавно (.cs-reveal).
 */
export function Band({ id, labelledBy, className, children, as = 'section', bandRef, narrow = false }: {
  id?: string; labelledBy?: string; className?: string; children: ReactNode; as?: 'section' | 'div'
  bandRef?: React.Ref<HTMLElement>; narrow?: boolean
}) {
  const Tag = as
  return (
    <Tag className={['cs-band', className].filter(Boolean).join(' ')} id={id} aria-labelledby={labelledBy}
      ref={bandRef as React.Ref<HTMLElement & HTMLDivElement>}>
      <div className={`cs-wrap${narrow ? ' narrow' : ''} cs-reveal`}>{children}</div>
    </Tag>
  )
}

/** Заголовок раздела: бейдж-«кикер» над ним, сам h2 и подзаголовок (lead); справа — необязательное действие. */
export function SectionHead({ id, eyebrow, title, lead, children }: { id: string; eyebrow?: string; title: string; lead?: string; children?: ReactNode }) {
  return (
    <div className="cs-head">
      <div>
        {eyebrow && <p className="cs-eyebrow" aria-hidden="true">{eyebrow}</p>}
        <h2 id={id}>{title}</h2>
        {lead && <p className="cs-lead">{lead}</p>}
      </div>
      {children}
    </div>
  )
}
