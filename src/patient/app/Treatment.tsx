import { cabinetText } from '../cabinet/texts'
import { hasTeeth, mouthsOf } from '../care/mouths'
import { PlanProgress } from '../care/PlanProgress'
import { showsProgress } from '../care/progress'
import type { Schemas } from '../../api/client'
import { EmptyState } from '../../layout/EmptyState'
import { Loading } from '../../layout/Loading'
import { dateOf, somText, todayIn } from '../../lib/time'
import { dateYear } from '../i18n'
import { Braces } from './Braces'
import { Checkups } from './Checkups'
import { usePlans, useSmile } from './data'
import { Health } from './Health'
import { Implants } from './Implants'
import { errorText, type Ctx } from './model'
import { PaIcon, PaPage, PaRow } from './ui'
import { useBookNext } from './useBookNext'
import { Warranties } from './Warranties'

type Plan = Schemas['PlanOffersPatientPlan']

/**
 * «Лечение»: планы с ценами и сколько уже сделано, зубы на схеме, брекеты, импланты, гарантии, профилактические осмотры и анкета здоровья —
 * во всех клиниках, свои и детей. Чего у человека нет (брекетов, имплантов, гарантий) — того на странице нет.
 */
export function Treatment({ ctx }: { ctx: Ctx }) {
  const { me, t, lang } = ctx
  const ct = cabinetText(lang)
  const plans = usePlans()
  const smile = useSmile()
  const next = useBookNext(ctx)
  const teeth = mouthsOf(smile.data, plans.data).some(hasTeeth)
  return (
    <PaPage title={t('paTreatment')} sub={t('paTreatSub')} className="pa-treatment">
      <div className="pa-cols">
        <div className="pa-col">
          {plans.isPending && <Loading text={t('loading')} offlineText={t('offlineWait')} />}
          {plans.error && <p className="error" role="alert">{errorText(t, plans.error, me.clinicContact)}</p>}
          {plans.data?.map((p) => (showsProgress(p)
            ? <PlanProgress key={p.id} plan={p} t={t} busy={next.busy} onBook={() => void next.start(p)} onOpen={() => ctx.go({ name: 'plan', id: p.id })} />
            : <PlanCard key={p.id} ctx={ctx} plan={p} />))}
          {plans.isSuccess && plans.data.length === 0 && <EmptyState compact title={t('paNoTreat')}>{t('paNoTreatHint')}</EmptyState>}
          {next.error && <p className="error" role="alert">{errorText(t, next.error, me.clinicContact)}</p>}
          <PaRow icon="tooth" tone="treatment" title={t('paTeethCard')} hint={teeth ? t('paTeethCardHint') : t('teethOpenHint')} onClick={() => ctx.go({ name: 'teeth' })} />
          <Braces t={ct} lang={lang} />
        </div>
        <div className="pa-col">
          <Checkups ctx={ctx} />
          <Implants ctx={ctx} t={ct} />
          <Warranties t={ct} lang={lang} />
          <Health t={ct} lang={lang} />
        </div>
      </div>
    </PaPage>
  )
}

/** План, по которому лечение ещё не началось: от кого, на какую сумму и ждёт ли он ответа. */
function PlanCard({ ctx, plan }: { ctx: Ctx; plan: Plan }) {
  const { t, lang } = ctx
  const late = !plan.agreedAt && plan.validUntil != null && plan.validUntil < todayIn()
  const sum = plan.totalSom ?? 0
  return (
    <button type="button" className="pa-card pa-plan" onClick={() => ctx.go({ name: 'plan', id: plan.id })}>
      <PaIcon icon="orders" tone="treatment" />
      <span className="pa-row-text">
        <strong>{t('planTitle')}{plan.forName ? `: ${plan.forName}` : ''}</strong>
        <span className="pa-hint">{[plan.clinicName, plan.doctorName, plan.sentAt && dateYear(lang, dateOf(plan.sentAt))].filter(Boolean).join(' · ')}</span>
        <span className="pa-visit-tags">
          {sum > 0 && <b className="num">{somText(sum)}</b>}
          <span className={`pa-tag ${plan.agreedAt ? 'is-ok' : late ? '' : 'is-wait'}`}>{plan.agreedAt ? t('paPlanAgreed') : late ? t('paPlanLate') : t('paPlanWait')}</span>
        </span>
      </span>
      <span className="pa-link">{t('paPlanOpen')}</span>
    </button>
  )
}
