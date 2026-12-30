import { lazy, Suspense, useState } from 'react'

import { AtlasBoot, Loading } from '../layout/Loading'
import { Select } from '../layout/Select'
import type { AtlasMode } from '../atlas/ids'
import type { AtlasRoute } from '../atlas/route'
import { canInsertNote, insertNote } from '../schedule/noteInsert'
import { MISHAPS, topicForService, topicInfo, TOPICS, type AnyTopic } from './catalog'

// Слайды и рисунки — отдельным чанком: в карточке приёма только выбор темы
const LessonDialog = lazy(() => import('./LessonDialog'))
// 3D-атлас (three.js) — свой чанк, грузится только по кнопке «3D»
const AtlasPage = lazy(() => import('../atlas/AtlasPage'))

/** Тема презентации → режим 3D-атласа: у кариеса — стадии, у каналов — эндо и т.д.; остальное — здоровый зуб. */
const ATLAS_MODE: Partial<Record<AnyTopic, AtlasMode>> = { caries: 'caries', canals: 'endo', 'broken-file': 'endo', perforation: 'endo', retreatment: 'endo', 'after-canals': 'endo', filling: 'filling', crown: 'crown', implant: 'implant' }
/** Брекеты — свой вид атласа (вся челюсть), а не режим зуба. */
function atlasRoute(topic: AnyTopic | undefined): AtlasRoute {
  if (topic === 'braces') return { view: 'braces' }
  return { mode: topic ? ATLAS_MODE[topic] : undefined }
}

/**
 * «Показать пациенту» в карточке приёма: открывается значком 📖 в шапке — строка «тема + Показать».
 * Тема подобрана по услуге приёма (catalog.topicForService), можно выбрать другую. Только показ на
 * экране. Темы осложнений — внизу списка; под их последним слайдом — «Добавить в заметку», что именно объяснили:
 * отправлять пациенту не нужно — после приёма уходит «Сообщение после приёма».
 */
export function LessonPicker({ serviceName, patientId, appointmentId, onClose }: { serviceName?: string | null; patientId?: number | null; appointmentId?: number; onClose: () => void }) {
  const suggested = topicForService(serviceName)
  const [topic, setTopic] = useState<AnyTopic | ''>(suggested ?? '')
  const [noted, setNoted] = useState<AnyTopic | null>(null)
  const [open, setOpen] = useState(false)
  const [atlas, setAtlas] = useState(false)
  const info = topicInfo(topic)
  const mishap = MISHAPS.find((t) => t.slug === topic)
  return (
    <div className="lesson-line" role="group" aria-label="Показать пациенту">
      <Select className="lesson-topic" aria-label="Тема презентации" value={topic} onChange={(e) => setTopic(e.target.value as AnyTopic | '')}>
        {!suggested && <option value="">Выберите тему…</option>}
        {TOPICS.map((t) => <option key={t.slug} value={t.slug}>{t.emoji} {t.title.ru}</option>)}
        <optgroup label="Объяснить осложнение">
          {MISHAPS.map((t) => <option key={t.slug} value={t.slug}>{t.emoji} {t.title.ru}</option>)}
        </optgroup>
      </Select>
      <button type="button" className="btn" disabled={!info} onClick={() => setOpen(true)}>Показать</button>
      <button type="button" className="btn" title="Интерактивный 3D-атлас: зуб в разрезе, челюсть, зуб мудрости, импланты, брекеты" onClick={() => setAtlas(true)}>3D</button>
      <button type="button" className="btn ghost lesson-close" aria-label="Закрыть выбор темы" onClick={onClose}>✕</button>
      {open && info && (
        <Suspense fallback={<Loading variant="inline" />}>
          <LessonDialog topic={info.slug} patientId={patientId} onClose={() => setOpen(false)}
            endActions={mishap && canInsertNote(appointmentId) && (
              <button type="button" className="btn" disabled={noted === mishap.slug}
                onClick={() => { if (insertNote(appointmentId!, mishap.record)) setNoted(mishap.slug) }}>
                {noted === mishap.slug ? '✓ В заметке приёма' : 'Врачу: добавить в заметку'}</button>
            )} />
        </Suspense>
      )}
      {noted && !open && <p className="hint small lesson-noted" role="status">Строка добавлена в заметку приёма — впишите зуб и решение вместо «…» и сохраните заметку.</p>}
      {atlas && (
        <Suspense fallback={<AtlasBoot />}>
          <AtlasPage route={atlasRoute(info?.slug)} onClose={() => setAtlas(false)} />
        </Suspense>
      )}
    </div>
  )
}
