import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'

import { logout, type Schemas } from '../api/client'
import { TISH_INSTAGRAM, TISH_INSTAGRAM_NAME } from '../lib/brand'
import { useBack } from '../lib/back'
import { openHelpChat } from '../lib/helpChat'
import { VOICE_NAME } from '../voice/persona'
import { appSpeaker } from '../voice/speaker'
import { useWakeAvailable, useWakeSetting } from '../voice/useWake'
import { setWakeEnabled } from '../voice/wake'
import { openMine } from '../lib/route'
import { openLink, telegram } from '../lib/telegram'
import { openChannel } from '../community/intent'
import { HELP_ITEMS, ME_ITEMS } from '../settings/items'
import { startTour } from '../tour/state'
import { useTipsOff, useTipsState } from '../tips/state'
import { useSwipeDown } from './useSwipeDown'
import { Icon } from './Icon'
import { initials, roleAndClinic, useWhoAmI } from './me'
import { switchClinic, useMyClinics } from './myClinics'
import '../settings/clinics.css'

type Me = Schemas['BookingViewsMe']

/** Кружок с фото врача или инициалами — блок «Я» внизу меню и шапка его листа. */
export function Avatar({ me, size = 'md' }: { me: Me; size?: 'md' | 'lg' }) {
  const { name, photo } = useWhoAmI(me)
  return photo
    ? <img className={`me-avatar ${size}`} src={photo} alt="" />
    : <span className={`me-avatar ${size}`} aria-hidden="true">{name === 'Без имени' ? <MiniIcon d={ME_ICON_PERSON} /> : initials(name)}</span>
}

/**
 * Меню блока «Я» или «Помощи». Компьютер — карточка над кнопкой (в свёрнутом меню — справа от неё),
 * телефон — лист снизу, как «Ещё». Закрывается нажатием мимо, Esc и «назад» телефона.
 */
