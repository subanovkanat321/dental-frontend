import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap } from '../api/client'
import { DateInput } from '../layout/DateInput'
import { Segments } from '../layout/Segments'
import { Select } from '../layout/Select'
import { Sheet } from '../layout/Sheet'
import { todayIn } from '../lib/time'
import { dateText } from './ortho'
import { ANGLES, captionOf, shootsOf, type Angle, type FileView, type Shoot } from './photoProtocol'
import { Thumb } from './Thumb'
import { uploadPatientPhoto } from './uploadPhoto'
import './photoProtocol.css'

/**
 * Фотопротокол ортодонта: восемь ракурсов с рисунком и подсказкой, как снимать, и сравнение двух съёмок по ракурсам. Фото лежат
 * в «Снимках и фото» пациента, ракурс — их подпись, отдельного хранилища нет.
 */
export function PhotoProtocolSection({ patientId, readOnly }: { patientId: number; readOnly: boolean }) {
  const files = useQuery({
    queryKey: ['files', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/files', { params: { path: { patientId } } })),
  })
  const [open, setOpen] = useState(false)
  const shoots = shootsOf(files.data ?? [])
  if (!files.data || (readOnly && !shoots.length)) return null
  const last = shoots[0]
  return (
    <div className="ortho-models">
      {last && (
        <>
          <h4>Фотопротокол</h4>
          <ul aria-label="Съёмки">
            <li>
              <button type="button" className="ortho-model-row" onClick={() => setOpen(true)}>
                <b>{dateText(last.day)}: снято {Object.keys(last.photos).length} из {ANGLES.length}</b>
                <span>{shoots.length > 1 ? `Съёмок ${shoots.length}, первая ${dateText(shoots[shoots.length - 1]!.day)}. Можно сравнить` : 'Следующую съёмку можно будет сравнить с этой'}</span>
              </button>
            </li>
          </ul>
        </>
      )}
      {!readOnly && !last && <button type="button" className="btn" title="Восемь ракурсов с подсказками и сравнение съёмок" onClick={() => setOpen(true)}>＋ Фотопротокол</button>}
      {open && <ProtocolSheet patientId={patientId} shoots={shoots} readOnly={readOnly} onClose={() => setOpen(false)} />}
    </div>
  )
}

function ProtocolSheet({ patientId, shoots, readOnly, onClose }: { patientId: number; shoots: Shoot[]; readOnly: boolean; onClose: () => void }) {
  const today = todayIn()
  const [mode, setMode] = useState<'shoot' | 'compare'>('shoot')
  const [day, setDay] = useState(readOnly ? shoots[0]?.day ?? today : today)
  const [large, setLarge] = useState<{ angle: Angle; file: FileView } | null>(null)
  const photos = shoots.find((s) => s.day === day)?.photos ?? {}
  if (large) {
    return (
      <Sheet label={large.angle.name} title={`${large.angle.name} · ${dateText(large.file.takenOn!)}`} onClose={() => setLarge(null)} wide>
        <div className="protocol-large"><Thumb path={`/api/patients/${patientId}/files/${large.file.id}`} alt={large.angle.name} /></div>
      </Sheet>
    )
  }
  return (
    <Sheet label="Фотопротокол" title="Фотопротокол" onClose={onClose} wide>
      <div className="protocol">
        {shoots.length > 1 && (
          <Segments label="Что показать" value={mode} onChange={setMode} options={[{ value: 'shoot', label: 'Съёмка' }, { value: 'compare', label: 'Сравнить' }]} />
        )}
        {mode === 'compare' && shoots.length > 1 ? <Compare patientId={patientId} shoots={shoots} onOpen={(angle, file) => setLarge({ angle, file })} /> : (
          <>
            <div className="protocol-day">
              <div className="field"><span>Дата съёмки</span><DateInput value={day} max={today} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label="Дата съёмки" /></div>
              <p role="status">Снято {Object.keys(photos).length} из {ANGLES.length}</p>
            </div>
            {shoots.some((s) => s.day !== day) && (
              <div className="protocol-days" role="group" aria-label="Прошлые съёмки">
                {shoots.filter((s) => s.day !== day).map((s) => <button key={s.day} type="button" className="chip" onClick={() => setDay(s.day)}>{dateText(s.day)}</button>)}
              </div>
            )}
            <ul className="protocol-grid">
              {ANGLES.map((a) => <Tile key={`${day}-${a.code}`} patientId={patientId} angle={a} day={day} file={photos[a.code]} readOnly={readOnly} onOpen={(file) => setLarge({ angle: a, file })} />)}
            </ul>
          </>
        )}
      </div>
    </Sheet>
  )
}

function Tile({ patientId, angle, day, file, readOnly, onOpen }: {
  patientId: number; angle: Angle; day: string; file?: FileView; readOnly: boolean; onOpen: (f: FileView) => void
}) {
  const client = useQueryClient()
  const send = useMutation<unknown, Error, File>({
    mutationFn: (f) => uploadPatientPhoto(patientId, f, { kind: 'PHOTO', caption: captionOf(angle), takenOn: day }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['files', patientId] }),
  })
  const pick = (again: boolean) => (
    <label className={again ? 'btn small' : 'protocol-pick'}>
      {again ? 'Переснять' : <><Sketch code={angle.code} /><span className="protocol-add">{send.isPending ? 'Загружаем…' : '📷 Добавить'}</span></>}
      <input type="file" accept="image/*" className="sr-only" aria-label={again ? `Переснять: ${angle.name}` : angle.name} disabled={send.isPending}
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) send.mutate(f) }} />
    </label>
  )
  return (
    <li>
      {file ? (
        <button type="button" className="protocol-photo" onClick={() => onOpen(file)} aria-label={`${angle.name}: открыть крупно`}>
          <Thumb path={`/api/patients/${patientId}/files/${file.id}?thumb=true`} alt="" />
        </button>
      ) : readOnly ? <div className="protocol-pick is-empty"><Sketch code={angle.code} /></div> : pick(false)}
      <b>{angle.name}</b>
      {file ? !readOnly && pick(true) : <span className="hint small">{angle.tip}</span>}
      {send.error && <span className="error" role="alert">{send.error instanceof ApiError ? send.error.message : 'Это не картинка или она не открылась'}</span>}
    </li>
  )
}

