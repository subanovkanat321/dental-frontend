import { useContext } from 'react'

import { NavContext } from '../layout/useSection'
import { SearchIcon } from './SearchIcon'

/**
 * Лупа в шапке телефона — открывает поиск по приложению (src/search). Стоит рядом с 🔔 на главном экране и справа в строке
 * «Раздел · Подраздел ▾»; ещё вход — «Ещё → Поиск». На компьютере — поле «Поиск» в меню и ⌘K.
 */
export function PhoneSearchButton({ className = '' }: { className?: string }) {
  const nav = useContext(NavContext)
  if (!nav?.openSearch) return null
  return (
    <button type="button" className={`phone-search ${className}`.trim()} aria-haspopup="dialog" aria-label="Поиск по Tish" onClick={nav.openSearch}>
      <SearchIcon />
    </button>
  )
}
