import { whatsappUrl } from '../../lib/texts'
import { somText } from '../../lib/time'
import { appText, shortDay, weekday } from './labAppTexts'
import { useLab } from './labContext'
import { making, nextStage, whenOf, type Stage, type Work } from './labData'
import { LabIcon } from './LabIcon'
import { orderMessage, ownText } from './labOwnTexts'

/** «В работе», «Готово»… — цвет один и тот же в списке, на доске и в карточке заказа. */
export function StageChip({ stage }: { stage: Stage }) {
  const { lang, tr } = useLab()
  return <span className={`lab-stage is-${stage}`}>{stage === 'NEW' ? tr('NEW') : ownText(lang)(stage)}</span>
}

/** Срок: «сегодня», «завтра», «просрочено · 24 дек». Готовой работе он уже не важен. */
export function DueChip({ work: w }: { work: Work }) {
  const { lang, tr, today } = useLab()
  if (!making(w)) return null
  const when = whenOf(w.dueOn, today)
  if (when === 'none') return <span className="lab-due is-none">{tr('none')}</span>
  const day = shortDay(lang, w.dueOn!)
  const text = when === 'late' ? `${tr('late')} · ${day}` : when === 'today' || when === 'tomorrow' ? tr(when) : `${weekday(lang, w.dueOn!).name}, ${day}`
  return <span className={`lab-due is-${when}`}><LabIcon name="clock" size={14} />{text}</span>
}

/** Следующий шаг одним нажатием. Своему заказу — сразу с набранным сообщением клинике в WhatsApp, наряду Tish — клиника увидит сама. */
export function NextStep({ work: w }: { work: Work }) {
  const { lang, tr, data, move } = useLab()
  const next = nextStage(w)
  if (!next) return null
  const own = ownText(lang)
  const text = next === 'ACCEPTED' ? tr('accept') : own(next)
  const o = w.own
  const client = o && data.own.clients.find((c) => c.id === o.clientId)
  if (o && client) {
    return (
      <a className="btn small lab-next" href={whatsappUrl(client.phone, orderMessage(lang, data.own.labName ?? '', o, next, client.url))} target="_blank" rel="noopener noreferrer"
        aria-label={`№ ${w.number}: ${own(`write${next}`)}`} title={own(`write${next}`)} onClick={() => void move(w, next, true)}><LabIcon name="whatsapp" size={17} />{text}</a>
    )
  }
  return <button type="button" className="btn small lab-next" aria-label={`№ ${w.number}: ${text}`} onClick={() => void move(w, next)}><LabIcon name="check" size={17} />{text}</button>
}

/** Деньги строкой: сумма, а если внесли часть — сколько осталось. */
function sumText(w: Work, lang: 'ru' | 'ky'): { text: string; tone: string } | null {
  if (w.priceSom == null) return null
  const own = ownText(lang)
  if (!w.own) return { text: somText(w.priceSom), tone: '' }
  if (w.own.paidAt) return { text: `${somText(w.priceSom)} · ${own('paid')}`, tone: 'is-paid' }
  if (w.own.paidSom > 0) return { text: appText(lang)('restSom', { som: somText(w.priceSom - w.own.paidSom) }), tone: making(w) ? '' : 'is-owed' }
  return { text: somText(w.priceSom), tone: making(w) || w.priceSom === 0 ? '' : 'is-owed' }
}

/** Клиника: у нарядов из Tish — знак, что она пришлёт следующий сама. */
export function ClinicName({ work: w }: { work: Work }) {
  const { tr } = useLab()
  return <>{w.clinic}{!w.own && <span className="lab-tish" title={tr('tishHint')}>{tr('tishBadge')}</span>}</>
}

/**
 * Работа строкой: на телефоне и в узкой колонке — карточка, на широком экране — строка таблицы. Нажали — карточка заказа; кнопка
 * справа — следующий шаг. clinic={false} — список одной клиники: её название в каждой строке лишнее.
 */
export function WorkRow({ work: w, clinic = true }: { work: Work; clinic?: boolean }) {
  const { lang } = useLab()
  const sum = sumText(w, lang)
  const what = <>{w.work}{w.rework && <em className="lab-rework">{ownText(lang)('reworked')}</em>}</>
  return (
    <li className={nextStage(w) ? 'lab-item' : 'lab-item is-closed'}>
      <a className="lab-item-link" href={w.href}>
        <span className="li-n num">№ {w.number}</span>
        <span className="li-clinic">{clinic ? <ClinicName work={w} /> : what}</span>
        {clinic && <span className="li-work">{what}</span>}
        <span className="li-meta">
          <span className="li-due"><DueChip work={w} /></span>
          <span className="li-maker">{w.makers && <><LabIcon name="user" size={14} />{w.makers}</>}</span>
          <span className={sum ? `li-sum num ${sum.tone}` : 'li-sum'}>{sum?.text}</span>
        </span>
        <StageChip stage={w.stage} />
      </a>
      <NextStep work={w} />
    </li>
  )
}

/** Карточка недели: день узкий, поэтому только чьё, что и состояние цветом — полоской и словом. */
export function DayCard({ work: w }: { work: Work }) {
  const { lang, tr } = useLab()
  return (
    <li className={`lab-daycard is-${w.stage}`}>
      <a href={w.href}>
        <span className="lab-kcard-clinic">{w.clinic}</span>
        <span className="lab-kcard-work">{w.work}</span>
        <span className="lab-daycard-foot"><span className="num">№ {w.number}</span><span className="lab-daycard-stage">{w.stage === 'NEW' ? tr('NEW') : ownText(lang)(w.stage)}</span></span>
      </a>
    </li>
  )
}

/** Карточка на доске. Перетащили в другой столбец или нажали кнопку — состояние сохранилось. */
export function WorkCard({ work: w, onDrag }: { work: Work; onDrag: (w: Work | null) => void }) {
  const { lang } = useLab()
  return (
    <li className="lab-kcard" draggable onDragStart={(e) => { e.dataTransfer.setData('text/plain', w.key); e.dataTransfer.effectAllowed = 'move'; onDrag(w) }} onDragEnd={() => onDrag(null)}>
      <a href={w.href} draggable={false}>
        <span className="lab-kcard-top"><strong className="num">№ {w.number}</strong><DueChip work={w} /></span>
        <span className="lab-kcard-clinic"><ClinicName work={w} /></span>
        <span className="lab-kcard-work">{w.work}{w.rework && <em className="lab-rework">{ownText(lang)('reworked')}</em>}</span>
        {(w.makers || w.priceSom != null) && <span className="lab-kcard-meta">{w.makers && <span><LabIcon name="user" size={14} />{w.makers}</span>}{w.priceSom != null && <span className="num">{somText(w.priceSom)}</span>}</span>}
      </a>
      <NextStep work={w} />
    </li>
  )
}
