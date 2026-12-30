import { AssistIcon } from '../../layout/AssistIcon'
import { askText } from './labAskTexts'
import { useLab } from './labContext'
import { moreText } from './labMoreTexts'

/** Полоса Альтрона на «Сегодня»: нажали вопрос — сразу ответ, нажали полосу — окно с полем и микрофоном. */
export function LabAskBanner() {
  const { lang, data, can, ask } = useLab()
  const t = moreText(lang)
  const a = askText(lang)
  const examples = [a('askToday'), a('askLate'), ...(can.money ? [a('askOwe')] : []), ...(data.techs.length > 0 ? [a('askFree')] : [])]
  return (
    <section className="lab-altron" aria-label={t('altron')}>
      <button type="button" className="lab-altron-main" onClick={() => ask()}><span className="lab-orb" aria-hidden="true"><AssistIcon /></span><span><strong>{t('altronHead')}</strong><small>{t('altronText')}</small></span></button>
      <div className="lab-altron-tips">{examples.map((x) => <button key={x} type="button" onClick={() => ask(x)}>{x}</button>)}</div>
    </section>
  )
}

/** Шар Альтрона: на телефоне — посередине нижнего меню, на компьютере — справа внизу на любом экране, как у клиник. */
export function LabOrb({ corner = false }: { corner?: boolean }) {
  const { lang, ask } = useLab()
  const label = moreText(lang)('altron')
  return <button type="button" className={corner ? 'lab-orb-btn is-corner' : 'lab-orb-btn'} aria-label={label} onClick={() => ask()}><span className="lab-orb" aria-hidden="true"><AssistIcon /></span>{!corner && <span aria-hidden="true">{label}</span>}</button>
}
