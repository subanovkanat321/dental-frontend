import { useState, type FormEvent } from 'react'

import { Capsule } from '../../layout/Capsule'
import { Select } from '../../layout/Select'
import { labCalled } from '../../lib/clinicName'
import { CITIES, cityName } from '../../lib/clinicSearch'
import { ask } from '../../lib/confirm'
import { labAbout, labUrl } from '../../lib/labSite'
import { qrSvg, useQr } from '../../lib/qr'
import { QrSvg } from '../../lib/QrSvg'
import { whatsappUrl } from '../../lib/texts'
import { formatPhone, somText } from '../../lib/time'
import { sendSite, type SiteProblem } from '../web'
import { useKept, useLab } from './labContext'
import { helpHref } from './labHelpTexts'
import { LabAboutPage } from './LabAboutPage'
import { LabIcon } from './LabIcon'
import { pageText } from './labPageTexts'
import { LabPhotos } from './LabPhotos'
import { LabSaveBar } from './LabSaveBar'
import { LabCard, LabEmpty, LabFold } from './LabUi'
import { useMyPage, type MyPage, type PageDraft } from './useMyPage'

const FIELDS = ['name', 'city', 'address', 'hours', 'about', 'instagram'] as const
type Field = (typeof FIELDS)[number]
type Form = Record<Field, string>

const formOf = (mine: MyPage): Form => ({ name: mine.name ?? '', city: mine.city ?? '', address: mine.address ?? '', hours: mine.hours ?? '', about: mine.about ?? '', instagram: mine.instagram ?? '' })
const draftOf = (form: Form): PageDraft => Object.fromEntries(FIELDS.map((f) => [f, form[f].trim() || undefined]))

/**
 * «Моя страница» (V563 бэкенда) — сайт лаборатории tish.kg/lab/<код>: открыта ли, чего не хватает, тексты и фото. Без нажатия «Открыть
 * страницу» её не видит никто: телефон и цены лаборатория показывает всем только по своему решению.
 */
