import type { BigToothLook, StoryStep } from '../medical/bigToothText'
import { ToothStage } from '../medical/ToothStage'
import type { Lang, T } from './i18n'

/**
 * «Как будем лечить» у зуба плана пациента (2026-12-17): светлая «студийная» сцена с 3D-зубом «каким станет» и рассказом по шагам —
 * тот же {@link ToothStage}, что у врача, но подписи на языке пациента (ru/ky). Отдельный модуль — lazy-чанк вместе с
 * общим кодом сцены: кто не открыл 3D, его не скачивает. С `past` — «Как это было» в «Моих зубах».
 */
export default function PlanTooth3d({ n, look, steps, t, lang, past = false }: {
  n: number; look: BigToothLook; steps: StoryStep[]; t: T; lang: Lang
  /** «Как это было» (2026-12-17, «Мои зубы»): рассказ в прошедшем времени — что делали с зубом; look — зуб сейчас */
  past?: boolean
}) {
  const k = past ? 'past3d' : 'plan3d'
  return (
    <div className="big-tooth-stage plan-view-3d" role="group" aria-label={`${t('planTooth', { n })} · 3D`}>
      <ToothStage number={n} look={look} invite={t(`${k}Invite`)}
        story={steps.map((step) => ({ step, text: t(`${k}_${step}`) }))}
        labels={{
          lang,
          play: t(`${k}Play`), stop: t('plan3dStop'), again: t('plan3dAgain'), done: t(`${k}Done`),
          hint: t('plan3dHint'), loading: t('plan3dLoading'),
          whole: t('plan3dWhole'), inside: t('plan3dInside'), view: t('plan3dView'), built: t('plan3dBuilt'), apart: t('plan3dApart'), of: (k, total) => t('plan3dOf', { n: k, total }),
          parts: {
            visible: t('plan3dPartVisible'), crown: t('plan3dPartCrown'), implantCrown: t('plan3dPartImplantCrown'), gum: t('plan3dPartGum'),
            root: t('plan3dPartRoot'), implant: t('plan3dPartImplant'), nerve: t('plan3dPartNerve'), canalsFilled: t('plan3dPartCanals'),
            nerveRemoved: t('plan3dPartNerveRemoved'), abutment: t('plan3dPartAbutment'), screw: t('plan3dPartScrew'),
          },
        }} />
    </div>
  )
}
