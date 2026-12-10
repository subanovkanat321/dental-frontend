import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'

type View = Schemas['PlanExplanationsView']
type Lang = View['lang']

const LANGS: { lang: Lang; label: string }[] = [
  { lang: 'RU', label: 'Русский' },
  { lang: 'KY', label: 'Кыргызча' },
]

/**
 * «✨ Объяснить пациенту» в плане лечения (V390 бэкенда): одна кнопка — ИИ пишет 3–5 фраз простыми словами (что за этапы,
 * зачем, сколько примерно по времени), врач правит и сохраняет. «Показать пациенту в плане» включено по умолчанию: текст
 * появится в плане по ссылке и в Mini App — и в уже отправленном. Пациент видит только сохранённое. Без ИИ (нет ключа или
 * клиника не включила) — то же окно, врач пишет сам. В ИИ уходят только этапы и зубы, без имени и цен (решает сервер).
 */
export function PlanExplanation({ patientId }: { patientId: number }) {
  const client = useQueryClient()
  const key = ['plan-explanation', patientId]
  const view = useQuery<View, ApiError>({
    queryKey: key,
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/plan/explanation', { params: { path: { patientId } } })),
    retry: false,
  })
  const [form, setForm] = useState<{ text: string; lang: Lang; shown: boolean; byAi: boolean } | null>(null)
  const draft = useMutation<Schemas['PlanExplanationsDraft'], ApiError, Lang>({
    mutationFn: (lang) => unwrap(api.POST('/api/patients/{patientId}/plan/explanation/draft', { params: { path: { patientId } }, body: { lang } })),
    onSuccess: (d) => setForm((f) => ({ shown: f?.shown ?? true, text: d.text, lang: d.lang, byAi: true })),
  })
  const save = useMutation<View, ApiError, { text: string; lang?: Lang; shown?: boolean; byAi?: boolean }>({
    mutationFn: (body) => unwrap(api.PUT('/api/patients/{patientId}/plan/explanation', { params: { path: { patientId } }, body })),
    onSuccess: (fresh) => {
      client.setQueryData(key, fresh)
      setForm(null)
    },
  })
  const v = view.data
  if (!v) return null

  // Одна кнопка: с ИИ — сразу черновик в окне, без ИИ — пустое окно «напишите сами»
  const start = () => {
    setForm({ text: v.text ?? '', lang: v.lang, shown: v.text ? v.shown : true, byAi: false })
    if (v.ai && !v.text) draft.mutate(v.lang)
  }

  if (!form) {
    if (!v.text) {
      return (
        <div className="plan-explain-add">
          <button type="button" className="btn" onClick={start}>{v.ai ? '✨ Объяснить пациенту' : '✍️ Объяснение для пациента'}</button>
          <span className="hint small">простыми словами: что за этапы, зачем и сколько по времени — пациент увидит в своём плане</span>
        </div>
      )
    }
    return (
      <section className="plan-explain" aria-label="Объяснение для пациента">
        <h3>💬 Объяснение для пациента <span className={`hint small${v.shown ? ' tone-ok' : ''}`}>· {v.shown ? 'пациент видит в плане' : 'пациенту не показано'}</span></h3>
        <p className="plan-explain-text">{v.text}</p>
        <p className="hint small">{v.shown
          ? 'Уже внутри плана: пациент увидит это объяснение по ссылке на план и в Telegram — и в плане, который отправили раньше. Отдельно отправлять не нужно; если план ещё не отправляли — «Отправить план пациенту» ниже. Можно и просто показать экран пациенту в кресле.'
          : 'Пациенту не показано — включите «Показать пациенту в плане» в «Изменить».'}</p>
        <button type="button" className="btn small" onClick={start}>Изменить</button>
      </section>
    )
  }

  const busy = draft.isPending || save.isPending
  const error = save.error ?? draft.error
  return (
    <section className="plan-explain" aria-label="Объяснение для пациента">
      <h3>💬 Объяснение для пациента</h3>
      <div className="plan-explain-bar">
        <div className="segments" role="group" aria-label="Язык объяснения">
          {LANGS.map((l) => (
            <button key={l.lang} type="button" aria-pressed={form.lang === l.lang} disabled={busy}
              onClick={() => {
                setForm({ ...form, lang: l.lang })
                // Сменили язык у черновика ИИ — сразу заново на нужном языке
                if (v.ai && l.lang !== form.lang && (form.byAi || !form.text.trim())) draft.mutate(l.lang)
              }}>{l.label}</button>
          ))}
        </div>
        {v.ai && (
          <button type="button" className="btn small" disabled={busy} onClick={() => draft.mutate(form.lang)}>
            {draft.isPending ? 'ИИ пишет…' : form.text.trim() ? '✨ Написать заново' : '✨ Написать с ИИ'}
          </button>
        )}
      </div>
      <textarea className="plan-explain-input" rows={6} maxLength={2000} value={form.text} disabled={draft.isPending}
        aria-label="Текст объяснения" placeholder={draft.isPending ? 'ИИ пишет объяснение по этапам плана…'
          : 'Например: «Сначала вылечим каналы в зубе 36 — это 2 визита, потом поставим коронку, чтобы зуб не раскололся».'}
        onChange={(e) => setForm({ ...form, text: e.target.value })} />
      {form.byAi && !draft.isPending && <p className="hint small">✨ Написал ИИ по этапам плана — проверьте и поправьте перед сохранением.</p>}
      <label className="check">
        <input type="checkbox" checked={form.shown} onChange={(e) => setForm({ ...form, shown: e.target.checked })} />
        <span>Показать пациенту в плане (ссылка и Mini App)</span>
      </label>
      {error && <p className="error" role="alert">{error.fieldErrors.text ?? error.message}</p>}
      <div className="actions">
        <button type="button" className="btn primary" disabled={busy || !form.text.trim()}
          onClick={() => save.mutate({ text: form.text, lang: form.lang, shown: form.shown, byAi: form.byAi })}>
          {save.isPending ? 'Сохраняем…' : 'Сохранить'}
        </button>
        <button type="button" className="btn" disabled={save.isPending} onClick={() => setForm(null)}>Отмена</button>
        {v.text && <button type="button" className="btn danger" disabled={busy} onClick={() => save.mutate({ text: '' })}>Убрать</button>}
      </div>
    </section>
  )
}
