import type { Shot } from './aboutShots'

/** Снимок экрана: первый на странице — сразу и с приоритетом, остальные — когда до них докрутят. */
export function Img({ shot, eager, className }: { shot: Shot; eager?: boolean; className?: string }) {
  return <img className={className} src={shot.src} alt={shot.alt} width={shot.w} height={shot.h}
    loading={eager ? 'eager' : 'lazy'} decoding="async" {...(eager ? { fetchPriority: 'high' as const } : {})} />
}

/** Снимок в рамке ноутбука. */
export function Desktop({ shot, eager }: { shot: Shot; eager?: boolean }) {
  return <div className="mock-desktop"><Img shot={shot} eager={eager} /></div>
}

/** Снимок в рамке телефона. */
export function Phone({ shot, eager }: { shot: Shot; eager?: boolean }) {
  return <div className="mock-phone"><Img shot={shot} eager={eager} /></div>
}
