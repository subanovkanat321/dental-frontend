import { useQuery } from '@tanstack/react-query'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { openSettings } from '../lib/route'
import '../clinic/clinicSite.css'

type View = Schemas['AiReadinessView']
type Part = Schemas['AiReadinessItem']['id']

/** Куда вести заполнять каждый пункт: раздел «Клиника». */
const WHERE: Record<Part, string> = {
  ADDRESS: 'about',
  MAP: 'about',
  PHONE: 'about',
  HOURS: 'hours',
  DOCTORS: 'staff',
  DOCTOR_ABOUT: 'staff',
  SERVICES: 'services',
  PRICES: 'services',
}

/**
 * «ИИ-админ готов на N%» в «Настройки → ИИ в клинике» (бэкенд AiReadiness): чего не хватает в данных клиники, по которым
 * ИИ-администратор отвечает пациентам в боте и WhatsApp. Процент и пункты считает сервер — ровно по тому, что уходит в ИИ;
 * здесь только показ и ссылки, где заполнить. Вид — как «Сайт заполнен на N%» в «Мой сайт».
 */
export function AiReadiness() {
  const data = useQuery<View, ApiError>({ queryKey: ['bot-ai-readiness'], queryFn: () => unwrap(api.GET('/api/bot-ai/readiness')) })
  const v = data.data
  const todo = (v?.items ?? []).filter((x) => !x.done)
  return (
    <section className="card-block" aria-label="Готовность ИИ-админа">
      {data.isPending && <p className="hint small">Загружаем…</p>}
      {v && (
        <div className="my-site-ready">
          <p className="my-site-percent"><b>🤖 ИИ-админ готов на {v.percent}%</b>{todo.length === 0 && ' — данные клиники заполнены'}</p>
          <div className="my-site-bar" role="progressbar" aria-label="ИИ-админ готов" aria-valuenow={v.percent} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${v.percent}%` }} />
          </div>
          <p className="hint small">ИИ отвечает пациентам только по данным клиники. Чего нет — на то он ответит «уточните у администратора» и
            передаст вопрос вам.</p>
          {todo.length > 0 && (
            <>
              <p className="hint small">Заполните:</p>
              <ul className="plain-list" aria-label="Что заполнить">
                {todo.map((x) => (
                  <li key={x.id}>
                    <button type="button" className="link" onClick={() => openSettings(WHERE[x.id])}>{x.title}</button>
                    {x.count && <span className="hint small"> ({x.count})</span>}
                    <span className="hint small"> — {x.why}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      {data.error && <p className="error small" role="alert">{data.error.message}</p>}
    </section>
  )
}
