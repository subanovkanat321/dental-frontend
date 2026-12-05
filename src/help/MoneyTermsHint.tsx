import { HelpHint } from './HelpHint'
import { MONEY_TERMS } from './moneyTerms'

/** «?» со словарём денег — рядом с суммами, где легко спутать «Выручку», «Кассу», «К выплате» и «Чистыми». */
export function MoneyTermsHint({ only }: { only?: string[] }) {
  const terms = only ? MONEY_TERMS.filter(([t]) => only.includes(t)) : MONEY_TERMS
  return (
    <HelpHint title="Слова о деньгах" anchor="slova-o-dengah">
      {terms.map(([t, d]) => <span key={t} className="money-term"><b>{t}</b> — {d} </span>)}
    </HelpHint>
  )
}
