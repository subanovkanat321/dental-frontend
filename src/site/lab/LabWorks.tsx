import { TalkBadge } from '../../labtalk/LabTalk'
import { whatsappUrl } from '../../lib/texts'
import { somText } from '../../lib/time'
import { appText, stageName } from './labAppTexts'
import { useLab } from './labContext'
import { making, nextStage, type Work } from './labData'
import { LabIcon } from './LabIcon'
import { shortName } from '../web'
import { shortClinic, shortNames, soft } from './labName'
import { hourOf, orderMessage, ownText } from './labOwnTexts'
import { DueBadge, StageBadge } from './LabStage'
import { stageText } from './labStageTexts'

/** Срок строки. Готовой работе он уже не важен. */
function DueChip({ work: w }: { work: Work }) {
  const { lang, today } = useLab()
  return making(w) ? <DueBadge lang={lang} today={today} dueOn={w.dueOn} dueAt={w.dueAt} /> : null
}

/** Следующий шаг одним нажатием. Своему заказу — сразу с набранным сообщением клинике в WhatsApp, наряду Tish — клиника увидит сама. */
export function NextStep({ work: w }: { work: Work }) {
  const { lang, tr, data, move } = useLab()
  const next = nextStage(w)
  if (!next) return w.steps && making(w) ? <StepsDone steps={w.steps} /> : null
  const own = ownText(lang)
  // Примерка прошла — работа идёт дальше по этапам: писать клинике не о чем. В строке — короткое слово: «Примерка прошла» в кнопку
  // шириной 130px не помещалась и ломалась на две строки; полное название — в подсказке и для чтения с экрана
  if (next === 'IN_WORK') return <button type="button" className="btn small lab-next" aria-label={`№ ${w.number}: ${stageText(lang)('fitted')}`} title={stageText(lang)('fitted')} onClick={() => void move(w, next)}><LabIcon name="check" size={17} />{stageText(lang)('fittedShort')}</button>
  const text = next === 'ACCEPTED' ? tr('accept') : stageName(lang, next, true)
  const o = w.own
  const client = o && data.own.clients.find((c) => c.id === o.clientId)
  if (o && client) {
    return (
      <a className="btn small lab-next" href={whatsappUrl(client.phone, orderMessage(lang, data.own.labName ?? '', o, next, client.url, !client.inTish))} target="_blank" rel="noopener noreferrer"
        aria-label={`№ ${w.number}: ${own(`write${next}`)}`} title={own(`write${next}`)} onClick={() => void move(w, next, true)}><LabIcon name="whatsapp" size={17} />{text}</a>
    )
  }
  return <button type="button" className="btn small lab-next" aria-label={`№ ${w.number}: ${text}`} onClick={() => void move(w, next)}><LabIcon name="check" size={17} />{text}</button>
}

/** Сколько этапов готово — полосками на месте кнопки: пока работу делают, нажимать в списке нечего. */
function StepsDone({ steps }: { steps: NonNullable<Work['steps']> }) {
  const { lang } = useLab()
  return (
    <span className="lab-next lab-stepsdone">
      <span aria-hidden="true">{Array.from({ length: steps.total }, (_, i) => <i key={i} className={i < steps.done ? 'is-done' : i < steps.done + steps.now.length ? 'is-now' : undefined} />)}</span>
      {stageText(lang)('stepOf', { done: steps.done, total: steps.total })}
    </span>
  )
}

