import type { ReactNode } from 'react'

import type { T } from '../patient/i18n'
import type { useWebChild } from './useWebChild'

/** Галочка «Записываю ребёнка» (смешанная клиника) и поля ребёнка: имя, возраст или дата рождения. */
export function WebChildFields({ t, audience, child, childOn, setChildOn, nameRef, ageRef, birthRef, err, onChange }:
  ReturnType<typeof useWebChild> & { t: T; err: (key: string) => ReactNode; onChange: () => void }) {
  return (
    <>
      {audience === 'MIXED' && (
        <label className="check web-child-toggle"><input type="checkbox" checked={childOn} onChange={(e) => { setChildOn(e.target.checked); onChange() }} />
          {' '}{t('bookingChild')}</label>
      )}
      {child && (
        <fieldset className="web-child">
          <legend>{t('childTitle')}</legend>
          <label className="field"><span>{t('childName')}</span>
            <input ref={nameRef} name="childName" maxLength={200} autoComplete="off" /></label>
          {err('childName')}
          <div className="web-child-age">
            <label className="field"><span>{t('childAge')}</span>
              <input ref={ageRef} name="childAge" inputMode="numeric" maxLength={2} autoComplete="off" /></label>
            <label className="field"><span>{t('childBirth')}</span>
              <input ref={birthRef} name="childBirthDate" type="date" /></label>
          </div>
          {err('childAge')}
          {err('childBirth')}
        </fieldset>
      )}
    </>
  )
}
