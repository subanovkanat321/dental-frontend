import { useQuery } from '@tanstack/react-query'
import { lazy, Suspense, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { api, unwrap } from '../api/client'
import type { AnyTopic, Lang } from './catalog'
import { Presentation } from './Presentation'
import { posterForTopic } from './posters'
import { topicBySlug } from './topics'

const PosterView = lazy(() => import('./PosterView'))

export type LessonDialogProps = {
  topic: AnyTopic
  onClose: () => void
  /** Пациент приёма: презентация сразу на его языке в боте (кыргызский или русский) */
  patientId?: number | null
  /** Язык заранее известен (приложение пациента) — без запроса и без переключателя по умолчанию */
  lang?: Lang
  /** Кнопка врача под последним слайдом («Добавить в заметку») */
  endActions?: ReactNode
}

/**
 * «Показать пациенту» в CRM: презентация во весь экран на языке пациента, без цен. Только
 * показ — из CRM ничего не отправляем: после приёма пациент и так получает «Сообщение после приёма».
 * Отдельный чанк (React.lazy): слайды и рисунки скачиваются, только когда их открыли.
 */
export default function LessonDialog({ topic: slug, onClose, patientId, lang: known, endActions }: LessonDialogProps) {
  const topic = topicBySlug(slug)!
  // Язык пациента в боте; нет прав на медкарту (регистратура) — 403: по-русски, язык переключат на слайде
  const target = useQuery({
    queryKey: ['lessons-target', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/lessons', { params: { path: { patientId: patientId! } } })),
    enabled: patientId != null,
    retry: false,
  })
  const [chosen, setChosen] = useState<Lang | null>(null)
  const lang: Lang = chosen ?? known ?? (target.data?.lang === 'KY' ? 'ky' : 'ru')
  // Плакат по теме («Плакат» в шапке): поверх слайдов, на том же языке; закрыли — тот же слайд
  const poster = posterForTopic(slug)
  const [posterOpen, setPosterOpen] = useState(false)

  // Поверх всего окна: карточка приёма — панель со своей прокруткой, внутри неё fixed мог бы обрезаться
  return (
    <>
      {createPortal(
        <Presentation topic={topic} lang={lang} onLang={setChosen} onClose={onClose} inactive={posterOpen} endActions={endActions}
          onPoster={poster ? () => setPosterOpen(true) : undefined} />,
        document.body,
      )}
      {poster && posterOpen && (
        <Suspense fallback={null}>
          <PosterView start={poster.slug} lang={lang} onLang={setChosen} onClose={() => setPosterOpen(false)} />
        </Suspense>
      )}
    </>
  )
}
