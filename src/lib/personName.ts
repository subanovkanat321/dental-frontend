/** Как на сервере (PersonNames бэкенда): в имени человека цифр не бывает — это телефон или возраст не в том поле. */
export const NO_DIGITS = 'В имени не должно быть цифр'

export const hasDigits = (name: string) => /\p{Nd}/u.test(name)

/**
 * Подсказка под полем имени, пока его вписывают. {@code saved} — имя, записанное раньше: не меняли — не ругаемся,
 * карточку с таким именем сервер сохранит.
 */
export const nameProblem = (name: string, saved?: string | null) =>
  hasDigits(name) && name.trim() !== (saved ?? '').trim() ? NO_DIGITS : null
