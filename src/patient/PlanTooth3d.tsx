import type { BigToothLook, StoryStep } from '../medical/bigToothText'
import { ToothStage } from '../medical/ToothStage'
import type { T } from './i18n'

/**
 * «Как будем лечить» у зуба плана пациента (2026-12-17): тёмная сцена с 3D-зубом «каким станет» и рассказом по шагам —
 * тот же {@link ToothStage}, что у врача, но подписи на языке пациента (ru/ky). Отдельный модуль — lazy-чанк вместе с
 * общим кодом сцены: кто не открыл 3D, его не скачивает.
 */
export default function PlanTooth3d({ n, look, steps, t }: { n: number; look: BigToothLook; steps: StoryStep[]; t: T }) {
  return (
    <div className="big-tooth-stage plan-view-3d" role="group" aria-label={`${t('planTooth', { n })} · 3D`}>
      <ToothStage number={n} look={look} invite={t('plan3dInvite')}
        story={steps.map((step) => ({ step, text: t(`plan3d_${step}`) }))}
        labels={{
          play: t('plan3dPlay'), stop: t('plan3dStop'), again: t('plan3dAgain'), done: t('plan3dDone'),
          hint: t('plan3dHint'), loading: t('plan3dLoading'), of: (k, total) => t('plan3dOf', { n: k, total }),
          parts: {
            visible: t('plan3dPartVisible'), crown: t('plan3dPartCrown'), implantCrown: t('plan3dPartImplantCrown'), gum: t('plan3dPartGum'),
            root: t('plan3dPartRoot'), implant: t('plan3dPartImplant'), nerve: t('plan3dPartNerve'), canalsFilled: t('plan3dPartCanals'),
            nerveRemoved: t('plan3dPartNerveRemoved'),
          },
        }} />
    </div>
  )
}
