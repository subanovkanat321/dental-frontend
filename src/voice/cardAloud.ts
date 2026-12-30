/**
 * Карточка помощника вслух — короче, чем на экране (видео врача, 2026-12-30: перед каждым «да» «Альтрон» двенадцать секунд
 * читал и старое время, и новое, и конец приёма, и врача). Человек в разговоре называет только то, что изменится: «Перенести?
 * Асанова А., завтра, 16:00, полтора часа». Остальное видно на карточке. Предупреждения («⚠️ Вне часов работы») звучат всегда.
 *
 * Незнакомый текст возвращается как есть.
 */
export function cardAloud(text: string): string {
  // Перед карточкой бывает пояснение («⏰ 15:00 занято…»), отделённое пустой строкой, — оно нужно и вслух
  const at = text.search(/(?:^|\n)(?:🔄 Перенести запись\?|📅 Записать\?|📝 Создать задачу\?)\n/u)
  if (at < 0) return text
  const lead = text.slice(0, at).trim()
  const lines = text.slice(at).trim().split('\n')
  const title = lines[0]!
  const body = title.startsWith('📝') ? task(lines.slice(1)) : visit(lines.slice(1), title.startsWith('🔄'))
  if (body === null) return text
  return [lead, title.startsWith('🔄') ? 'Перенести?' : title, body].filter(Boolean).join('\n')
}

/** «завтра, 16:00–17:30 (1 час 30 мин) — самое раннее» */
const WHEN = /^(.*?\d{1,2}:\d{2})[–-]\d{1,2}:\d{2} \(([^)]+)\)(.*)$/u

/** «1 час 30 мин» — «полтора часа»; остальное как написано. */
const lasting = (time: string) => (time === '1 час 30 мин' ? 'полтора часа' : time)

function visit(lines: string[], move: boolean): string | null {
  const said: string[] = []
  const warnings: string[] = []
  for (const line of lines) {
    if (line.startsWith('⚠️')) {
      warnings.push(line)
      continue
    }
    if (move && line.startsWith('Было:')) continue
    // У переноса врач тот же, что был, — только пациент
    if (line.startsWith('🦷')) {
      const who = line.replace(/^🦷\s*/u, '')
      said.push(move ? who.split(' · ')[0]! : who)
      continue
    }
    const plain = line.replace(/^Станет: /, '').replace(/^🕒\s*/u, '')
    const when = WHEN.exec(plain)
    if (when) said.push(`${when[1]}, ${lasting(when[2]!)}${when[3]}`)
    else said.push(plain.replace(/^🧑‍⚕️ Врач:/u, 'врач').replace(/^💉\s*/u, ''))
  }
  // Времени не нашли — карточка другая, чем мы знаем: лучше прочитать целиком
  if (!said.some((part) => /\d{1,2}:\d{2}/.test(part))) return null
  return [said.join(', '), ...warnings].join('\n')
}

/** «Срок: без срока» и «Исполнитель: вы» — слова ни о чём: вслух их не читаем. */
function task(lines: string[]): string {
  return lines.filter((line) => !/^⏰ Срок: без срока$/u.test(line) && !/^👤 Исполнитель: вы$/u.test(line)).join('\n')
}
