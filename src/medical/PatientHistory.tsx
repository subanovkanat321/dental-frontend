import type { Schemas } from '../api/client'
import { somText } from '../lib/time'
import { dmy, whatText, whoText, type HistoryItem } from './toothHistoryText'
import './toothStory.css'

type PatientView = Schemas['ToothHistoryPatientView']

/** Крупный список фактов для пациента — тот же на экране врача и на странице по ссылке /t. */
export function PatientHistory({ view: v }: { view: PatientView }) {
  return (
    <article className="tooth-story" aria-label={`История зуба ${v.number}`}>
      <header>
        <h2>История зуба {v.number}</h2>
        <p className="hint">{v.clinic}</p>
      </header>
      <ol className="tooth-story-list">
        {v.items.map((it, i) => {
          const item: HistoryItem = it
          const who = whoText(item)
          return (
            <li key={i} className={it.doneElsewhere ? 'elsewhere' : undefined}>
              <span className="tooth-story-date">{dmy(it.at)}</span>
              <span className="tooth-story-what">{whatText(v.number, item)}</span>
              {who && <span className="tooth-story-who">{who}</span>}
              {it.paidSom != null && <span className="tooth-story-paid">Оплачено {somText(it.paidSom)}</span>}
            </li>
          )
        })}
      </ol>
    </article>
  )
}
