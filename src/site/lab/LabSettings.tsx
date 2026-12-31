import type { ReactNode } from 'react'

import { enterAsPatient } from '../../lib/door'
import { telegram } from '../../lib/telegram'
import { formatPhone } from '../../lib/time'
import { LangSwitch } from '../LangSwitch'
import type { LinkLang } from '../linkPage'
import { sendSite } from '../web'
import { useLab } from './labContext'
import { LabIcon } from './LabIcon'
import { LabInstallCard } from './LabInstall'
import { initials } from './labName'
import { teamText } from './labTeamTexts'
import { LabPage } from './LabUi'

/**
 * «Я» (владелец, 2026-12-31: «почему нет вкладки «Я», где профиль и т. д.»): кто вошёл и «Выйти», ниже строками — уведомления, язык,
 * вход пациентом. Название лаборатории правят в «О лаборатории → Сайт». install — пришли за шагами установки: они первыми.
 */
export function LabSettings({ name, install, onLogout, onLang }: { name: string; install: boolean; onLogout: () => void; onLang: (lang: LinkLang) => void }) {
  const { lang, tr, data, lab, busy, act, can } = useLab()
  const { cabinet } = data
  const team = teamText(lang)
  const role = !lab ? team('TECHNICIAN') : can.owner ? tr('owner') : team(cabinet.role as 'ADMIN' | 'MANAGER')
  const setup = !cabinet.support && <LabInstallCard />
  return (
    <LabPage title={tr('settings')}>
      {install && setup}
      <section className="lab-card lab-me" aria-label={tr('account')}>
        <span className="lab-avatar" aria-hidden="true">{initials(name)}</span>
        <div className="lab-profile-text">
          <h2>{name}</h2>
          <p><span>{role}</span> · <span className="num">{formatPhone(cabinet.labPhone)}</span></p>
          {lab && can.owner && <p className="hint small">{tr('accountHint')}</p>}
        </div>
        <div className="lab-duebar-btns">
          {lab && can.setup && <a className="btn" href="#/page"><LabIcon name="edit" size={18} />{tr('edit')}</a>}
          <button type="button" className="btn" onClick={onLogout}><LabIcon name={cabinet.support ? 'back' : 'out'} size={18} />{tr(cabinet.support ? 'asTeamBack' : 'logout')}</button>
        </div>
      </section>
      <ul className="lab-card lab-setlist">
        <Row title={tr('news')} hint={tr(lab ? 'newsLab' : 'newsTech')}>
          <span className={cabinet.notified ? 'lab-stage is-DONE' : 'lab-stage is-SHIPPED'}>{tr(cabinet.notified ? 'on' : 'off')}</span>
          {/* Команда Tish в чужом кабинете: сообщения идут в Telegram самой лаборатории — включает их только она */}
          {!cabinet.support && <button type="button" className={cabinet.notified ? 'btn' : 'btn primary'} disabled={busy} onClick={() => void act(() => sendSite(cabinet.notified ? 'DELETE' : 'POST', '/web/l/notify'))}>{tr(cabinet.notified ? 'turnOff' : 'turnOn')}</button>}
        </Row>
        <Row title={tr('language')}><LangSwitch lang={lang} onChange={(l) => onLang(l as LinkLang)} /></Row>
        {telegram() && !cabinet.support && <Row title={tr('doorTitle')} hint={tr('doorHint')}><button type="button" className="btn" onClick={enterAsPatient}><LabIcon name="team" size={18} />{tr('doorPatient')}</button></Row>}
        {!lab && <Row title={tr('ownWork')} hint={tr('ownWorkHint')}><a className="btn" href="#/orders/new"><LabIcon name="plus" size={18} />{tr('add')}</a></Row>}
      </ul>
      {!install && setup}
      <p className="hint small">{tr('privacy')}</p>
    </LabPage>
  )
}

/** Настройка строкой: что это — слева, переключить — справа; на телефоне кнопка под словами. */
function Row({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return <li><span><strong>{title}</strong>{hint && <small className="hint">{hint}</small>}</span><div>{children}</div></li>
}
