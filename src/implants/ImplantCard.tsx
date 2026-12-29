import type { ReactNode } from 'react'

import { Capsule } from '../layout/Capsule'
import { plural } from '../lib/plural'
import { RowMenu, type MenuItem } from '../patients/CalmList'
import { dayText } from '../warranty/text'
import type { Implant } from './api'
import { ImplantArt } from './ImplantArt'
import { healing, LOSS, sizeText, stateOf, systemText } from './text'

/** Значок состояния: слово и цвет — «Приживается», «Пора ставить коронку», «С коронкой», «Снят». */
export function ImplantState({ implant }: { implant: Implant }) {
  const { tone, text } = stateOf(implant)
  return <span className="implant-state" data-tone={tone}>{text}</span>
}

/** «45 из 90 дней»: полоса приживления; срок подошёл — полная. Коронка стоит или срок не назначен — полосы нет. */
export function Healing({ implant, size = 'sm' }: { implant: Implant; size?: 'sm' | 'md' }) {
  const h = healing(implant)
  if (!h) return null
  const text = `${h.passed} из ${h.total} ${plural(h.total, 'дня', 'дней', 'дней')}`
  return (
    <span className="implant-healing">
      <Capsule size={size} percent={(h.passed / h.total) * 100} now={h.passed} max={h.total} tone={h.left === 0 ? 'done' : 'accent'}
        label={`Приживается: ${text}`} />
      <span className="implant-healing-text">{h.left === 0 ? `прошло ${h.total} ${plural(h.total, 'день', 'дня', 'дней')}` : text}</span>
    </span>
  )
}

/** Что было и что впереди — одной серой строкой: «Поставлен 12.11.2026 · Хирургов В. · коронку можно с 12.02.2027». */
function history(i: Implant): string {
  return [
    i.placedOn ? `${i.elsewhere ? 'Поставлен в другой клинике' : 'Поставлен'} ${dayText(i.placedOn)}` : i.elsewhere ? 'Поставлен в другой клинике' : '',
    i.doctorName,
    i.openedOn && `раскрыт ${dayText(i.openedOn)}`,
    i.crownedOn && `коронка ${dayText(i.crownedOn)}${i.crown ? ` — ${i.crown}` : ''}`,
    i.removedOn && `снят ${dayText(i.removedOn)}${i.removedReason ? ` — ${LOSS[i.removedReason].toLowerCase()}` : ''}`,
    i.crownFrom && !i.crownedOn && !i.removedOn && `коронку можно с ${dayText(i.crownFrom)}`,
  ].filter(Boolean).join(' · ')
}

/**
 * Имплант карточкой: рисунок на своём этапе, зуб и система крупно, размер и партия, что было и что дальше. Одинакова в
 * медкарте и в «Пациенты → Импланты».
 */
export function ImplantCard({ implant: i, menu, action, active }: { implant: Implant; menu: MenuItem[]; action?: ReactNode; active?: boolean }) {
  const facts: [string, string][] = [
    ['Размер', sizeText(i.diameterMm, i.lengthMm)], ['Партия', i.lot], ['Номер в каталоге', i.article], ['Платформа', i.platform],
    ['Усилие', i.torqueNcm == null ? '' : `${i.torqueNcm} Н·см`], ['Стабильность', i.isq == null ? '' : `${i.isq} ISQ`],
  ]
  const known = facts.filter(([, v]) => v)
  return (
    <li className="implant-card" data-stage={i.stage} data-active={active || undefined}>
      <ImplantArt tooth={i.tooth} stage={i.stage} diameterMm={i.diameterMm} lengthMm={i.lengthMm} />
      <div className="implant-card-main">
        <div className="implant-card-head">
          <h3><span className="implant-tooth num">{i.tooth}</span> {systemText(i)}</h3>
          <ImplantState implant={i} />
          {menu.length > 0 && <RowMenu label={`Действия: имплант ${i.tooth}`} items={menu} />}
        </div>
        {known.length > 0 && <dl className="implant-facts">{known.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
        <Healing implant={i} />
        <p className="hint small">{history(i)}</p>
        {i.note && <p className="implant-note">{i.note}</p>}
        {action && <div className="implant-card-act">{action}</div>}
      </div>
    </li>
  )
}
