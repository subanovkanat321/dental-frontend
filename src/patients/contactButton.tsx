import { type ReactNode, type RefObject, useState } from 'react'

import { telegram } from '../lib/telegram'
import { isIos } from '../pwa/pwa'
import { nameFromText } from '../schedule/contactText'

type Contact = { name?: string[]; tel?: string[] }
type ContactsNavigator = Navigator & { contacts?: { select: (props: string[], opts?: { multiple?: boolean }) => Promise<Contact[]> } }

/** Записная книжка телефона есть: Chrome на Android и установленное PWA. В Telegram Mini App и на iPhone — нет. */
export const contactsSupported = () => typeof navigator !== 'undefined' && 'contacts' in navigator

/**
 * iPhone в Safari или установленном PWA: записной книжки для сайтов нет, но есть «Автозаполнение контакта» над
 * клавиатурой — включаем его полям имени и номера (autoComplete="name" / "tel"). В Telegram на iPhone автозаполнения нет.
 */
export const iosAutofill = (): boolean => typeof navigator !== 'undefined' && isIos() && telegram() == null

export async function selectContact(onContact: (name: string, raw: string) => boolean | Promise<boolean>) {
  let contact: Contact | undefined
  try {
    [contact] = await (navigator as ContactsNavigator).contacts!.select(['name', 'tel'])
  } catch {
    return
  }
  const tel = contact?.tel?.[0]
  if (tel) await onContact(contact?.name?.[0] ?? '', tel)
}

/** Подсказка круглой кнопки на iPhone: настоящей записной книжки там нет — как достать контакт быстрее всего. */
const IOS_CONTACT_HINT = 'iPhone: в «Контактах» удерживайте номер → «Скопировать», вернитесь и нажмите 👤 ещё раз — номер встанет сам. В Safari можно и «Автозаполнение контакта» над клавиатурой'
const TELEGRAM_CONTACT_HINT = 'В Telegram: Контакты → контакт → «Поделиться контактом» → бот Tish. Или скопируйте номер и нажмите «📋 Вставить номер»'

/**
 * Круглая кнопка с человечком справа в поле номера — «Выбрать из контактов» (2026-11-30, владелец: «как в
 * телефоне»). Android Chrome и PWA — записная книжка (Contact Picker API): имя и номер сразу в форму. iPhone —
 * записной книжки для сайтов нет: кнопка ставит курсор в имя и подсказывает «Автозаполнение контакта» (в Telegram —
 * «Поделиться контактом» боту). Компьютер — кнопки нет. `hint` — показать под полем.
 */
export function useContactButton(onContact: (name: string, raw: string) => boolean | Promise<boolean>, nameRef?: RefObject<HTMLInputElement | null>): { button: ReactNode; hint: ReactNode } {
  const [hint, setHint] = useState('')
  // Каждое нажатие — заново (iPhone, 2026-11-30: «сработало один раз, потом нет»): подсказка перерисовывается (key),
  // а курсор в имени ставится заново — снять фокус и вернуть, иначе уже стоящий в поле курсор не будит
  // «Автозаполнение контакта» над клавиатурой
  const [tap, setTap] = useState(0)
  const android = contactsSupported()
  if (!android && !(typeof navigator !== 'undefined' && isIos())) return { button: null, hint: null }
  const click = async () => {
    if (android) {
      void selectContact(onContact)
      return
    }
    // iPhone (2026-11-30, «выбор контакта не работает»): записной книжки для сайтов нет, а «Автозаполнение» в
    // приложении на экране «Домой» часто не появляется. Поэтому сначала — номер из буфера: скопировали в «Контактах»,
    // нажали 👤 → iPhone покажет «Вставить» → номер (и имя, если скопировали карточку) в форме
    try {
      const text = navigator.clipboard?.readText ? await navigator.clipboard.readText() : ''
      if (text && (await onContact(nameFromText(text), text))) {
        setHint('')
        return
      }
    } catch {
      // доступ к буферу не дали — покажем, как скопировать
    }
    const name = nameRef?.current
    if (name) {
      if (document.activeElement === name) name.blur()
      name.focus()
      // Имя уже введено — выделить: «Автозаполнение» заменит его, а не допишет
      if (name.value) name.select()
    }
    setHint(telegram() ? TELEGRAM_CONTACT_HINT : IOS_CONTACT_HINT)
    setTap((n) => n + 1)
  }
  return {
    button: (
      <button type="button" className="contact-btn" aria-label="Выбрать из контактов" title="Выбрать из контактов" onClick={() => void click()}>
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="8" r="4" /><path d="M4.5 21c.9-4 3.8-6 7.5-6s6.6 2 7.5 6" />
        </svg>
      </button>
    ),
    hint: hint ? <p key={tap} className="hint small contact-hint" role="status">{hint}</p> : null,
  }
}
