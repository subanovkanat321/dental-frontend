import type { Schemas } from '../api/client'
import { somText } from '../lib/time'
import { dmy, resultText, whatText, whoText, type HistoryItem } from './toothHistoryText'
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
          const meta = [whoText(item), resultText(v.number, item)].filter(Boolean).join(' · ')
          return (
            <li key={i}>
              <span className="tooth-story-date">{dmy(it.at)}</span>
              <span className="tooth-story-what">{whatText(v.number, item)}</span>
              {meta && <span className="tooth-story-who">{meta}</span>}
              {it.paidSom != null && <span className="tooth-story-paid">Оплачено {somText(it.paidSom)}</span>}
            </li>
          )
        })}
      </ol>
    </article>
  )
}