export function LabMyPage() {
  const { lang, tr, data, reload, toast } = useLab()
  const t = pageText(lang)
  const { mine, setMine, failed, load } = useMyPage()
  const [draft, setDraft] = useKept<Form>('page')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<SiteProblem | null>(null)
  if (!mine) return <LabAboutPage at="page" sub={t('pageSub')}>{failed ? <LabEmpty icon="page" title={t('pageFailed')}><button type="button" className="btn" onClick={() => void load()}>{tr('retry')}</button></LabEmpty> : <p className="hint">{tr('loading')}</p>}</LabAboutPage>

  // Страницу ещё не сохраняли — часы и рассказ о себе уже вписаны: поправить быстрее, чем начинать с пустого
  const fresh = !mine.code && draft === undefined
  const story = (city: string) => labAbout({ city: city || undefined, prices: data.own.prices }, lang)
  const form = draft ?? (fresh ? { ...formOf(mine), hours: t('hoursPh'), about: story('') } : formOf(mine))
  const changed = (fresh || draft !== undefined) && JSON.stringify(draftOf(form)) !== JSON.stringify(draftOf(formOf(mine)))
  const set = (part: Partial<Form>) => {
    setDraft({ ...form, ...part })
    setProblem(null)
  }
  const save = async (): Promise<boolean> => {
    setBusy(true)
    const { status, data: next, problem: bad } = await sendSite<MyPage>('PUT', '/web/l/page', draftOf(form))
    if (next) {
      setMine(next)
      setDraft(undefined)
      // Название — ещё и в меню, и в сообщениях клиникам
      await reload()
    } else setProblem(status === 0 ? { detail: tr('noData') } : bad ?? {})
    setBusy(false)
    return next != null
  }
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!busy && await save()) toast({ text: t(mine.published ? 'saved' : 'savedClosed') })
  }
  const publish = async (published: boolean) => {
    if (published && !form.name.trim()) {
      setProblem({ errors: [{ field: 'name', message: t('needName') }] })
      return focusOn('name')
    }
    const yes = published ? await ask(t('publishAsk', { phone: formatPhone(mine.phone) }), { ok: t('publishOk'), cancel: t('cancel'), danger: false }) : await ask(t('hideAsk'), { ok: t('hideOk'), cancel: t('cancel') })
    if (!yes || published && changed && !await save()) return
    setBusy(true)
    const { status, data: next, problem: bad } = await sendSite<MyPage>('PUT', '/web/l/page/published', { published })
    if (next) {
      setMine(next)
      await reload()
      toast({ text: t(published ? 'published' : 'hidden') })
    } else toast({ bad: true, text: status === 0 ? tr('noData') : bad?.detail ?? tr('failed') })
    setBusy(false)
  }
  const error = (field: string) => problem?.errors?.find((e) => e.field === field)?.message
  const input = (field: Exclude<Field, 'city' | 'about'>, max: number, more: Record<string, unknown> = {}) => (
    <label className="field"><span>{t(field)}</span>
      <input id={`lab-page-${field}`} value={form[field]} maxLength={max} aria-invalid={error(field) ? true : undefined} onChange={(e) => set({ [field]: e.target.value })} {...more} />
      {error(field) && <span className="error" role="alert">{error(field)}</span>}
    </label>
  )
  const { prices } = data.own
  return (
    <LabAboutPage at="page" sub={t('pageSub')}>
      <State mine={mine} form={form} prices={prices.length} busy={busy} onPublish={(on) => void publish(on)} />
      <LabCard title={t('about')}>
        {fresh && <p className="hint">{t('prefilled')}</p>}
        <form className="lab-task-form" onSubmit={(e) => void submit(e)} noValidate>
          <div className="lab-fields">
            {input('name', 80, { autoComplete: 'organization' })}
            <div className="field"><span>{t('city')}</span>
              <Select id="lab-page-city" aria-label={t('city')} locale={lang} value={form.city} onChange={(e) => set({ city: e.target.value, about: form.about === story(form.city) ? story(e.target.value) : form.about })}>
                <option value="">{t('noCity')}</option>
                {CITIES.map((c) => <option key={c} value={c}>{cityName(c, lang)}</option>)}
              </Select>
            </div>
            {input('address', 200, { autoComplete: 'street-address' })}
            {input('hours', 80, { placeholder: t('hoursPh') })}
            {input('instagram', 80, { placeholder: t('instagramPh'), autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false })}
          </div>
          <label className="field"><span>{t('story')}</span>
            <textarea id="lab-page-about" value={form.about} rows={5} maxLength={1000} placeholder={t('storyPh')} aria-invalid={error('about') ? true : undefined} onChange={(e) => set({ about: e.target.value })} />
            {error('about') && <span className="error" role="alert">{error('about')}</span>}
          </label>
          {!form.about.trim() && <button type="button" className="btn small lab-chip lab-start-btn" onClick={() => set({ about: story(form.city) })}>{t('takeStory')}</button>}
          <p className="hint small">{t('phoneHint', { phone: formatPhone(mine.phone) })}</p>
          {problem && !problem.errors?.length && <p className="error" role="alert">{problem.detail ?? tr('failed')}</p>}
          {changed && <LabSaveBar busy={busy} onUndo={fresh ? undefined : () => { setDraft(undefined); setProblem(null) }} />}
        </form>
      </LabCard>
      <LabPhotos photos={mine.photos} onChange={setMine} />
      <LabFold id="page-prices" title={tr('prices')} count={prices.length || undefined} brief={prices.length === 0 ? t('pricesNone') : prices.slice(0, 2).map((p) => p.name).join(', ')} open={prices.length === 0}>
        {prices.length === 0 ? <p className="hint">{t('pricesNone')}</p> : (
          <ul className="lab-lines">
            {prices.slice(0, 5).map((p) => <li key={p.name}><span className="lab-line"><span>{p.name}</span><strong className="num">{p.priceSom == null ? t('byDeal') : somText(p.priceSom)}</strong></span></li>)}
          </ul>
        )}
        <a className="btn lab-start-btn" href="#/prices">{t(prices.length ? 'pricesEdit' : 'pricesAdd')}</a>
      </LabFold>
    </LabAboutPage>
  )
}

const focusOn = (field: string) => {
  const el = document.getElementById(field === 'photo' ? 'lab-photo-input' : `lab-page-${field}`)
  el?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
  el?.focus({ preventScroll: true })
}

