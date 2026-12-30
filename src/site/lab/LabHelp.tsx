import { useEffect, useState } from 'react'

import { whatsappUrl } from '../../lib/texts'
import { getJson, type Links } from '../web'
import { useLab } from './labContext'
import { LabIcon } from './LabIcon'
import { moreText } from './labMoreTexts'
import { labTips, tipOfDay } from './labTips'
import { LabCard, LabPage } from './LabUi'
import { useClosed } from './useClosed'

/** «Помощь»: что умеет кабинет — строка открывает нужный раздел; внизу — живой человек в WhatsApp. */
export function LabHelp() {
  const { lang, can, lab, ask } = useLab()
  const t = moreText(lang)
  const [phone, setPhone] = useState<string | null>(null)
  useEffect(() => { void getJson<Links>('/web/links').then((r) => setPhone(r.data?.supportWhatsapp ?? null)) }, [])
  return (
    <LabPage title={t('help')} sub={t('helpSub')}>
      {phone && (
        <a className="lab-card lab-support" href={whatsappUrl(phone, t('supportText'))} target="_blank" rel="noopener noreferrer">
          <LabIcon name="whatsapp" size={26} /><span><strong>{t('support')}</strong><small>{t('supportHint')}</small></span><LabIcon name="next" size={18} />
        </a>
      )}
      <ul className="lab-tips">
        {labTips(lang, can, lab).map((x) => <li key={x.id}><a className="lab-card" href={x.href || '#/help'} onClick={x.href ? undefined : () => ask()}><span className="lab-note-ico"><LabIcon name={x.icon} size={22} /></span><span><strong>{x.title}</strong><small>{x.text}</small></span></a></li>)}
      </ul>
    </LabPage>
  )
}

/** «Совет дня» на «Сегодня»: закрыли — именно этот совет больше не покажем, завтра будет другой. */
export function LabTipCard() {
  const { lang, tr, can, lab, today, ask } = useLab()
  const t = moreText(lang)
  const tip = tipOfDay(labTips(lang, can, lab), today)
  const [closed, close] = useClosed(`tish.lab.tip.${tip.id}`)
  if (closed) return null
  return (
    <LabCard title={t('tip')} more={{ href: '#/help', label: t('allTips') }} className="lab-tip">
      <p><span className="lab-note-ico"><LabIcon name={tip.icon} size={22} /></span><span><strong>{tip.title}</strong><small>{tip.text}</small></span></p>
      <div className="lab-tip-acts">{tip.href ? <a className="btn small" href={tip.href}>{t('tipGo')}</a> : <button type="button" className="btn small" onClick={() => ask()}>{t('tipGo')}</button>}<button type="button" className="btn small" onClick={close}>{tr('close')}</button></div>
    </LabCard>
  )
}
