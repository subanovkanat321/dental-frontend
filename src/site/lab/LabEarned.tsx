import type { Schemas } from '../../api/client'
import { dateOf, somText } from '../../lib/time'
import type { LinkLang } from '../linkPage'
import { useLab } from './labContext'
import { LabStats } from './LabStats'
import type { LabTask } from './LabTaskText'
import { dayText, monthText, tasksCount, teamText } from './labTeamTexts'
import { LabCard, LabFold, LabPage } from './LabUi'

/** Выплаты списком: когда и за сколько заданий, сумма — ровным столбцом справа. onUndo — руководителю, может отменить; fold — на странице техника: свёрнуто, в заголовке последняя выплата. */
export function Payouts({ lang, payouts, fold = false, onUndo }: { lang: LinkLang; payouts: Schemas['LabTeamViewsPayout'][]; fold?: boolean; onUndo?: (p: Schemas['LabTeamViewsPayout']) => void }) {
  const tr = teamText(lang)
  const last = payouts[0]
  if (!last) return null
  const list = (
    <ul className="lab-board">
      {payouts.map((p) => {
        const about = [p.kind === 'PIECE' ? tasksCount(lang, p.tasks) : [tr(p.kind), p.month && monthText(lang, p.month)].filter(Boolean).join(' · '),
          p.advanceSom > 0 && tr('heldShort', { som: somText(p.advanceSom) }), p.note].filter(Boolean).join(' · ')
        return (
          <li key={`${p.kind}-${p.id ?? p.paidAt}`} className="lab-payout">
            {onUndo ? <span><strong className="num">{somText(p.som)}</strong> <small className="hint">{dayText(lang, dateOf(p.paidAt))} · {about}</small></span>
              : <span><strong>{dayText(lang, dateOf(p.paidAt))}</strong> <small className="hint">{about}</small></span>}
            {onUndo ? <button type="button" className="btn small" onClick={() => onUndo(p)}>{tr('undo')}</button> : <strong className="num">{somText(p.som)}</strong>}
          </li>
        )
      })}
    </ul>
  )
  if (fold) return <LabFold id="tech-payouts" title={tr('payouts')} count={payouts.length} brief={`${somText(last.som)} · ${dayText(lang, dateOf(last.paidAt))}`}>{list}</LabFold>
  return <LabCard title={tr('payouts')}>{list}</LabCard>
}

/** «Заработок» техника: сколько ждёт выплаты и за что, что уже выплатили и как идёт работа. */
export function LabEarned() {
  const { lang, tr: at, data } = useLab()
  const tr = teamText(lang)
  const mine = data.mine
  if (!mine) return <LabPage title={at('earned')}><p className="hint">{at('loading')}</p></LabPage>
  const done = mine.tasks.filter((t) => t.status === 'DONE').sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? ''))
  return (
    <LabPage title={at('earned')}>
      <LabCard title={at('toPay')}>
        <p className="lab-big num">{somText(Math.max(0, mine.earnedSom - mine.advanceSom))}</p>
        {mine.salarySom > 0 && <p className="hint">{tr('mySalary', { som: somText(mine.salarySom) })}</p>}
        {mine.advanceSom > 0 && <p className="hint">{tr('gotAdvance', { som: somText(mine.advanceSom) })}</p>}
        {done.length === 0 && mine.salarySom === 0 && <p className="hint">{tr('nothing')}</p>}
      </LabCard>
      {done.length > 0 && <LabCard title={tr('done')} count={done.length}><ul className="lab-board">{done.map((t) => <Done key={t.id} task={t} />)}</ul></LabCard>}
      <LabStats stats={mine.stats} lang={lang} />
      <Payouts lang={lang} payouts={mine.payouts} />
    </LabPage>
  )
}

/** Сданное задание: за что начислено. Нажали — задание целиком, там же «Ещё не готово». */
function Done({ task: t }: { task: LabTask }) {
  const { lang } = useLab()
  const tr = teamText(lang)
  return (
    <li>
      <a className="lab-payout" href={`#/mine/${t.id}`}>
        <span><strong>{t.operation ?? t.work}</strong> <small className="hint">{[t.operation && t.work, `№ ${t.number}`, t.clinicName, t.doneAt && dayText(lang, dateOf(t.doneAt)).replace(/ /g, '\u00A0')].filter(Boolean).join(' · ')}</small></span>
        {t.amountSom == null ? <small className="hint">{t.proposed ? tr('waiting') : t.kind !== 'DELIVERY' && tr('noSum')}</small> : <strong className="num">{somText(t.amountSom)}</strong>}
      </a>
    </li>
  )
}
