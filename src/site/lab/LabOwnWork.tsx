import { linkDayText, type LinkLang } from '../linkPage'
import { appText } from './labAppTexts'
import { ownText } from './labOwnTexts'
import { shownTeeth } from './labTeethCodes'
import { LabToothMap } from './LabToothMap'
import { LabCard } from './LabUi'

/** Работа своего заказа — одинаково у руководителя и у техника: что делаем, зубы цифрами и на дуге, цвет, метка. more — строки только для руководителя. */
export function LabOwnWork({ lang, job, more = [] }: {
  lang: LinkLang; job: { work: string; teeth?: string; shade?: string; mark?: string; dueOn?: string; rework: boolean }; more?: [string, string][]
}) {
  const own = ownText(lang)
  const facts: [string, string | undefined][] = [[own('teeth'), job.teeth], [own('shade'), job.shade], [own('mark'), job.mark], [own('dueLabel'), job.dueOn && linkDayText(lang, job.dueOn)], ...more]
  const teeth = shownTeeth(job.teeth ?? '')
  return (
    <LabCard title={appText(lang)('details')}>
      <p className="lab-worktitle">{job.work}{job.rework && <em className="lab-rework">{own('reworked')}</em>}</p>
      <dl className="lab-facts">{facts.filter((x) => x[1]).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {teeth.length > 0 && <LabToothMap lang={lang} teeth={teeth} />}
    </LabCard>
  )
}
