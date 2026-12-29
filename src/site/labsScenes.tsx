import type { CSSProperties } from 'react'

import { LineIcon } from '../layout/LineIcon'
import { useSceneSteps, useSeen } from './motion'
import type { LabsTexts } from './labsTexts'

/*
 * Живые сцены страницы для лабораторий (/labs) — те же, что на /about (aboutScenes): маленький кусочек кабинета, который оживает,
 * когда до него докрутили. Меньше движения или нет IntersectionObserver — сразу итог. Лаборатория, клиника и техники вымышленные.
 */

type State = 'DONE' | 'IN_WORK' | 'WAIT' | 'NEW'
/** «Примерка»: её делает клиника, поэтому не «делает», а «ждём клинику» */
const FITTING = 2

/** Заказ идёт по этапам: закончил один — работа у следующего; внизу — что при этом написал Tish. */
export function StagesScene({ t }: { t: LabsTexts['scene'] }) {
  const [ref, seen] = useSeen<HTMLDivElement>()
  const step = useSceneSteps(t.toasts.length, seen, 1700, 4200)
  const stateOf = (i: number): State => {
    if (i < step - 1) return 'DONE'
    if (i > step - 1) return 'NEW'
    return i === FITTING ? 'WAIT' : 'IN_WORK'
  }
  const word: Record<State, string> = { DONE: t.DONE, IN_WORK: t.IN_WORK, WAIT: t.WAIT, NEW: t.NEW }
  const done = t.steps.filter((_, i) => stateOf(i) === 'DONE').length
  return (
    <div ref={ref} className="scene stage-scene" role="img" aria-label={t.label}>
      <div className="stage-head" aria-hidden="true">
        <span className="stage-ico"><LineIcon name="crown" size={22} /></span>
        <span><strong>{t.order}</strong><small>{t.clinic}</small></span>
        <span className="stage-count num">{done}/{t.steps.length}</span>
      </div>
      <ol className="stage-list" aria-hidden="true" style={{ '--done': done / t.steps.length } as CSSProperties}>
        {t.steps.map(([name, who], i) => {
          const state = stateOf(i)
          return (
            <li key={name} data-state={state}>
              <span className="stage-dot">{state === 'DONE' ? <LineIcon name="check" size={16} /> : i + 1}</span>
              <span className="stage-name"><strong>{name}</strong><small>{who}</small></span>
              <span className="stage-state">{word[state]}</span>
            </li>
          )
        })}
      </ol>
      <p className="stage-toast" aria-hidden="true">
        {step > 0 && <span key={step}><LineIcon name="bell" size={16} />{t.toasts[step - 1]}</span>}
      </p>
    </div>
  )
}

/** Клиника без Tish: сообщение «готово» из кабинета в WhatsApp и ссылка на все её работы. Тексты — как в самом кабинете. */
export function ClinicChatScene({ t }: { t: LabsTexts['chat'] }) {
  const [ref, seen] = useSeen<HTMLDivElement>()
  const rows = [
    { who: 'bot', body: t.ready }, { who: 'bot', body: t.link }, { who: 'patient', body: t.thanks }, { who: 'note', body: t.note },
  ]
  const step = useSceneSteps(rows.length, seen, 1500, 4600)
  return (
    <div ref={ref} className="scene chat-scene lab-chat" role="img" aria-label={t.label}>
      <div className="chat-head" aria-hidden="true">
        <span className="stage-ico"><LineIcon name="crown" size={22} /></span>
        <span><strong>{t.lab}</strong><small>{t.app}</small></span>
        <span className="chat-time num">14:20</span>
      </div>
      <div className="chat-body" aria-hidden="true">
        {rows.slice(0, step).map((r) => <div key={r.body} className={`chat-row ${r.who}`}><span className="chat-bubble">{r.body}</span></div>)}
      </div>
    </div>
  )
}
