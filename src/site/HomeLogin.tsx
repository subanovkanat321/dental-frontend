import { useEffect, useId, useRef, useState } from 'react'

import { LAB_CABINET, LAB_SIGNUP } from '../lib/brand'
import { homeSignupLink } from '../lib/referral'
import { LineIcon, type LineIconName } from '../layout/LineIcon'
import type { SiteLang } from './web'

type Way = readonly [title: string, hint: string]
type Texts = {
  enter: string; who: string; patient: Way; clinic: Way; lab: Way
  /** «Ещё нет кабинета? Зарегистрируйте: [Клинику] [Лабораторию]» */
  none: string; newClinic: string; newLab: string
}

const TEXTS: Record<SiteLang, Texts> = {
  ru: {
    enter: 'Вход', who: 'Кто входит?', patient: ['Пациент', 'Мои записи, зубы и план лечения'],
    clinic: ['Клиника', 'Врачи, регистратура, руководитель'], lab: ['Лаборатория', 'Зубные техники и руководитель'],
    none: 'Ещё нет кабинета? Зарегистрируйте:', newClinic: 'Клинику', newLab: 'Лабораторию',
  },
  ky: {
    enter: 'Кирүү', who: 'Ким кирет?', patient: ['Бейтап', 'Жазылууларым, тиштерим жана дарылоо планы'],
    clinic: ['Клиника', 'Дарыгерлер, регистратура, жетекчи'], lab: ['Лаборатория', 'Тиш техниктери жана жетекчи'],
    none: 'Кабинетиңиз жокпу? Каттаңыз:', newClinic: 'Клиниканы', newLab: 'Лабораторияны',
  },
  en: {
    enter: 'Log in', who: 'Who is logging in?', patient: ['Patient', 'My visits, teeth and treatment plan'],
    clinic: ['Clinic', 'Dentists, front desk, manager'], lab: ['Dental lab', 'Technicians and manager'],
    none: 'No account yet? Register:', newClinic: 'Clinic', newLab: 'Dental lab',
  },
}

/**
 * «Вход» в шапке главной с выбором, кто входит (2026-12-28, владелец: «на основном сайте вход для лабораторий сделай
 * заметнее или для клиники / лаборатории»): раньше кнопка вела только сотрудников клиник, а лаборатория искала свой вход в
 * строке под шапкой. «Пациент» — только на телефоне: на компьютере рядом стоит «Мой кабинет» (home.css).
 * Обычное раскрытие, не role=menu: внутри ссылки, Tab идёт по ним сам. Escape, нажатие мимо и уход фокуса — закрывают.
 */
export function HomeLogin({ lang }: { lang: SiteLang }) {
  const t = TEXTS[lang]
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const panel = useId()
  useEffect(() => {
    if (!open) return
    const outside = (e: Event) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      button.current?.focus()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  const way = (href: string, icon: LineIconName, [title, hint]: Way, only = '') => (
    <li className={only}>
      <a className="home-enter-way" href={href}>
        <span className="home-enter-ico" aria-hidden="true"><LineIcon name={icon} /></span>
        <span><strong>{title}</strong><small>{hint}</small></span>
        <span className="home-enter-go" aria-hidden="true"><LineIcon name="next" /></span>
      </a>
    </li>
  )
  return (
    <div ref={root} className="home-enter">
      <button ref={button} type="button" className="home-btn home-login" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)}>
        {t.enter}<span className="home-enter-caret" aria-hidden="true"><LineIcon name="next" /></span>
      </button>
      <div id={panel} className="home-enter-panel" hidden={!open} role="group" aria-label={t.who}>
        <p className="home-enter-who" aria-hidden="true">{t.who}</p>
        <ul>
          {way('/my', 'user', t.patient, 'home-enter-patient')}
          {way('/login', 'tooth', t.clinic)}
          {way(LAB_CABINET, 'crown', t.lab)}
        </ul>
        <p className="home-enter-new">
          <span>{t.none}</span> <a className="home-btn" href={homeSignupLink('header')}>{t.newClinic}</a> <a className="home-btn" href={LAB_SIGNUP}>{t.newLab}</a>
        </p>
      </div>
    </div>
  )
}
