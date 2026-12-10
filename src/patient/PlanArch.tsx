import { ToothArch, type ArchInfo, type ArchJawView } from '../medical/ToothArch'
import type { Dentition } from '../medical/dentition'
import type { ToothWork } from '../medical/planKinds'
import { usePatientTeethView } from '../medical/teethView'
import type { Surface, ToothEndo, ToothState } from '../medical/toothStates'
import type { T } from './i18n'

/** Зуб на дуге пациента: состояние, поверхности и каналы — что прислал сервер (остальные зубы — здоровыми). */
export type ArchToothData = { number: number; state?: ToothState | null; surfaces?: readonly Surface[] | null; endo?: ToothEndo | null }

/**
 * С какой челюсти начать: зубы плана (или с историей) только сверху — верхняя, только снизу — нижняя, на обеих — обе.
 * Пациенту не нужно искать свой зуб переключателем.
 */
function jawOf(numbers: Iterable<number>): ArchJawView {
  let upper = false
  let lower = false
  for (const n of numbers) {
    const q = Math.floor(n / 10) % 4 // 1, 2, 5, 6 — верх; 3, 4, 7, 8 — низ (у молочных 5–8 → 1–0, 2–1… через % 4)
    if (q === 1 || q === 2) upper = true
    else lower = true
  }
  return upper && lower ? 'both' : lower ? 'lower' : 'upper'
}

/**
 * «Дуга» у пациента — та же {@link ToothArch}, что у врача, только просмотр: зубы-картинки сверху, зубы плана — цветом
 * плана с номером этапа (или квадратиком, если этап один), остальные приглушены и не нажимаются. Нажал зуб — хозяин
 * показывает, что по нему в плане (или его историю). Подписи — ru/ky. Код только из лёгких файлов medical (дуга,
 * раскладка, картинки), без клиента API и медкарты CRM.
 *
 * @param info что сказать о зубе: label — для скринридера, stage — номер на зубе, planned — в плане, tappable — можно нажать
 */
export function PatientArch({ dentition, teeth, t, selected, onSelect, focus, hint, info }: {
  dentition: Dentition
  /** что отмечено (с состоянием) — и сменному прикусу решить, где ещё молочный */
  teeth: readonly ArchToothData[]
  t: T
  selected: number | null
  onSelect: (n: number) => void
  /** зубы, ради которых экран, — по ним выбрать челюсть */
  focus: Iterable<number>
  /** подсказка внутри дуги */
  hint: string
  info: (n: number) => { label: string; stage?: number | null; planned: boolean; records?: boolean; tappable: boolean; work?: ToothWork | null }
}) {
  const byNumber = new Map(teeth.map((x) => [x.number, x]))
  const charted = teeth.map((x) => ({ number: x.number, state: x.state ?? undefined }))
  const archInfo = (n: number): ArchInfo => {
    const x = byNumber.get(n)
    const i = info(n)
    return {
      state: x?.state ?? 'HEALTHY', surfaces: x?.surfaces ?? undefined, endo: x?.endo,
      label: i.label, title: i.label,
      count: i.stage ?? undefined, highlight: i.planned,
      // Зуб нарисован по лечению (work) — квадратик не нужен; работы не знаем — квадратик «в плане»
      plan: i.planned && i.stage == null && !i.work ? 'planned' : null, work: i.work,
      records: i.records, disabled: !i.tappable,
    }
  }
  return (
    <ToothArch dentition={dentition} teeth={charted} info={archInfo} picked={selected != null ? [selected] : []} active={selected}
      multi={false} onTap={onSelect} initialJaw={jawOf(focus)} jawLabels={[t('planChartUpper'), t('planChartLower')]}
      texts={{
        jaw: t('archJaw'), upper: t('archUpper'), lower: t('archLower'), both: t('archBoth'),
        hint, right: t('archRight'), left: t('archLeft'),
      }} />
  )
}

/** «Дуга / Ряды» у пациента: выбор запоминается на устройстве отдельно от врачебного (настройка экрана, не данные). */
export function PatientViewSwitch({ t }: { t: T }) {
  const [view, setView] = usePatientTeethView()
  return (
    <div className="segments teeth-view" role="group" aria-label={t('archView')}>
      <button type="button" aria-pressed={view === 'arch'} onClick={() => setView('arch')}>{t('archViewArch')}</button>
      <button type="button" aria-pressed={view === 'rows'} onClick={() => setView('rows')}>{t('archViewRows')}</button>
    </div>
  )
}

