import { lazy, Suspense, useEffect, useState, type ChangeEvent } from 'react'

import type { Schemas } from '../../api/client'
import { ask } from '../../lib/confirm'
import { useBack } from '../../lib/back'
import { dateOf } from '../../lib/time'
import { resizePhoto } from '../../medical/thumb'
import { linkDayText } from '../linkPage'
import { PhotoLightbox } from '../PhotoLightbox'
import { getJson, patchJson, sendSite, type SiteProblem } from '../web'
import { useLab } from './labContext'
import { fileText, MAX_BYTES, sizeText, suits } from './labFileTexts'
import { teethText } from './labTeethTexts'
import { LabIcon, type LabIconName } from './LabIcon'
import { LabPassport } from './LabPassport'
import { passportText } from './labPassportTexts'
import { LabCard } from './LabUi'

// Просмотр скана тянет three.js — только по кнопке
const LabStl = lazy(() => import('./LabStl'))

type Files = Schemas['LabFileViewsFiles']
type LabFile = Files['files'][number]

/**
 * «Фото и файлы» заказа: снимок работы с этапа, скан, PDF. path — заказ или задание техника (/web/l/own/orders/9, /web/l/my/5/12,
 * /web/l/tasks/7), passport — работа готова, можно сделать паспорт с гарантией. Список у них общий, кто что может удалить и что видит клиника — говорит сервер. Фото с телефона ужимаем, файл уходит как есть.
 */
