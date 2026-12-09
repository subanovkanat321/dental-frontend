import { useEffect, useState } from 'react'

import type { Schemas } from '../api/client'
import { SignaturePad } from '../contract/SignaturePad'
import { dateOf } from '../lib/time'
import { getJson } from './web'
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
      setError(problem.detail ?? 'Не получилось — попробуйте ещё раз')
    } catch {
      setError('Нет связи — проверьте интернет и попробуйте ещё раз')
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
      {state === 'loading' && <p className="hint" role="status">Открываем…</p>}
      {state === 'gone' && <p role="alert" className="xray-gone">Ссылка устарела или уже использована — попросите клинику прислать новую.</p>}
      {state === 'offline' && <p role="alert">Нет связи — проверьте интернет и обновите страницу.</p>}
      {state === 'done' && (
        <section className="review-done" role="status">
          <h1>Спасибо!</h1>
          <p>{page?.kind === 'CONTRACT' ? 'Договор подписан — клиника его уже видит.' : 'Анкета отправлена — врач увидит её перед приёмом.'}</p>
        </section>
      )}
      {state === 'ok' && page && (
        <>
          <header className="review-head"><p className="review-clinic">{page.clinic}</p></header>
          <section className="review-ask" aria-labelledby="sign-title">
            <h1 id="sign-title">{page.title}</h1>
            {page.kind === 'CONTRACT' ? (
              <>
                <div className="sign-text">{page.text}</div>
                <label className="check"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> Я прочитал(а) договор и согласен(на)</label>
                <button type="button" className="btn primary" disabled={!agree} onClick={() => setSigning(true)}>✍️ Подписать</button>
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
                          <button type="button" aria-pressed={a?.yes === false || a == null} onClick={() => set(q.id, { yes: false })}>Нет</button>
                          <button type="button" aria-pressed={a?.yes === true} onClick={() => set(q.id, { yes: true })}>Да</button>
                        </div>
                      )}
                      {(q.kind === 'TEXT' || (q.kind === 'CHECK_TEXT' && a?.yes)) && (
                        <input aria-label={q.kind === 'TEXT' ? q.title : `${q.title} — что именно`} maxLength={500} placeholder={q.hint ?? ''}
                          value={a?.text ?? ''} onChange={(e) => set(q.id, { text: e.target.value })} />
                      )}
                    </fieldset>
                  )
                })}
                {error && <p className="error" role="alert">{error}</p>}
                <button type="submit" className="btn primary" disabled={saving}>{saving ? 'Отправляем…' : 'Отправить анкету'}</button>
              </form>
            )}
            <p className="hint small">Ссылка одноразовая, действует до {dmy(dateOf(page.expiresAt))}.</p>
          </section>
          {signing && (
            <SignaturePad title="Подпись" saving={saving} error={error} doneLabel="Подписать"
              hint="Распишитесь пальцем в рамке — как на бумаге. Подпись сохранится к договору в клинике."
              onCancel={() => setSigning(false)} onDone={(png) => void dataUrl(png).then((signature) => send({ signature }))} />
          )}
        </>
      )}
    </main>
  )
}
