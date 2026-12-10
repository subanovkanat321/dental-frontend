import { useEffect, useState } from 'react'

import type { Schemas } from '../api/client'
import { SignaturePad } from '../contract/SignaturePad'
import { dateOf } from '../lib/time'
import { linkTranslator } from '../patient/linkTexts'
import { getJson, usePatientLinkLang } from './web'
import '../contract/contract.css'
import { xrayToken } from './xrayToken'

type Page = Schemas['HomeSignsPage']
type Answer = Schemas['AnamnesisAnswer']

/** «2026-11-20» → «20.11.2026». */
const dmy = (date: string) => date.split('-').reverse().join('.')

/** Подпись с холста (PNG) → «data:image/png;base64,…» для сервера. */
function dataUrl(png: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('read'))
    reader.readAsDataURL(png)
  })
}

/**
 * «Подписать дома» (бэкенд V384): /s#<секрет> — одноразовая ссылка из бота или WhatsApp. Договор — прочитать и
 * расписаться пальцем (тот же холст, что на планшете в клинике); анкета — ответить на вопросы. Секрет — во фрагменте адреса:
 * не уходит ни в журнал nginx, ни в Referer. Прежних ответов анкеты страница не показывает — пересланная ссылка ничего
 * не раскроет. Истёкшая, использованная и неизвестная — одно «Ссылка устарела».
 *
 * Язык (2026-12-10): подписи и кнопки — на языке пациента из ответа сервера (ru/ky, как самозапись), переключатель
 * «Русский / Кыргызча» сверху — как на /x и /r. Текст договора и вопросы анкеты — как их заполнила клиника.
 */
export function SignPage() {
  const token = xrayToken()
  const [page, setPage] = useState<Page | null>(null)
  const [state, setState] = useState<'loading' | 'ok' | 'gone' | 'offline' | 'done'>(token ? 'loading' : 'gone')
  const [answers, setAnswers] = useState<Record<number, { yes: boolean; text: string }>>({})
  const [agree, setAgree] = useState(false)
  const [signing, setSigning] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lang, setLang] = usePatientLinkLang(page?.lang)
  const t = linkTranslator(lang)

  useEffect(() => {
    if (!token) return
    void getJson<Page>(`/web/sign/${token}`).then(({ status, data }) => {
      setPage(data)
      setState(data ? 'ok' : status === 0 ? 'offline' : 'gone')
    })
  }, [token])

  const send = async (body: Schemas['HomeSignsSubmit']) => {
    setSaving(true)
    setError(null)
    try {
      const response = await fetch(`/web/sign/${token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      if (response.ok) {
        setSigning(false)
        setState('done')
        return
      }
      if (response.status === 404) {
        setSigning(false)
        setState('gone')
        return
      }
      const problem = (await response.json().catch(() => ({}))) as { detail?: string }
      // Пояснения сервера — по-русски: по-кыргызски — общее «не получилось»
      setError(lang === 'ru' && problem.detail ? problem.detail : t('signFailed'))
    } catch {
      setError(t('signNoNet'))
    } finally {
      setSaving(false)
    }
  }

  const sendAnswers = () => {
    const list: Answer[] = (page?.questions ?? []).map((q) => {
      const a = answers[q.id]
      return q.kind === 'TEXT' ? { questionId: q.id, text: a?.text ?? '' } : { questionId: q.id, yes: a?.yes ?? false, text: a?.yes ? a.text : '' }
    })
    void send({ answers: list })
  }

  const set = (id: number, patch: Partial<{ yes: boolean; text: string }>) =>
    setAnswers((all) => ({ ...all, [id]: { yes: false, text: '', ...all[id], ...patch } }))

  return (
    <main className="site-page review-page sign-page">
      <div className="lang-switch" role="group" aria-label="Тил / Язык">
        <button type="button" aria-pressed={lang === 'ru'} onClick={() => setLang('ru')}>Русский</button>
        <button type="button" aria-pressed={lang === 'ky'} onClick={() => setLang('ky')}>Кыргызча</button>
      </div>
      {state === 'loading' && <p className="hint" role="status">{t('signOpening')}</p>}
      {state === 'gone' && <p role="alert" className="xray-gone">{t('signGone')}</p>}
      {state === 'offline' && <p role="alert">{t('signOffline')}</p>}
      {state === 'done' && (
        <section className="review-done" role="status">
          <h1>{t('signThanks')}</h1>
          <p>{page?.kind === 'CONTRACT' ? t('signDoneContract') : t('signDoneAnamnesis')}</p>
        </section>
      )}
      {state === 'ok' && page && (
        <>
          <header className="review-head"><p className="review-clinic">{page.clinic}</p></header>
          <section className="review-ask" aria-labelledby="sign-title">
            {/* У анкеты заголовок — наш («Анкета пациента»), его переводим; у договора — как назвала клиника */}
            <h1 id="sign-title">{page.kind === 'ANAMNESIS' && lang === 'ky' ? t('signAnamnesisTitle') : page.title}</h1>
            {page.kind === 'CONTRACT' ? (
              <>
                <div className="sign-text">{page.text}</div>
                <label className="check"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> {t('signAgree')}</label>
                <button type="button" className="btn primary" disabled={!agree} onClick={() => setSigning(true)}>{t('signButton')}</button>
              </>
            ) : (
              <form className="sign-form" onSubmit={(e) => { e.preventDefault(); sendAnswers() }}>
                {page.questions.map((q) => {
                  const a = answers[q.id]
                  return (
                    <fieldset key={q.id} className="sign-question">
                      <legend>{q.title}</legend>
                      {q.kind !== 'TEXT' && (
                        <div className="segments" role="group" aria-label={q.title}>
                          <button type="button" aria-pressed={a?.yes === false || a == null} onClick={() => set(q.id, { yes: false })}>{t('signNo')}</button>
                          <button type="button" aria-pressed={a?.yes === true} onClick={() => set(q.id, { yes: true })}>{t('signYes')}</button>
                        </div>
                      )}
                      {(q.kind === 'TEXT' || (q.kind === 'CHECK_TEXT' && a?.yes)) && (
                        <input aria-label={q.kind === 'TEXT' ? q.title : t('signWhat', { question: q.title })} maxLength={500} placeholder={q.hint ?? ''}
                          value={a?.text ?? ''} onChange={(e) => set(q.id, { text: e.target.value })} />
                      )}
                    </fieldset>
                  )
                })}
                {error && <p className="error" role="alert">{error}</p>}
                <button type="submit" className="btn primary" disabled={saving}>{saving ? t('signSending') : t('signSend')}</button>
              </form>
            )}
            <p className="hint small">{t('signUntil', { date: dmy(dateOf(page.expiresAt)) })}</p>
          </section>
          {signing && (
            <SignaturePad title={t('signPadTitle')} saving={saving} error={error} doneLabel={t('signPadDone')} hint={t('signPadHint')}
              labels={{ cancel: t('signPadCancel'), clear: t('signPadClear'), saving: t('signPadSaving'), field: t('signPadField') }}
              onCancel={() => setSigning(false)} onDone={(png) => void dataUrl(png).then((signature) => send({ signature }))} />
          )}
        </>
      )}
    </main>
  )
}
