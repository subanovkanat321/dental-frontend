import { useRef, useState } from 'react'

import { PrintSheet } from '../print/PrintSheet'
import { SheetSend } from '../print/SheetSend'
import { dayText } from '../warranty/text'
import type { Implant } from './api'
import { ImplantArt } from './ImplantArt'
import { sizeText, systemText } from './text'

/** Чей паспорт: имя и дата рождения печатаются на листе, телефон — открыть чат WhatsApp пациента. */
export type PassportPatient = { fullName?: string | null; birthDate?: string | null; phone?: string | null }

/**
 * «Паспорт импланта»: лист с шапкой клиники — что именно стоит у пациента. Печатают или отдают картинкой; пациент видит то же
 * в своём приложении, в «Лечении».
 */
export function ImplantPassport({ patient, implants, onClose }: { patient: PassportPatient; implants: Implant[]; onClose: () => void }) {
  const sheet = useRef<HTMLElement>(null)
  const [sending, setSending] = useState(false)
  const label = 'Паспорт импланта'
  return (
    <PrintSheet title={label} onClose={onClose} sheetRef={sheet}
      tools={
        <>
          <button type="button" className="btn" onClick={() => setSending(true)}>📷 Отправить картинкой</button>
          {sending && (
            <SheetSend label={label} image={{ fileName: 'pasport-implanta.png' }} sheet={() => sheet.current} telegram={false} phone={patient.phone}
              onClose={() => setSending(false)} />
          )}
        </>
      }>
      {() => <ImplantPassportPaper patient={patient} implants={implants} />}
    </PrintSheet>
  )
}

export function ImplantPassportPaper({ patient, implants }: { patient: PassportPatient; implants: Implant[] }) {
  return (
    <>
      <h1>{implants.length > 1 ? 'Паспорт имплантов' : 'Паспорт импланта'}</h1>
      <dl>
        <dt>Пациент</dt><dd>{patient.fullName}</dd>
        {patient.birthDate && <><dt>Дата рождения</dt><dd>{dayText(patient.birthDate)}</dd></>}
      </dl>
      {implants.map((i) => (
        <section key={i.id} className="passport-implant" aria-label={`Зуб ${i.tooth}`}>
          <ImplantArt tooth={i.tooth} stage={i.stage} diameterMm={i.diameterMm} lengthMm={i.lengthMm} />
          <div>
            <h2>Зуб {i.tooth} · {systemText(i)}</h2>
            <dl>
              {rows(i).map(([k, v]) => <PaperRow key={k} name={k} value={v} />)}
            </dl>
          </div>
        </section>
      ))}
      <p className="passport-note">Сохраните этот лист: по нему в любой клинике подберут к импланту коронку и инструменты.</p>
      <div className="doc-signs"><span>Врач ______________</span></div>
    </>
  )
}

function PaperRow({ name, value }: { name: string; value: string }) {
  return <><dt>{name}</dt><dd>{value}</dd></>
}

/** Строки паспорта; чего не записали — прочерком: по листу видно, что этого не знают, а не забыли напечатать. */
function rows(i: Implant): [string, string][] {
  return [
    ['Размер', sizeText(i.diameterMm, i.lengthMm) || '—'], ['Платформа', i.platform || '—'], ['Номер в каталоге (REF)', i.article || '—'],
    ['Партия (LOT)', i.lot || '—'], ['Установлен', i.placedOn ? dayText(i.placedOn) : '—'], ['Врач', i.doctorName || '—'],
    ['Коронка', i.crownedOn ? [i.crown, dayText(i.crownedOn)].filter(Boolean).join(', ') : i.crownFrom ? `ещё не стоит; можно с ${dayText(i.crownFrom)}` : 'ещё не стоит'],
  ]
}
