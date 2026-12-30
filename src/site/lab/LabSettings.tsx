import { useEffect, useState } from 'react'

import { enterAsPatient } from '../../lib/door'
import { telegram } from '../../lib/telegram'
import { whatsappUrl } from '../../lib/texts'
import { formatPhone } from '../../lib/time'
import { LangSwitch } from '../LangSwitch'
import type { LinkLang } from '../linkPage'
import { getJson, sendSite, type Links } from '../web'
import { useLab } from './labContext'
import { LabIcon } from './LabIcon'
import { LabInstallCard } from './LabInstall'
import { teamText } from './labTeamTexts'
import { LabCard, LabPage } from './LabUi'

/** «Настройки» — только то, что лаборатория решает сама: подпись, уведомления, язык и выход. install — пришли за шагами установки: они первыми. */
export function LabSettings({ install, onLogout, onLang }: { install: boolean; onLogout: () => void; onLang: (lang: LinkLang) => void }) {
  const { lang, tr, data, lab, busy, act, can } = useLab()
  const { cabinet, own } = data
  const [support, setSupport] = useState<string | null>(null)
  useEffect(() => { void getJson<Links>('/web/links').then((r) => setSupport(r.data?.supportWhatsapp ?? null)) }, [])
  return (
    <LabPage title={tr('settings')}>
      <div className="lab-cols is-even">
        <div className="lab-col">
          {install && !cabinet.support && <LabInstallCard />}
          {lab && can.setup && <LabCard title={tr('profile')}><LabName key={own.labName ?? ''} name={own.labName ?? ''} /></LabCard>}
          <LabCard title={tr('news')} hint={tr(lab ? 'newsLab' : 'newsTech')}>
            <div className="lab-setrow">
              <span className={cabinet.notified ? 'lab-stage is-DONE' : 'lab-stage is-SHIPPED'}>{tr(cabinet.notified ? 'on' : 'off')}</span>
              {/* Команда Tish в чужом кабинете: сообщения идут в Telegram самой лаборатории — включает их только она */}
              {!cabinet.support && <button type="button" className={cabinet.notified ? 'btn' : 'btn primary'} disabled={busy} onClick={() => void act(() => sendSite(cabinet.notified ? 'DELETE' : 'POST', '/web/l/notify'))}>{tr(cabinet.notified ? 'turnOff' : 'turnOn')}</button>}
            </div>
          </LabCard>
        </div>
        <div className="lab-col">
          <LabCard title={tr('account')} hint={lab ? can.owner ? tr('accountHint') : teamText(lang)(cabinet.role as 'ADMIN' | 'MANAGER') : undefined}>
            <div className="lab-setrow">
              <strong className="num">{formatPhone(cabinet.labPhone)}</strong>
              <button type="button" className="btn" onClick={onLogout}><LabIcon name={cabinet.support ? 'back' : 'out'} size={18} />{tr(cabinet.support ? 'asTeamBack' : 'logout')}</button>
            </div>
          </LabCard>
          {telegram() && !cabinet.support && (
            <LabCard title={tr('doorTitle')} hint={tr('doorHint')}>
              <button type="button" className="btn lab-start-btn" onClick={enterAsPatient}><LabIcon name="team" size={18} />{tr('doorPatient')}</button>
            </LabCard>
          )}
          {!install && !cabinet.support && <LabInstallCard />}
          <LabCard title={tr('language')}><LangSwitch lang={lang} onChange={(l) => onLang(l as LinkLang)} /></LabCard>
          {support && (
            <LabCard title={tr('support')} hint={tr('supportHint')}>
              <a className="btn lab-start-btn" href={whatsappUrl(support, tr('supportText'))} target="_blank" rel="noopener noreferrer"><LabIcon name="whatsapp" size={18} />{tr('supportWrite')}</a>
            </LabCard>
          )}
          {!lab && <LabCard title={tr('ownWork')} hint={tr('ownWorkHint')}><a className="btn lab-start-btn" href="#/orders/new"><LabIcon name="plus" size={18} />{tr('add')}</a></LabCard>}
        </div>
      </div>
      <p className="hint small">{tr('privacy')}</p>
    </LabPage>
  )
}

function LabName({ name: was }: { name: string }) {
  const { tr, busy, act } = useLab()
  const [name, setName] = useState<string | null>(null)
  if (name == null) {
    return (
      <>
        <div className="lab-setrow"><strong>{was || tr('noName')}</strong><button type="button" className="btn" onClick={() => setName(was)}><LabIcon name="edit" size={18} />{tr('edit')}</button></div>
        <p className="hint small">{tr('labNameHint')}</p>
      </>
    )
  }
  return (
    <form className="lab-task-form" onSubmit={(e) => { e.preventDefault(); void act(() => sendSite('POST', '/web/l/own/name', { name: name.trim() })).then((ok) => { if (ok) setName(null) }) }}>
      <label className="field"><span>{tr('labName')}</span><input value={name} maxLength={80} autoComplete="organization" onChange={(e) => setName(e.target.value)} /></label>
      <p className="hint small">{tr('labNameHint')}</p>
      <div className="lab-task-actions">
        <button type="submit" className="btn primary" disabled={busy || !name.trim()}>{tr('save')}</button>
        <button type="button" className="btn" onClick={() => setName(null)}>{tr('cancel')}</button>
      </div>
    </form>
  )
}