/** Две съёмки рядом по ракурсам: слева раньше, справа позже. */
function Compare({ patientId, shoots, onOpen }: { patientId: number; shoots: Shoot[]; onOpen: (a: Angle, f: FileView) => void }) {
  const [before, setBefore] = useState(shoots[shoots.length - 1]!.day)
  const [after, setAfter] = useState(shoots[0]!.day)
  const options = shoots.map((s) => <option key={s.day} value={s.day}>{dateText(s.day)}</option>)
  const pair = [before, after].map((d) => shoots.find((s) => s.day === d)?.photos ?? {})
  const rows = ANGLES.filter((a) => pair[0]![a.code] && pair[1]![a.code])
  return (
    <>
      <div className="protocol-pair">
        <label className="field"><span>Было</span><Select value={before} onChange={(e) => setBefore(e.target.value)} aria-label="Было">{options}</Select></label>
        <label className="field"><span>Стало</span><Select value={after} onChange={(e) => setAfter(e.target.value)} aria-label="Стало">{options}</Select></label>
      </div>
      {before === after ? <p className="hint">Выберите две разные съёмки.</p> : !rows.length ? <p className="hint">В этих съёмках нет одинаковых ракурсов.</p> : rows.map((a) => (
        <section key={a.code} className="protocol-row" aria-label={a.name}>
          <h4>{a.name}</h4>
          <div className="protocol-pair">
            {pair.map((p, i) => (
              <button key={i} type="button" className="protocol-photo" onClick={() => onOpen(a, p[a.code]!)} aria-label={`${a.name}, ${i ? 'стало' : 'было'}: открыть крупно`}>
                <Thumb path={`/api/patients/${patientId}/files/${p[a.code]!.id}`} alt="" />
              </button>
            ))}
          </div>
        </section>
      ))}
    </>
  )
}

const TEETH_X = [22, 33, 44, 56, 67, 78]
const MOUTH = <path d="M10 30C24 12 76 12 90 30C76 50 24 50 10 30Z" />
const ARCH = <path d="M20 52C18 24 34 10 50 10S82 24 80 52M34 52C33 34 40 25 50 25S67 34 66 52" />

/** Рисунок ракурса линиями: где в кадре лицо, зубы или дуга. */
function Sketch({ code }: { code: string }) {
  const face = (mouth: string) => <><path d="M50 6C34 6 30 18 31 30C32 44 41 55 50 55S68 44 69 30C70 18 66 6 50 6Z" /><path d="M41 26h4M55 26h4M50 28v7" /><path d={mouth} /></>
  return (
    <svg viewBox="0 0 100 62" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {code === 'face' && face('M44 43h12')}
      {code === 'smile' && face('M42 41C46 48 54 48 58 41Z')}
      {code === 'profile' && <path d="M40 6C56 5 64 13 64 22L70 32L64 34L66 39L63 42L64 47C63 52 56 52 52 50L50 57M40 6C28 9 26 24 31 34L30 57M42 27c4-3 6 4 1 6" />}
      {code === 'front' && <>{MOUTH}<path d="M14 30h72" />{TEETH_X.map((x) => <path key={x} d={`M${x} 20v20`} />)}</>}
      {(code === 'right' || code === 'left') && (
        <g transform={code === 'left' ? 'matrix(-1 0 0 1 100 0)' : undefined}>
          <path d="M12 16C30 10 66 12 88 24V38C66 50 30 52 12 46ZM12 31h76M30 13v36M48 13v36M62 15v32M74 19v24" />
        </g>
      )}
      {code === 'upper' && ARCH}
      {code === 'lower' && <g transform="matrix(1 0 0 -1 0 62)">{ARCH}</g>}
    </svg>
  )
}
