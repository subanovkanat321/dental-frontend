import { nameProblem } from './personName'

/** Под полем имени: ответ сервера ({@code error}), а пока его нет — «в имени не должно быть цифр». {@code saved} — имя, записанное раньше. */
export function NameNote({ name, saved, error }: { name: string; saved?: string | null; error?: string | null }) {
  const text = error || nameProblem(name, saved)
  return text ? <p className="error" role="alert">{text}</p> : null
}