/** Открыта ли страница и чего ей не хватает; открытую — отправить, скопировать или напечатать QR. */
function State({ mine, form, prices, busy, onPublish }: { mine: MyPage; form: Form; prices: number; busy: boolean; onPublish: (on: boolean) => void }) {
  const { lang, toast, tr, go } = useLab()
  const t = pageText(lang)
  const [qr, setQr] = useState(false)
  const open = mine.published && !mine.blocked && mine.code
  const url = open ? labUrl(mine.code!) : ''
  const parts: [boolean, string, () => void][] = [
    ...([['name', 'mName'], ['city', 'mCity'], ['address', 'mAddress'], ['hours', 'mHours'], ['about', 'mAbout']] as const).map(([f, label]): [boolean, string, () => void] => [form[f].trim() !== '', t(label), () => focusOn(f)]),
    [prices > 0, t('mPrices'), () => go('#/prices')],
    [mine.photos.length >= 3, t('mPhotos', { n: mine.photos.length }), () => focusOn('photo')],
  ]
  const missing = parts.filter(([done]) => !done)
  const percent = Math.round((parts.length - missing.length) / parts.length * 100)
  const copy = () => void navigator.clipboard.writeText(url).then(() => toast({ text: t('copied') }), () => toast({ bad: true, text: tr('failed') }))
  return (
    <section className={open ? 'lab-card lab-mysite is-open' : 'lab-card lab-mysite'} aria-label={t(mine.blocked ? 'blocked' : open ? 'open' : 'closed')}>
      <div className="lab-mysite-top">
        <span className="lab-start-ico"><LabIcon name="page" size={24} /></span>
        <div className="lab-mysite-text">
          <h2>{t(mine.blocked ? 'blocked' : open ? 'open' : 'closed')}</h2>
          {open ? <a className="lab-mysite-url" href={url} target="_blank" rel="noopener noreferrer">{url.replace(/^https?:\/\//, '')}</a> : <p className="hint">{t(mine.blocked ? 'blockedHint' : 'closedHint')}</p>}
        </div>
        <div className="lab-task-actions">
          {mine.blocked ? <a className="btn" href={helpHref()}>{t('support')}</a> : open ? (
            <>
              <a className="btn primary is-wa" href={whatsappUrl('', t('shareText', { name: labCalled(mine.name ?? ''), url }))} target="_blank" rel="noopener noreferrer"><LabIcon name="whatsapp" size={18} />{t('whatsapp')}</a>
              <button type="button" className="btn" onClick={copy}><LabIcon name="link" size={18} />{t('copy')}</button>
              <button type="button" className="btn" aria-expanded={qr} onClick={() => setQr(!qr)}><LabIcon name="qr" size={18} />{t('qr')}</button>
              <button type="button" className="btn lab-quiet" disabled={busy} onClick={() => onPublish(false)}>{t('hide')}</button>
            </>
          ) : <><button type="button" className="btn primary" disabled={busy} onClick={() => onPublish(true)}>{t('publish')}</button><a className="btn" href="#/page/preview">{t('look')}</a></>}
        </div>
      </div>
      {open && qr && <Qr url={url} />}
      {missing.length > 0 && (
        <div className="lab-mysite-fill">
          <Capsule percent={percent} label={t('filled', { n: percent })}>{t('filled', { n: percent })}</Capsule>
          <div className="lab-flags"><span className="hint">{t('missing')}</span>{missing.map(([, label, go]) => <button key={label} type="button" className="btn small lab-chip" onClick={go}>{label}</button>)}</div>
        </div>
      )}
    </section>
  )
}

function Qr({ url }: { url: string }) {
  const t = pageText(useLab().lang)
  const qr = useQr(url)
  if (qr === 'error') return <p className="hint">{t('qrFailed')}</p>
  if (!qr) return null
  const download = () => {
    const file = URL.createObjectURL(new Blob([qrSvg(qr)], { type: 'image/svg+xml' }))
    const a = document.createElement('a')
    a.href = file
    a.download = 'tish-lab-qr.svg'
    a.click()
    setTimeout(() => URL.revokeObjectURL(file), 1000)
  }
  return (
    <div className="lab-mysite-qr">
      <QrSvg qr={qr} label={t('qr')} />
      <div><p>{t('qrHint')}</p><button type="button" className="btn small" onClick={download}>{t('qrSave')}</button></div>
    </div>
  )
}