export function LabFiles({ path, passport = false }: { path: string; passport?: boolean }) {
  const { lang, tr, toast, lab } = useLab()
  const t = fileText(lang)
  const [{ files, max }, setFiles] = useState<Files>({ files: [], max: Infinity })
  const [loading, setLoading] = useState<{ n: number; all: number } | null>(null)
  const [open, setOpen] = useState<number | null>(null)
  const [scan, setScan] = useState<LabFile | null>(null)
  const [making, setMaking] = useState(false)
  useBack(open == null ? null : () => setOpen(null))
  useEffect(() => {
    let here = true
    void getJson<Files>(`${path}/files`).then(({ data }) => { if (here && data) setFiles(data) })
    return () => { here = false }
  }, [path])
  const photos = files.filter((f) => f.photo)
  const shown = open == null ? undefined : photos[open]
  const by = (f: LabFile) => [f.stage, f.clinic === 'FROM' ? t('fromClinic') : f.tech ?? t('owner'), linkDayText(lang, dateOf(f.at)), (f.clinic === 'SHOWN' || f.clinic === 'SENT') && t('seen')].filter(Boolean).join(' · ')
  const failed = (status: number, problem: SiteProblem | null) => toast({ bad: true, text: status === 0 ? tr('noData') : problem?.errors?.[0]?.message ?? problem?.detail ?? tr('failed') })
  const add = async (e: ChangeEvent<HTMLInputElement>, photo: boolean) => {
    const picked = [...e.target.files ?? []]
    e.target.value = ''
    const wrong = (text: string) => toast({ bad: true, text })
    // Присланное клиникой место лаборатории не занимает
    const own = (list: LabFile[]) => list.filter((f) => f.clinic !== 'FROM').length
    let count = own(files)
    for (const [i, file] of picked.entries()) {
      if (count >= max) {
        wrong(t('tooMany', { max }))
        break
      }
      setLoading({ n: i + 1, all: picked.length })
      const body = photo ? await resizePhoto(file, 1600, 0.82).catch(() => null) : file
      if (!body || body.size > MAX_BYTES || !photo && !suits(file)) {
        wrong(!body ? t('badPhoto') : t(suits(file) ? 'tooBig' : 'badKind', { name: file.name }))
        continue
      }
      const form = new FormData()
      form.append('file', body, photo ? `${file.name.replace(/\.[^.]*$/, '') || 'photo'}.jpg` : file.name)
      const { status, data, problem } = await sendSite<Files>('POST', `${path}/files`, form)
      if (!data) {
        failed(status, problem)
        break
      }
      count = own(data.files)
      setFiles(data)
    }
    setLoading(null)
  }
  const remove = async (f: LabFile) => {
    setOpen(null)
    if (!await ask(f.photo ? t('removePhoto') : t('removeAsk', { name: f.name }), { ok: t('remove'), cancel: t('cancel'), danger: true })) return
    const { status, problem } = await sendSite('DELETE', f.url)
    if (status === 204) setFiles((was) => ({ ...was, files: was.files.filter((x) => x.id !== f.id) }))
    else failed(status, problem)
  }
  const share = async (f: LabFile) => {
    const shared = f.clinic === 'HIDDEN'
    const { status, problem } = await patchJson(f.url, { shared })
    if (status >= 200 && status < 300) setFiles((was) => ({ ...was, files: was.files.map((x) => x.id === f.id ? { ...x, clinic: shared ? 'SHOWN' : 'HIDDEN' } : x) }))
    else failed(status, problem)
  }
  const canShare = (f: LabFile) => f.clinic === 'SHOWN' || f.clinic === 'HIDDEN'
  const pick = (icon: LabIconName, label: string, photo: boolean) => (
    <label className={loading ? 'btn is-off' : 'btn'}>
      <LabIcon name={icon} size={20} />{label}
      <input type="file" accept={photo ? 'image/*' : undefined} multiple className="sr-only" disabled={loading != null} onChange={(e) => void add(e, photo)} />
    </label>
  )
  return (
    <LabCard title={t('files')} count={files.length || undefined} className="is-files">
      {photos.length > 0 && (
        <ul className="lab-shots">
          {photos.map((f, i) => (
            <li key={f.id}>
              <button type="button" aria-label={`${t('photoN', { n: i + 1 })}: ${by(f)}`} onClick={() => setOpen(i)}><img src={f.url} alt="" loading="lazy" /></button>
              <span>{f.clinic === 'FROM' ? t('fromClinic') : f.stage ?? f.tech ?? linkDayText(lang, dateOf(f.at))}</span>
              {(f.clinic === 'SHOWN' || f.clinic === 'SENT') && <span className="is-seen">{t('seen')}</span>}
            </li>
          ))}
        </ul>
      )}
      {files.length > photos.length && (
        <ul className="lab-filelist">
          {files.filter((f) => !f.photo).map((f) => (
            <li key={f.id}>
              <a href={f.url} download={f.name}><LabIcon name="doc" /><span><strong>{f.name}</strong><small>{sizeText(lang, f.bytes)} · {by(f)}</small></span></a>
              {/\.(stl|ply)$/i.test(f.name) && <button type="button" className="btn small lab-see3d" aria-label={teethText(lang)('open3dN', { name: f.name })} onClick={() => setScan(f)}>{teethText(lang)('open3d')}</button>}
              {canShare(f) && <button type="button" className="btn small" aria-label={t(f.clinic === 'SHOWN' ? 'hideN' : 'showN', { name: f.name })} onClick={() => void share(f)}>{t(f.clinic === 'SHOWN' ? 'hide' : 'show')}</button>}
              {f.removable && <button type="button" className="lab-iconbtn" aria-label={t('removeN', { name: f.name })} onClick={() => void remove(f)}><LabIcon name="trash" /></button>}
            </li>
          ))}
        </ul>
      )}
      <div className="lab-fileadd">{pick('image', t('photo'), true)}{pick('doc', t('file'), false)}
        {passport && !making && <button type="button" className="btn" onClick={() => setMaking(true)}><LabIcon name="check" size={20} />{passportText(lang)('passport')}</button>}</div>
      {passport && making && <LabPassport path={path} onCancel={() => setMaking(false)} onDone={(made) => { setFiles(made); setMaking(false) }} />}
      {loading && <p className="hint" role="status">{t('uploading', loading)}</p>}
      <p className="hint small">{t(lab ? 'rule' : 'ruleTech')} {t('kinds')}</p>
      {scan && <Suspense fallback={null}><LabStl lang={lang} url={scan.url} name={scan.name} onClose={() => setScan(null)} /></Suspense>}
      {shown && open != null && (
        <PhotoLightbox photos={photos.map((f) => ({ id: f.id, url: f.url, caption: by(f) }))} index={open} onIndex={setOpen} onClose={() => setOpen(null)} lang={lang}
          actions={<>{canShare(shown) && <button type="button" onClick={() => void share(shown)}>{t(shown.clinic === 'SHOWN' ? 'hide' : 'show')}</button>}{shown.removable && <button type="button" onClick={() => void remove(shown)}>{t('remove')}</button>}</>} />
      )}
    </LabCard>
  )
}
