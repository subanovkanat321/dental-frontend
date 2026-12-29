import { useId, type ReactNode } from 'react'

import { LAB_CABINET, LAB_PAGE, LAB_SIGNUP } from '../lib/brand'
import { homeSignupLink } from '../lib/referral'
import { LineIcon, type LineIconName } from '../layout/LineIcon'
import { useDropdown } from './useDropdown'
import type { SiteLang } from './web'

type Item = readonly [href: string, text: string]
type Group = { title: string; icon: LineIconName; items: Item[] }

/** Все главы сайта по тому, кто читает. Адреса — те же, что в подвале: новую страницу сайта добавлять в оба места. */
function groups(lang: SiteLang): Group[] {
  const join = homeSignupLink('header')
  if (lang === 'ky') return [
    { title: 'Бейтаптарга', icon: 'user', items: [['/clinics', 'Клиника табуу'], ['/prices', 'Дарылоо баалары'], ['/my', 'Менин кабинетим']] },
    { title: 'Клиникаларга', icon: 'tooth', items: [['/about', 'Tish жөнүндө баары'], ['/tour', 'Программа боюнча тур'], ['/guide', 'Колдонмо'], ['/compare', 'Программаларды салыштыруу'], [join, 'Клиниканы каттоо']] },
    { title: 'Лабораторияларга жана техниктерге', icon: 'crown', items: [[LAB_PAGE, 'Лаборатория кабинети'], [LAB_CABINET, 'Лабораторияга кирүү'], [LAB_SIGNUP, 'Лабораторияны каттоо']] },
    { title: 'Дагы', icon: 'info', items: [['/articles', 'Макалалар'], ['#faq', 'Суроо-жооп'], ['#home-contact-title', 'Байланыш']] },
  ]
  if (lang === 'en') return [
    { title: 'For patients', icon: 'user', items: [['/clinics', 'Find a clinic'], ['/prices', 'Treatment prices'], ['/my', 'My account']] },
    { title: 'For clinics', icon: 'tooth', items: [['/about', 'All about Tish'], ['/tour', 'Product tour'], ['/guide', 'User guide'], ['/compare', 'Compare software'], [join, 'Register a clinic']] },
    { title: 'For labs and technicians', icon: 'crown', items: [[LAB_PAGE, 'Lab workspace'], [LAB_CABINET, 'Lab log in'], [LAB_SIGNUP, 'Register a lab']] },
    { title: 'More', icon: 'info', items: [['/articles', 'Articles'], ['#faq', 'Questions'], ['#home-contact-title', 'Contact us']] },
  ]
  return [
    { title: 'Для пациентов', icon: 'user', items: [['/clinics', 'Найти клинику'], ['/prices', 'Цены на лечение'], ['/my', 'Мой кабинет']] },
    { title: 'Для клиник', icon: 'tooth', items: [['/about', 'Всё о Tish'], ['/tour', 'Тур по программе'], ['/guide', 'Руководство'], ['/compare', 'Сравнить программы'], [join, 'Регистрация клиники']] },
    { title: 'Для лабораторий и техников', icon: 'crown', items: [[LAB_PAGE, 'Кабинет лаборатории'], [LAB_CABINET, 'Вход для лаборатории'], [LAB_SIGNUP, 'Регистрация лаборатории']] },
    { title: 'Ещё', icon: 'info', items: [['/articles', 'Статьи'], ['#faq', 'Вопросы и ответы'], ['#home-contact-title', 'Связаться с нами']] },
  ]
}

const LABEL: Record<SiteLang, string> = { ru: 'Меню: все разделы сайта', ky: 'Меню: сайттын бардык бөлүмдөрү', en: 'Menu: all site sections' }

/**
 * Три полоски в шапке главной — все главы сайта (владелец, 2026-12-28): для пациентов, клиник, лабораторий, тур и остальное.
 * children — переключатель языка: на телефоне в шапке ему уже нет места, он здесь первым (home.css).
 */
export function HomeMenu({ lang, children }: { lang: SiteLang; children?: ReactNode }) {
  const { open, setOpen, root, button } = useDropdown()
  const panel = useId()
  return (
    <div ref={root} className="home-enter home-menu">
      <button ref={button} type="button" className="home-menu-btn" aria-label={LABEL[lang]} title={LABEL[lang]} aria-expanded={open} aria-controls={open ? panel : undefined}
        onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
        </svg>
      </button>
      {open && (
        <nav id={panel} className="home-enter-panel home-menu-panel" aria-label={LABEL[lang]}>
          {children && <div className="home-menu-lang">{children}</div>}
          {groups(lang).map((g) => (
            <section key={g.title}>
              <h2><span className="home-enter-ico" aria-hidden="true"><LineIcon name={g.icon} /></span>{g.title}</h2>
              <ul>{g.items.map(([href, text]) => <li key={href}><a href={href} onClick={() => setOpen(false)}>{text}</a></li>)}</ul>
            </section>
          ))}
        </nav>
      )}
    </div>
  )
}
