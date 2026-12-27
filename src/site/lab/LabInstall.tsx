import { install } from '../../pwa/pwa'
import { useLab } from './labContext'
import { LabIcon } from './LabIcon'
import { LabCard } from './LabUi'
import { useInstall } from './useInstall'

/** «Настройки»: поставить кабинет на экран телефона или компьютера. Уже стоит или браузер не умеет — карточки нет. */
export function LabInstallCard() {
  const { tr } = useLab()
  const { way } = useInstall()
  if (!way) return null
  return (
    <LabCard title={tr('install')} hint={tr('installHint')}>
      {way === 'button' && <button type="button" className="btn lab-start-btn" onClick={() => void install()}><LabIcon name="screen" size={18} />{tr('installGo')}</button>}
      {way === 'ios' && <ol className="lab-steps-list"><li>{tr('ios1')}</li><li>{tr('ios2')}</li><li>{tr('ios3')}</li></ol>}
      {way === 'menu' && <p>{tr('installMenu')}</p>}
    </LabCard>
  )
}

/**
 * Телефон, первая страница: ссылку на кабинет легко потерять в переписке, со значком на экране её искать не надо. Закрыли —
 * больше не показываем, поставить можно из «Настроек».
 */
export function LabInstallNote() {
  const { tr } = useLab()
  const { way, closed, close } = useInstall()
  if (!way || closed) return null
  return (
    <div className="lab-install" role="note">
      <span className="lab-install-ico"><LabIcon name="screen" size={22} /></span>
      <strong>{tr('installNote')}</strong>
      {way === 'button' ? <button type="button" className="btn small" onClick={() => void install()}>{tr('installGo')}</button> : <a className="btn small" href="#/settings?install">{tr('installHow')}</a>}
      <button type="button" className="lab-install-close" aria-label={tr('close')} onClick={close}><LabIcon name="close" size={18} /></button>
    </div>
  )
}