/** Кто делает: этап и техник — «Каркас — Бакыт», а без этапов — просто техники. */
function Maker({ work: w }: { work: Work }) {
  const { lang, tr, data } = useLab()
  const names = data.techs.map((t) => t.name)
  const now = making(w) ? w.steps?.now ?? [] : []
  if (now.length > 0) {
    const text = now.map((n) => n.tech ? `${n.name} — ${shortNames(n.tech, names)}` : w.steps!.ready === 'FITTING' ? n.name : `${n.name} — ${stageText(lang)('nobody')}`).join(', ')
    return <><LabIcon name={now.some((n) => n.tech) ? 'user' : 'layers'} size={14} /><span className="li-cut" title={text}>{text}</span></>
  }
  if (w.makers) return <><LabIcon name="user" size={14} /><span className="li-cut" title={w.makers}>{shortNames(w.makers, names)}</span></>
  return making(w) && data.techs.length > 0 ? tr('noMaker') : null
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

/** Клиника и врач; у нарядов из Tish — знак, что она пришлёт следующий сама. */
function ClinicName({ work: w }: { work: Work }) {
  const { tr } = useLab()
  const whose = [shortClinic(w.clinic), w.doctor && shortName(w.doctor)].filter(Boolean).join(' · ')
  return <><span className="li-cut" title={[w.clinic, w.doctor].filter(Boolean).join(' · ')}>{whose}</span>{!w.own && <span className="lab-tish" title={tr('tishHint')}>{tr('tishBadge')}</span>}</>
}

/**
 * Работа строкой: на телефоне и в узкой колонке — три постоянные строки (чьё и состояние · что и сумма · срок и техник), на широком
 * экране — строка таблицы. Нажали — карточка заказа; кнопка следующего шага всегда на одном месте. clinic={false} — список одной
 * клиники: её название в каждой строке лишнее, а врач нужен.
 */
export function WorkRow({ work: w, clinic = true }: { work: Work; clinic?: boolean }) {
  const { lang } = useLab()
  const sum = sumText(w, lang)
  const what = <><span className="li-cut" title={w.work === w.brief ? undefined : w.work}>{w.brief}</span>{w.rework && <em className="lab-rework">{ownText(lang)('reworked')}</em>}<TalkBadge n={w.unread} lang={lang} /></>
  return (
    <li className={['lab-item', !(nextStage(w) || (w.steps && making(w))) && 'is-closed', !clinic && !w.doctor && 'is-oneline'].filter(Boolean).join(' ')}>
      <a className="lab-item-link" href={w.href}>
        <span className="li-top">
          <span className="li-n num">№ {w.number}</span>
          <span className="li-clinic">{clinic ? <ClinicName work={w} /> : what}</span>
          <StageBadge lang={lang} stage={w.stage} short />
        </span>
        <span className="li-mid">
          <span className="li-work">{clinic ? what : w.doctor && <span className="li-cut hint">{shortName(w.doctor)}</span>}</span>
          <span className={sum ? `li-sum num ${sum.tone}` : 'li-sum'}>{sum?.text}</span>
        </span>
        <span className="li-meta">
          <span className="li-due"><DueChip work={w} /></span>
          <span className="li-maker"><Maker work={w} /></span>
        </span>
      </a>
      <NextStep work={w} />
    </li>
  )
}

/** Карточка недели: день узкий, поэтому только чьё, что и состояние цветом — полоской и словом. */
export function DayCard({ work: w }: { work: Work }) {
  const { lang } = useLab()
  return (
    <li className={`lab-daycard is-${w.stage}`}>
      <a href={w.href}>
        <span className="lab-kcard-clinic">{[w.clinic, w.doctor && shortName(w.doctor)].filter(Boolean).join(' · ')}</span>
        <span>{soft(w.work)}</span>
        <span className="lab-daycard-foot"><span className="num">№ {w.number}{w.dueAt && ` · ${hourOf(w.dueAt)}`}</span><span className="lab-daycard-stage">{stageName(lang, w.stage, true)}</span></span>
      </a>
    </li>
  )
}

/** Карточка на доске. Перетащили в другой столбец или нажали кнопку — состояние сохранилось. */
export function WorkCard({ work: w, dragged, onDrag }: { work: Work; dragged: boolean; onDrag: (w: Work | null) => void }) {
  const { lang } = useLab()
  return (
    <li className={dragged ? 'lab-kcard is-dragged' : 'lab-kcard'} draggable onDragStart={(e) => { e.dataTransfer.setData('text/plain', w.key); e.dataTransfer.effectAllowed = 'move'; onDrag(w) }} onDragEnd={() => onDrag(null)}>
      <a href={w.href} draggable={false}>
        <span className="lab-kcard-top"><strong className="num"><LabIcon name="grip" size={16} />№ {w.number}</strong><DueChip work={w} /></span>
        <span className="lab-kcard-clinic"><ClinicName work={w} /></span>
        <span>{soft(w.work)}{w.rework && <em className="lab-rework">{ownText(lang)('reworked')}</em>}<TalkBadge n={w.unread} lang={lang} /></span>
        {(w.makers || w.steps || w.priceSom != null) && <span className="lab-kcard-meta">{(w.makers || w.steps) && <span><Maker work={w} /></span>}{w.priceSom != null && <span className="num">{somText(w.priceSom)}</span>}</span>}
      </a>
      <NextStep work={w} />
    </li>
  )
}