export function MenuPanel({ label, anchor, below, phone, head, onClose, children }: {
  label: string
  /** Кнопка, к которой привязана карточка (компьютер) */
  anchor: RefObject<HTMLElement | null>
  /** Кнопка вверху страницы — карточка под ней, а не над ней */
  below?: boolean
  phone: boolean
  /** Шапка листа (телефон) */
  head?: ReactNode
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  useBack(onClose)
  // Телефон: лист снизу — потянуть вниз, закрыть
  useSwipeDown(ref, phone ? onClose : null)
  // Место карточки — от кнопки, прямо в стиле (до отрисовки на экране, без лишнего прохода React)
  useLayoutEffect(() => {
    const el = ref.current
    const a = anchor.current
    if (phone || !el || !a) return
    const r = a.getBoundingClientRect()
    if (below) {
      el.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - el.offsetWidth - 8))}px`
      el.style.top = `${r.bottom + 6}px`
      el.style.maxHeight = `${Math.max(160, window.innerHeight - r.bottom - 22)}px`
      el.style.visibility = 'visible'
      return
    }
    // Обычное меню — над кнопкой, вровень с её левым краем; свёрнутое — справа от иконки, низом по ней
    const narrow = a.closest('.shell.narrow') != null
    el.style.left = `${narrow ? r.right + 8 : r.left}px`
    const bottom = Math.max(8, window.innerHeight - (narrow ? r.bottom : r.top - 6))
    el.style.bottom = `${bottom}px`
    // Высота — только до верха окна: иначе длинное меню уходило за край, и первый пункт было не достать (2026-12-25)
    el.style.maxHeight = `${Math.max(160, window.innerHeight - bottom - 16)}px`
    el.style.visibility = 'visible'
  }, [anchor, below, phone])
  useEffect(() => {
    if (phone) return
    const onDown = (e: PointerEvent) => {
      const t = e.target
      if (t instanceof Node && (ref.current?.contains(t) || anchor.current?.contains(t))) return
      onClose()
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [phone, anchor, onClose])
  // Компьютер: первый пункт — в фокус, с клавиатуры сразу листать Tab-ом (на телефоне фокус выглядел бы выбранным пунктом)
  useEffect(() => { if (!phone) ref.current?.querySelector<HTMLElement>('.menu-item')?.focus({ preventScroll: true }) }, [phone])
  if (phone) {
    return (
      <div className="more-sheet menu-sheet" role="dialog" aria-label={label} onClick={onClose}>
        <div ref={ref} className="more-card" onClick={(e) => e.stopPropagation()}>
          <div className="sub-sheet-head">
            {head}
            <button type="button" className="sub-sheet-close" aria-label="Закрыть" onClick={onClose}>✕</button>
          </div>
          {children}
        </div>
      </div>
    )
  }
  return createPortal(
    <div ref={ref} className="pop-menu" role="dialog" aria-label={label} style={{ visibility: 'hidden' }}>
      {children}
    </div>,
    document.body,
  )
}

/** Пункт меню «Я» / «Помощи»: значок или эмодзи, подпись, мелкая подсказка. */
function Item({ icon, title, hint, external, tone, chevron, onClick }: { icon: ReactNode; title: string; hint?: string; external?: boolean; tone?: string; chevron?: boolean; onClick: () => void }) {
  return (
    <button type="button" className="menu-item" data-icon={tone} aria-label={chevron && hint ? `${title} — ${hint}` : undefined} onClick={onClick}>
      <span className="menu-ico" aria-hidden="true">{icon}</span>
      <span className="menu-text"><span className="menu-title">{title}</span>{hint && <span className="menu-hint">{hint}</span>}</span>
      {/* «Внешняя ссылка» — линией и серым: эмодзи ↗ на iPhone рисовался синей плашкой */}
      {external && <span className="menu-out" aria-hidden="true"><MiniIcon d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></span>}
      {chevron && !external && <span className="menu-chev" aria-hidden="true">›</span>}
    </button>
  )
}

/** Значки пунктов «Я» и «Помощи» — линейные, у каждого приглушённый оттенок по смыслу (`data-icon`, crm.css; DESIGN.md → Colors). */
const ME_ICON: Record<string, ReactNode> = {
  profile: <MiniIcon d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c.9-4 4-6 8-6s7.1 2 8 6" />,
  // Столбики — «Мои цифры»
  stats: <MiniIcon d="M4 20h16M7 16v-5M12 16V6M17 16v-8" />,
  // Кошелёк — «Моя зарплата»
  salary: <MiniIcon d="M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a1 1 0 0 1-1-1V6a2 2 0 0 1 2-2h11v3M16 13.5h.01" />,
  // Мишень — «Цели врачей»
  goals: <MiniIcon d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01" />,
  appearance: <MiniIcon d="M12 3a9 9 0 1 0 0 18c1 0 1.6-.8 1.6-1.6 0-.5-.2-.8-.5-1.1-.3-.3-.5-.7-.5-1.1 0-.9.7-1.6 1.6-1.6H16a5 5 0 0 0 5-5c0-4.2-4-7.6-9-7.6zM7.5 12.5h.01M9.5 8h.01M14.5 8h.01" />,
  notifications: <MiniIcon d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4" />,
  calendar: <MiniIcon d="M3 5h18v16H3zM3 10h18M8 3v4M16 3v4" />,
  // Здания — «Мои клиники»
  clinics: <MiniIcon d="M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 9h4a1 1 0 0 1 1 1v11M3 21h18M8 8h3M8 12h3M8 16h3" />,
  install: <MiniIcon d="M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM11 18h2" />,
  logout: <MiniIcon d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 8l-4 4 4 4M6 12h10" />,
  chat: <Icon name="help" />,
  guide: <MiniIcon d="M12 6.5C10 5 7.2 4.5 3 5v13.5c4.2-.5 7 0 9 1.5 2-1.5 4.8-2 9-1.5V5c-4.2-.5-7 0-9 1.5zM12 6.5V20" />,
  support: <MiniIcon d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM5.6 5.6l4.3 4.3M14.1 14.1l4.3 4.3M18.4 5.6l-4.3 4.3M9.9 14.1l-4.3 4.3" />,
  survey: <MiniIcon d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3" />,
  privacy: <MiniIcon d="M5 11h14v10H5zM8 11V8a4 4 0 0 1 8 0v3" />,
  // Лампочка — «Совет дня»
  tips: <MiniIcon d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z" />,
  tour: <MiniIcon d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15.5 8.5l-2 5-5 2 2-5z" />,
  // Кадр с треугольником «играть» — «Обучающие видео»
  video: <MiniIcon d="M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM10 9l5 3-5 3z" />,
  // Микрофон — «Альтрон», разговор голосом
  talk: <MiniIcon d="M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7" />,
  instagram: <MiniIcon d="M4 4h16v16H4zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM17 7h.01" />,
  // «👥» — линией, как остальные значки меню
}

/** Человек — в кружке, пока имени нет (вместо «БИ» от «Без имени») */
const ME_ICON_PERSON = 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c.9-4 4-6 8-6s7.1 2 8 6'

function MiniIcon({ d }: { d: string }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
  )
}

/**
 * Пункты блока «Я»: мой профиль, оформление, уведомления, календарь (у врача с креслом), установить
 * приложение и «Выйти» (только на сайте — в Telegram выходить не из чего).
 */
export function MeMenuItems({ me, onPick }: { me: Me; onPick: () => void }) {
  return (
    <>
      <ClinicSwitch me={me} onPick={onPick} />
      {ME_ITEMS.filter((i) => !i.hidden && i.show(me)).map((i) => (
        <Item key={i.key} icon={ME_ICON[i.key]} tone={i.key} title={i.title} onClick={() => { onPick(); openMine('me', i.key) }} />
      ))}
      {!telegram() && (
        <>
          <hr className="menu-sep" />
          <Item icon={ME_ICON.logout} tone="logout" title="Выйти" onClick={() => { onPick(); void logout() }} />
        </>
      )}
    </>
  )
}

/**
 * Переключатель клиник (ADR 0017 бэкенда) — первым в меню «Я», только у врача, который работает в нескольких клиниках
 * Tish одним входом. Нажатие — переход и загрузка приложения заново в выбранной клинике.
 */
export function ClinicSwitch({ me, onPick }: { me: Me; onPick: () => void }) {
  const clinics = useMyClinics(me).data?.clinics ?? []
  const [error, setError] = useState('')
  if (clinics.length < 2) return null
  return (
    <div className="clinic-switch" role="group" aria-label="Мои клиники">
      {clinics.map((c, i) => (
        <Item key={c.clinicId} icon={<span className="clinic-dot" data-tone={i % 4} />} tone="clinics" title={c.clinicName}
          hint={c.current ? 'Вы здесь' : 'Перейти в эту клинику'}
          onClick={() => {
            if (c.current) return onPick()
            setError('')
            switchClinic(c.clinicId).catch((e: unknown) => setError(e instanceof Error ? e.message : 'Не получилось перейти'))
          }} />
      ))}
      {error && <p className="error" role="alert">{error}</p>}
      <hr className="menu-sep" />
    </div>
  )
}

/**
 * Пункты «Помощи»: первым — «Написать в поддержку», затем руководство,
 * конфиденциальность, «Пройти тур ещё раз» и Instagram Tish (ссылка наружу).
 */
export function HelpMenuItems({ me, onChat, onPick }: { me: Me; onChat: () => void; onPick: () => void }) {
  const wakeOn = useWakeSetting()
  const wakeReady = useWakeAvailable()
  return (
    <>
      {/* Сотруднику клиники помощник — одна круглая кнопка Tish AI: ни «Спросить помощника», ни «Альтрон — голосом» здесь не
          повторяем (владелец 2026-12-30). Пункт — только тем, у кого этой кнопки нет: вошёл без клиники */}
      {!me.doctor && <Item icon={ME_ICON.chat} tone="chat" title="Спросить помощника" hint="Чат: ответит сразу, не знает — передаст команде Tish" onClick={() => { onPick(); onChat() }} />}
      {HELP_ITEMS.filter((i) => !i.hidden && i.show(me)).map((i) => (
        <Item key={i.key} icon={ME_ICON[i.key]} tone={i.key} title={i.title} onClick={() => { onPick(); openMine('help', i.key) }} />
      ))}
      {/* Обучающие ролики закреплены в «Сообщество» → «Новости Tish» (2026-12-22): отсюда — сразу к списку названий */}
      {me.doctor && (
        <Item icon={ME_ICON.video} tone="videos" title="Обучающие видео" hint="8 коротких роликов по разделам Tish"
          onClick={() => { onPick(); openChannel('news', true) }} />
      )}
      {me.doctor && wakeReady && (
        <Item icon={ME_ICON.talk} tone="talk" title={wakeOn ? `Не слушать «${VOICE_NAME}»` : `Звать голосом: «${VOICE_NAME}»`}
          hint={wakeOn ? 'Микрофон ждёт имя — выключить' : 'И останавливать ответ словом. Пока Tish открыт; звук не уходит с устройства'}
          onClick={() => { appSpeaker().unlock(); setWakeEnabled(!wakeOn); onPick() }} />
      )}
      {/* Тот же тур, что при первом входе: 4–6 подсказок по главным местам */}
      <Item icon={ME_ICON.tour} tone="tour" title="Пройти тур ещё раз" hint="Подсказки по главным местам Tish" onClick={() => { onPick(); startTour() }} />
      <TipsAgainItem me={me} onPick={onPick} />
      <Item icon={ME_ICON.instagram} tone="instagram" title="Tish в Instagram" hint={`${TISH_INSTAGRAM_NAME} — видео-инструкции`} external
        onClick={() => { onPick(); openLink(TISH_INSTAGRAM) }} />
    </>
  )
}

/**
 * «Показывать советы» — пока «Совет дня» выключен: с 2026-11-30 он выключен у всех по умолчанию (V275 бэкенда, окно
 * поверх расписания мешало), включает сам человек здесь. Сразу на сервер: совет — сегодня, если сегодня ещё не было.
 */
function TipsAgainItem({ me, onPick }: { me: Me; onPick: () => void }) {
  const state = useTipsState(Boolean(me.doctor))
  const again = useTipsOff()
  if (!state.data?.off) return null
  return (
    <Item icon={ME_ICON.tips} tone="tips" title="Показывать советы" hint="«Совет дня» над расписанием — раз в день, короткая подсказка"
      onClick={() => { onPick(); again.mutate(false) }} />
  )
}

/**
 * Телефон: «Я» и «Помощь» из сетки «Ещё» — страницы на весь экран (#/me, #/help), а не листы поверх сетки (2026-12-10,
 * владелец: «почему все другие вкладки сразу открываются, а здесь подвкладки? может тоже одинаково сделаем?»). Шапка
 * «‹ Мои настройки» / «‹ Помощь» — от Shell (MiniHead), те же пункты, что в меню компьютера, — строками. Пункт открывает
 * свой экран новой записью (#/help/guide), «‹ Назад» и «назад» телефона возвращают сюда.
 */
export function MineList({ me, page }: { me: Me; page: 'me' | 'help' }) {
  const { name } = useWhoAmI(me)
  const { role, clinic } = roleAndClinic(me)
  const title = page === 'me' ? 'Мои настройки' : 'Помощь'
  if (page === 'help') {
    return (
      <section className="mine-list" aria-label={title}>
        <h1 className="sr-only">{title}</h1>
        <div className="mine-rows"><HelpMenuItems me={me} onChat={() => openHelpChat()} onPick={noop} /></div>
      </section>
    )
  }
  // «Мои настройки» (2026-12-10, владелец: «не очень выглядит»): карточка «кто я» — нажатием в профиль (имени нет —
  // «Укажите своё имя»), пункты карточкой с подсказкой и «›», «Выйти» — отдельной карточкой внизу
  const unnamed = name === 'Без имени'
  const items = ME_ITEMS.filter((i) => !i.hidden && i.show(me))
  return (
    <section className="mine-list mine-me" aria-label={title}>
      <h1 className="sr-only">{title}</h1>
      <button type="button" className="mine-who-card" aria-label={unnamed ? 'Укажите своё имя — мой профиль' : `${name} — мой профиль`}
        onClick={() => openMine('me', 'profile')}>
        <Avatar me={me} size="lg" />
        <span className="mine-who-text">
          {unnamed ? <strong className="mine-who-ask">Укажите своё имя</strong> : <strong>{name}</strong>}
          <span className="hint">{role} · {clinic}</span>
          {unnamed && <span className="mine-who-why">Его видят коллеги и пациенты в сообщениях клиники</span>}
        </span>
        <span className="menu-chev" aria-hidden="true">›</span>
      </button>
      <ClinicSwitch me={me} onPick={noop} />
      <div className="mine-rows mine-card">
        {items.map((i) => (
          <Item key={i.key} icon={ME_ICON[i.key]} tone={i.key} title={i.title} hint={MINE_HINT[i.key] ?? i.hint} chevron
            onClick={() => openMine('me', i.key)} />
        ))}
      </div>
      {!telegram() && (
        <div className="mine-rows mine-card">
          <button type="button" className="menu-item mine-logout" onClick={() => void logout()}>
            <span className="menu-ico" aria-hidden="true">{ME_ICON.logout}</span>
            <span className="menu-text"><span className="menu-title">Выйти</span></span>
          </button>
        </div>
      )}
    </section>
  )
}

/** Короткие подсказки строк «Моих настроек» на телефоне — одной строкой (полные — в ME_ITEMS, для поиска и компьютера). */
const MINE_HINT: Record<string, string> = {
  profile: 'Имя, телефон, фото',
  stats: 'Приёмы, пациенты, цели месяца',
  goals: 'Цели месяца всех врачей',
  appearance: 'Тема, цвет, размер текста',
  notifications: 'Telegram и уведомления приложения',
  calendar: 'Приёмы в Google или Apple Календаре',
  install: 'Значок Tish на экране телефона',
  clinics: 'Филиалы и другие клиники одним входом',
}

function noop() {}
