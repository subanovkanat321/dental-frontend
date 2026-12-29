import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type PointerEvent } from 'react'

import { api, ApiError, fetchBlob, unwrap, type Schemas } from '../api/client'
import { EmptyState } from '../layout/EmptyState'
import { Loading } from '../layout/Loading'
import { Sheet } from '../layout/Sheet'
import { ask } from '../lib/confirm'
import { dateText } from './ortho'
import { degText, LANDMARKS, LINES, rows, type Code, type Point, type Points } from './orthoCeph'
import { isPdfView } from './pdf'
import { Thumb } from './Thumb'
import './orthoCeph.css'

type Cephs = Schemas['OrthoCephCephs']
type Ceph = Schemas['OrthoCephCeph']
type Target = Pick<Ceph, 'fileId'> & { points: Points; saved: boolean; title: string }

const pointsOf = (c: Ceph) => c.points as unknown as Points
const summary = (c: Ceph) => {
  const list = rows(pointsOf(c)).filter((r) => ['SNA', 'SNB', 'ANB'].includes(r.key))
  return list.length ? list.map((r) => `${r.title} ${degText(r.value)}`).join(' · ') : 'поставлены не все точки'
}

/** «Расчёт ТРГ» в блоке «Брекеты»: врач ставит точки на боковом снимке, углы считаются сами. */
export function OrthoCephSection({ patientId, readOnly }: { patientId: number; readOnly: boolean }) {
  const q = useQuery<Cephs>({
    queryKey: ['ortho-ceph', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/ortho/ceph', { params: { path: { patientId } } })),
    retry: false,
  })
  const [choosing, setChoosing] = useState(false)
  const [target, setTarget] = useState<Target | null>(null)
  if (!q.data) return null
  const items = q.data.items
  if (!items.length && readOnly) return null
  const openSaved = (c: Ceph) => setTarget({ fileId: c.fileId, points: pointsOf(c), saved: true, title: dateText(c.takenOn) })
  return (
    <div className="ortho-models">
      {items.length > 0 && (
        <>
          <h4>Расчёт ТРГ</h4>
          <ul aria-label="Расчёты ТРГ">
            {items.map((c) => (
              <li key={c.fileId}>
                <button type="button" className="ortho-model-row" onClick={() => openSaved(c)}>
                  <b>{dateText(c.takenOn)}</b><span>{summary(c)}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {!readOnly && <button type="button" className="btn" title="Точки на боковом снимке: углы по Штейнеру и Твиду" onClick={() => setChoosing(true)}>＋ Расчёт ТРГ</button>}
      {choosing && <ChooseImage patientId={patientId} onClose={() => setChoosing(false)} onPick={(fileId, title) => {
        setChoosing(false)
        const old = items.find((c) => c.fileId === fileId)
        if (old) openSaved(old)
        else setTarget({ fileId, points: {}, saved: false, title })
      }} />}
      {target && <CephSheet key={target.fileId} patientId={patientId} target={target} readOnly={readOnly} onClose={() => setTarget(null)} />}
    </div>
  )
}

/** Какой снимок считать: рентген пациента, без PDF. */
function ChooseImage({ patientId, onPick, onClose }: { patientId: number; onPick: (fileId: number, title: string) => void; onClose: () => void }) {
  const files = useQuery({
    queryKey: ['files', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/files', { params: { path: { patientId } } })),
  })
  const images = (files.data ?? []).filter((f) => f.kind === 'XRAY' && !isPdfView(f))
  return (
    <Sheet label="Снимок для расчёта" title="Выберите боковой снимок (ТРГ)" onClose={onClose}>
      {files.isPending ? <Loading /> : images.length === 0
        ? <EmptyState compact title="Рентгена пока нет">Загрузите снимок картинкой: медкарта → «Снимки и фото» → «Рентген».</EmptyState>
        : (
          <ul className="ceph-choose">
            {images.map((f) => {
              const title = f.caption ?? 'Снимок'
              return (
                <li key={f.id}>
                  <button type="button" onClick={() => onPick(f.id!, f.takenOn ? dateText(f.takenOn) : title)}>
                    <Thumb path={`/api/patients/${patientId}/files/${f.id}?thumb=true`} alt="" />
                    <span>{title}</span>
                    {f.takenOn && <span className="hint small">{dateText(f.takenOn)}</span>}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      {files.error && <p className="error" role="alert">{files.error.message}</p>}
    </Sheet>
  )
}

/** Снимок картинкой браузера: адрес живёт, пока открыто окно. */
function useImage(path: string) {
  const [state, setState] = useState<{ url?: string; error?: string }>({})
  useEffect(() => {
    let url: string | undefined
    const stop = new AbortController()
    fetchBlob(path, undefined, stop.signal).then((blob) => {
      if (stop.signal.aborted) return
      url = URL.createObjectURL(blob)
      setState({ url })
    }).catch((e: unknown) => {
      if (!stop.signal.aborted) setState({ error: e instanceof Error ? e.message : 'Снимок не открылся' })
    })
    return () => { stop.abort(); if (url) URL.revokeObjectURL(url) }
  }, [path])
  return state
}

const firstEmpty = (p: Points): Code | null => LANDMARKS.find((l) => !p[l.code])?.code ?? null

function CephSheet({ patientId, target, readOnly, onClose }: { patientId: number; target: Target; readOnly: boolean; onClose: () => void }) {
  const client = useQueryClient()
  const image = useImage(`/api/patients/${patientId}/files/${target.fileId}`)
  const [points, setPoints] = useState(target.points)
  const [current, setCurrent] = useState<Code | null>(() => (readOnly ? null : firstEmpty(target.points)))
  const [dirty, setDirty] = useState(false)
  const path = { patientId, fileId: target.fileId }
  const done = (fresh: Cephs) => {
    client.setQueryData(['ortho-ceph', patientId], fresh)
    onClose()
  }
  const save = useMutation<Cephs, ApiError>({
    mutationFn: () => unwrap(api.PUT('/api/patients/{patientId}/ortho/ceph/{fileId}', {
      params: { path }, body: { points: points as Record<string, number[]> } })),
    onSuccess: done,
  })
  const drop = useMutation<Cephs, ApiError>({
    mutationFn: () => unwrap(api.DELETE('/api/patients/{patientId}/ortho/ceph/{fileId}', { params: { path } })),
    onSuccess: done,
  })
  const place = (code: Code, at: Point) => { setPoints({ ...points, [code]: at }); setDirty(true) }
  // Точка поставлена — сразу следующая пустая; поправили уже стоявшую — тоже к первой пустой
  const settled = () => setCurrent(firstEmpty(points))
  const mark = LANDMARKS.find((l) => l.code === current)
  const count = LANDMARKS.filter((l) => points[l.code]).length
  const result = rows(points)

  return (
    <Sheet label="Расчёт ТРГ" title={`Расчёт ТРГ · ${target.title}`} wide dirty={dirty} onClose={onClose}>
      <div className="ceph">
        <div className="ceph-main">
          {!readOnly && (
            <p className="ceph-step" role="status">
              {mark ? <><b>{mark.title}</b><span>{mark.where}. {points[mark.code] ? 'Нажмите новое место.' : 'Нажмите это место на снимке.'}</span></>
                : <><b>Все точки стоят</b><span>Точку можно подвинуть пальцем или мышью.</span></>}
            </p>
          )}
          {image.error ? <p className="error" role="alert">{image.error}</p>
            : image.url ? <Canvas url={image.url} points={points} current={current} readOnly={readOnly} onPlace={place} onSettled={settled} onTake={setCurrent} />
              : <Loading />}
          {!readOnly && (
            <div className="ceph-codes" role="group" aria-label="Точки">
              {LANDMARKS.map((l) => (
                <button key={l.code} type="button" className="chip" aria-pressed={current === l.code} title={l.title} aria-label={`${l.title}${points[l.code] ? ', стоит' : ''}`}
                  onClick={() => setCurrent(l.code)}>{points[l.code] ? '✓ ' : ''}{short(l.code)}</button>
              ))}
            </div>
          )}
        </div>
        <section className="ceph-result" aria-label="Углы" aria-live="polite">
          {result.length ? (
            <table>
              <thead><tr><th scope="col">Угол</th><th scope="col">Сейчас</th><th scope="col">Норма</th></tr></thead>
              <tbody>
                {result.map((r) => (
                  <tr key={r.key}>
                    <th scope="row">{r.title}{r.note && <span className="hint small">{r.note}</span>}</th>
                    <td className="num" data-off={r.off || undefined}>{degText(r.value)}</td>
                    <td className="num hint">{r.norm}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="hint">Поставьте S, N и A — появится первый угол.</p>}
          <p className="hint small">Нормы Штейнера и Твида — средние для взрослых. Это подсказка, решение принимает врач.</p>
          {(save.error ?? drop.error) && <p className="error" role="alert">{(save.error ?? drop.error)!.message}</p>}
          {!readOnly && (
            <div className="model-actions">
              <button type="button" className="btn primary" disabled={save.isPending || count === 0 || !dirty} onClick={() => save.mutate()}>Сохранить расчёт</button>
              {target.saved && <button type="button" className="link danger-link" disabled={drop.isPending}
                onClick={() => void ask('Удалить расчёт? Сам снимок останется.', { ok: 'Удалить' }).then((ok) => ok && drop.mutate())}>Удалить расчёт</button>}
            </div>
          )}
        </section>
      </div>
    </Sheet>
  )
}

// Резцы на снимке без подписи: четыре точки рядом, слова закрывали бы сами зубы
const SHORT: Partial<Record<Code, string>> = { U1: 'ВР край', U1r: 'ВР корень', L1: 'НР край', L1r: 'НР корень' }
const short = (code: Code) => SHORT[code] ?? code

/** Попали в стоящую точку, если нажали ближе этого (доля ширины снимка) — тогда двигаем её. */
const NEAR = 0.025
const ZOOM = 3
const LENS = 120

function Canvas({ url, points, current, readOnly, onPlace, onSettled, onTake }: {
  url: string
  points: Points
  current: Code | null
  readOnly: boolean
  onPlace: (code: Code, at: Point) => void
  onSettled: () => void
  onTake: (code: Code) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  // Высота снимка в долях ширины: до загрузки картинки рисовать нечего
  const [ratio, setRatio] = useState(0)
  const [drag, setDrag] = useState<{ code: Code; at: Point; width: number } | null>(null)

  const where = (e: PointerEvent): { at: Point; width: number } => {
    const r = box.current!.getBoundingClientRect()
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
    const y = Math.min(ratio, Math.max(0, (e.clientY - r.top) / r.width))
    return { at: [x, y], width: r.width }
  }
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (readOnly || !ratio) return
    const { at, width } = where(e)
    const near = LANDMARKS.map((l) => ({ code: l.code, d: points[l.code] ? Math.hypot(points[l.code]![0] - at[0], points[l.code]![1] - at[1]) : 9 }))
      .sort((a, b) => a.d - b.d)[0]!
    // Выбрана ещё не поставленная точка — ставим её, даже рядом с другой (Me и Gn бывают вплотную)
    const code = current && !points[current] ? current : near.d < NEAR ? near.code : current
    if (!code) return
    e.preventDefault()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    onTake(code)
    setDrag({ code, at, width })
    onPlace(code, at)
  }
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag) return
    const { at, width } = where(e)
    setDrag({ code: drag.code, at, width })
    onPlace(drag.code, at)
  }
  const up = () => {
    if (!drag) return
    setDrag(null)
    onSettled()
  }
  // Лупа — в углу напротив пальца: под пальцем точку не видно
  const lens = drag && {
    backgroundImage: `url(${url})`,
    backgroundSize: `${drag.width * ZOOM}px auto`,
    backgroundPosition: `${LENS / 2 - drag.at[0] * drag.width * ZOOM}px ${LENS / 2 - drag.at[1] * drag.width * ZOOM}px`,
    [drag.at[0] < 0.5 ? 'right' : 'left']: 8,
  }
  return (
    <div ref={box} className="ceph-canvas" data-no-sheet-swipe data-testid="ceph-canvas" data-readonly={readOnly || undefined}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <img src={url} alt="Боковой снимок" draggable={false} onLoad={(e) => setRatio(e.currentTarget.naturalHeight / e.currentTarget.naturalWidth || 1)} />
      {ratio > 0 && (
        <svg viewBox={`0 0 1 ${ratio}`} aria-hidden="true">
          {LINES.map(([a, b]) => points[a] && points[b] && (
            <line key={a + b} x1={points[a]![0]} y1={points[a]![1]} x2={points[b]![0]} y2={points[b]![1]} />
          ))}
          {LANDMARKS.map((l) => points[l.code] && (
            <circle key={l.code} cx={points[l.code]![0]} cy={points[l.code]![1]} r={0.006} data-current={current === l.code || undefined} />
          ))}
        </svg>
      )}
      {ratio > 0 && LANDMARKS.map((l) => points[l.code] && !SHORT[l.code] && (
        <span key={l.code} className="ceph-name" style={{ left: `${points[l.code]![0] * 100}%`, top: `${(points[l.code]![1] / ratio) * 100}%` }}>{l.code}</span>
      ))}
      {lens && <span className="ceph-lens" style={lens} aria-hidden="true" />}
    </div>
  )
}
