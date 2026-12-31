import { useState, type ChangeEvent } from 'react'

import { ask } from '../../lib/confirm'
import { resizePhoto } from '../../medical/thumb'
import { sendSite, type SiteProblem } from '../web'
import { useLab } from './labContext'
import { LabIcon } from './LabIcon'
import { pageText } from './labPageTexts'
import { LabCard } from './LabUi'
import type { MyPage } from './useMyPage'

const MAX = 12
const PATH = '/web/l/page/photos'

/** «Фото работ»: можно выбрать сразу несколько; порядок — стрелками, подпись сохраняется сама, когда из поля вышли. */
export function LabPhotos({ photos, onChange }: { photos: MyPage['photos']; onChange: (mine: MyPage) => void }) {
  const { lang, tr, toast } = useLab()
  const t = pageText(lang)
  const [loading, setLoading] = useState<{ n: number; all: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const send = async (method: 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<boolean> => {
    setBusy(true)
    const { status, data, problem } = await sendSite<MyPage>(method, path, body)
    setBusy(false)
    if (data) onChange(data)
    else toast({ bad: true, text: why(status, problem) })
    return data != null
  }
  const why = (status: number, problem: SiteProblem | null) => status === 0 ? tr('noData') : problem?.errors?.[0]?.message ?? problem?.detail ?? tr('failed')
  const pick = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...e.target.files ?? []].slice(0, MAX - photos.length)
    e.target.value = ''
    for (const [i, file] of files.entries()) {
      setLoading({ n: i + 1, all: files.length })
      const form = new FormData()
      try {
        form.append('photo', await resizePhoto(file, 1600, 0.82), 'work.jpg')
      } catch {
        toast({ bad: true, text: t('badPhoto') })
        continue
      }
      if (!await send('POST', PATH, form)) break
    }
    setLoading(null)
  }
  const move = (i: number, d: -1 | 1) => {
    const ids = photos.map((p) => p.id)
    const [id] = ids.splice(i, 1)
    ids.splice(i + d, 0, id!)
    void send('PUT', `${PATH}/order`, { ids })
  }
  const remove = (id: number) => void ask(t('removePhotoAsk'), { ok: t('removeOk'), cancel: t('cancel') }).then((yes) => yes && send('DELETE', `${PATH}/${id}`))
  return (
    <LabCard title={t('photos')} count={photos.length || undefined} hint={t(photos.length > 0 ? 'photosHint' : 'photosNone', { max: MAX })}>
      <ol className="lab-photos">
        {photos.map((p, i) => (
          <li key={p.id}>
            <img src={p.url} alt={p.caption ?? t('photoN', { n: i + 1 })} loading="lazy" />
            <input defaultValue={p.caption ?? ''} maxLength={60} placeholder={t('captionPh')} aria-label={t('caption', { n: i + 1 })}
              onBlur={(e) => { if (e.target.value.trim() !== (p.caption ?? '')) void send('PUT', `${PATH}/${p.id}`, { caption: e.target.value.trim() }) }} />
            <span className="lab-photo-tools">
              <button type="button" className="lab-iconbtn" aria-label={t('earlier', { n: i + 1 })} disabled={i === 0 || busy} onClick={() => move(i, -1)}><LabIcon name="back" /></button>
              <button type="button" className="lab-iconbtn" aria-label={t('later', { n: i + 1 })} disabled={i === photos.length - 1 || busy} onClick={() => move(i, 1)}><LabIcon name="next" /></button>
              <button type="button" className="lab-iconbtn" aria-label={t('removePhoto', { n: i + 1 })} disabled={busy} onClick={() => remove(p.id)}><LabIcon name="trash" /></button>
            </span>
          </li>
        ))}
        {photos.length < MAX && (
          <li>
            <label className="lab-photo-add">
              <LabIcon name="image" size={28} /><strong>{loading ? t('uploading', loading) : t('addPhoto')}</strong>
              <input id="lab-photo-input" type="file" accept="image/*" multiple className="sr-only" disabled={loading != null} onChange={(e) => void pick(e)} />
            </label>
          </li>
        )}
      </ol>
      <p className="hint small">{t('photoRule')}</p>
    </LabCard>
  )
}
