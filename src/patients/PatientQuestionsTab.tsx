import { useState } from 'react'

import type { Schemas } from '../api/client'
import { useNewQuestions } from '../api/questions'
import { NavCount } from '../layout/NavCount'
import { questionsKindInHash, setQuestionsKindInHash } from '../lib/route'
import { useOpinionCount } from './opinionCount'
import { OpinionsTab } from './OpinionsTab'
import { QuestionsTab } from './QuestionsTab'

type Me = Schemas['BookingViewsMe']
type Kind = 'bot' | 'opinions'

/**
 * «Пациенты → Вопросы» (с 2026-12-09 — вместе с бывшей вкладкой «Запросы», владелец: «Вопросы и Запросы — выглядит как
 * одно и то же»): пациент написал — надо ответить. Переключатель сверху — откуда:
 * - «Из бота» — вопросы пациентов клиники из бота и WhatsApp (QuestionsTab: «Ждут ответа / Отвеченные», ответ справа);
 * - «Запросы города» — пациенты Tish города спрашивают клиники, без имени и телефона (OpinionsTab: ответ словами или ценой).
 * У каждого — своё число без ответа; у вкладки в меню — сумма (Shell). Открыто по умолчанию: из адреса
 * (#/patients/questions/opinions — старый #/patients/opinions и кнопка бота «Новый запрос»), иначе — где есть ждущие
 * (из бота важнее), иначе «Из бота».
 */
export function PatientQuestionsTab({ me, selected, onOpen }: { me: Me; selected: number | null; onOpen: (id: number) => void }) {
  const questions = useNewQuestions().data?.count ?? 0
  const opinions = useOpinionCount(true).data?.count ?? 0
  const [chosen, setChosen] = useState<Kind | null>(questionsKindInHash)
  const kind: Kind = chosen ?? (questions === 0 && opinions > 0 ? 'opinions' : 'bot')
  const pick = (k: Kind) => {
    setChosen(k)
    setQuestionsKindInHash(k)
  }
  const segment = (k: Kind, title: string, n: number) => (
    <button type="button" aria-pressed={kind === k} onClick={() => pick(k)}
      aria-label={n ? `${title}: ${n} без ответа` : title}>
      {title} <NavCount n={n} loud />
    </button>
  )
  return (
    <>
      <div className="segments tabs questions-kind" role="group" aria-label="Откуда вопросы">
        {segment('bot', 'Из бота', questions)}
        {segment('opinions', 'Запросы города', opinions)}
      </div>
      {kind === 'bot' ? <QuestionsTab selected={selected} onOpen={onOpen} /> : <OpinionsTab me={me} />}
    </>
  )
}
