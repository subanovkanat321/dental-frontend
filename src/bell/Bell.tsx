import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { createPortal } from 'react-dom'

import { useBack } from '../lib/back'
import { CloseButton } from '../layout/SheetHead'
import { EmptyState } from '../layout/EmptyState'
import { Loading } from '../layout/Loading'
import { useSwipeDown } from '../layout/useSwipeDown'
import { useMarkRead, useNotices, type Notice } from './api'
import { ago } from './ago'
import { noticeTarget } from './target'
import './bell.css'

/** Иконка по виду уведомления (вид ставит сервер: Bell.Kind бэкенда). */
const KIND_ICON: Record<string, string> = {
  BOOKING: '📅', REVIEW: '⭐', TASK: '✅', LAB: '🧪', STOCK: '📦', MONEY: '💳', DIGEST: '📋', MESSAGE: '💬', OTHER: '🔔',
}

/** Колокольчик — линией, как остальные значки меню (24×24, stroke 1.8). */
export function BellIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 2h-15z" /><path d="M10 20.5a2 2 0 0 0 4 0" />
    </svg>
  )
}

/**
 * 🔔 Уведомления за 30 дней (V278 бэкенда): всё, что Tish прислал этому сотруднику в приложение или в Telegram.
 * Компьютер — карточка под колокольчиком в меню (в свёрнутом меню — справа от него), телефон — лист снизу (колокольчик
 * вверху экрана, bell/PhoneBell).
 * Нажали уведомление — прочитано и переход туда, о чём оно (тот же адрес, что у кнопки бота: lib/deepLink; без ссылки —
 * раздел по виду, bell/target.ts).
 */
export function BellPanel({ anchor, phone, onOpen, onClose }: {
  anchor: RefObject<HTMLElement | null>
  phone: boolean
  /** Перейти по ссылке уведомления («appointment=12&doctor=3») */
  onOpen: (link: string) => void
  onClose: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const list = useNotices(true)
  const mark = useMarkRead()
  useBack(onClose)
  useSwipeDown(ref, phone ? onClose : null)
  // Компьютер: под колокольчиком (свёрнутое меню — справа от него), в пределах окна
  useLayoutEffect(() => {
    const el = ref.current
    const a = anchor.current
    if (phone || !el || !a) return
    const r = a.getBoundingClientRect()
    const narrow = a.closest('.shell.narrow') != null
    el.style.left = `${narrow ? r.right + 8 : r.left}px`
    el.style.top = `${narrow ? r.top : r.bottom + 6}px`
    el.style.visibility = 'visible'
  }, [anchor, phone])
  // Нажатие мимо и Esc закрывают (компьютер); лист телефона закрывает фон, свайп и «назад»
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    const onDown = (e: PointerEvent) => {
      const t = e.target
      if (phone || !(t instanceof Node) || ref.current?.contains(t) || anchor.current?.contains(t)) return
      onClose()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [anchor, phone, onClose])
  const { unread, body } = useBellBody(list, mark, (n) => {
    onClose()
    onOpen(noticeTarget(n))
  })
  const card = (
    <div ref={ref} className={phone ? 'more-card bell-card' : 'pop-menu bell-card'} role="dialog" aria-label="Уведомления"
      style={phone ? undefined : { visibility: 'hidden' }} onClick={(e) => e.stopPropagation()}>
      <div className="bell-head">
        <h2>Уведомления</h2>
        {unread > 0 && (
          <button type="button" className="btn link bell-all" disabled={mark.isPending} onClick={() => mark.mutate(null)}>Прочитать все</button>
        )}
        <CloseButton onClick={onClose} />
      </div>
      {body}
    </div>
  )
  return phone ? <div className="more-sheet bell-sheet" onClick={onClose}>{card}</div> : createPortal(card, document.body)
}

/**
 * Список уведомлений — общий у карточки (компьютер), листа (колокольчик в шапке расписания на телефоне) и страницы
 * «‹ Уведомления» из сетки «Ещё». Нажали уведомление — прочитано, дальше `picked` (переход туда, о чём оно).
 */
function useBellBody(list: ReturnType<typeof useNotices>, mark: ReturnType<typeof useMarkRead>, picked: (n: Notice) => void) {
  const items = list.data?.pages.flatMap((p) => p.items ?? []) ?? []
  const unread = list.data?.pages[0]?.unread ?? 0
  const open = (n: Notice) => {
    if (!n.read) mark.mutate(n.id)
    // Каждое уведомление ведёт куда-то: своя ссылка или раздел по виду (bell/target.ts); '' — главный экран
    picked(n)
  }
  const body = (
    <div className="bell-body">
      {list.isPending ? <Loading />
        : list.isError ? <p className="error bell-pad">Не удалось загрузить уведомления: {list.error.message}</p>
        : items.length === 0 ? <EmptyState compact title="Уведомлений пока нет">Здесь будут все уведомления Tish за 30 дней — и из приложения, и из Telegram.</EmptyState>
        : (
          <ul className="bell-list">
            {items.map((n) => (
              <li key={n.id}>
                <button type="button" className={n.read ? 'bell-item' : 'bell-item unread'} onClick={() => open(n)}
                  aria-label={`${n.read ? '' : 'Новое. '}${n.title ?? ''}: ${n.body ?? ''}`}>
                  <span className="bell-ico" aria-hidden="true">{KIND_ICON[n.kind ?? ''] ?? KIND_ICON.OTHER}</span>
                  <span className="bell-text">
                    <span className="bell-title"><strong>{n.title}</strong>{n.createdAt && <time dateTime={n.createdAt}>{ago(n.createdAt)}</time>}</span>
                    <span className="bell-msg">{n.body}</span>
                  </span>
                  {!n.read && <span className="bell-dot" aria-hidden="true" />}
                </button>
              </li>
            ))}
          </ul>
        )}
      {list.hasNextPage && (
        <button type="button" className="btn bell-more" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
          {list.isFetchingNextPage ? 'Загрузка…' : 'Показать ещё'}
        </button>
      )}
    </div>
  )
  return { unread, body }
}
