import { ToothArch, type ArchInfo, type ArchJawView } from '../medical/ToothArch'
import type { Dentition } from '../medical/dentition'
import type { ToothWork } from '../medical/planKinds'
import { usePatientTeethView } from '../medical/teethView'
import type { Surface, ToothEndo, ToothState } from '../medical/toothStates'
import type { T } from './i18n'
import { prosthesisName, prosthesisOf, type ArchProsthesisData } from './planProsthesis'

/** Зуб на дуге пациента: состояние, поверхности и каналы — что прислал сервер (остальные зубы — здоровыми). */
export type ArchToothData = { number: number; state?: ToothState | null; surfaces?: readonly Surface[] | null; endo?: ToothEndo | null }

/**
 * Строки протезов под рисунком: цвет вида (как полоса на дуге), название, зубы и опоры; «П» — что это. Те же классы,
 * что у списка протезов врача (implants.css: .prostheses, .prosthesis-swatch) — цвет вида одинаковый у врача и пациента.
 */
export function PatientProstheses({ list, t }: { list?: readonly ArchProsthesisData[] | null; t: T }) {
  if (!list?.length) return null
  return (
    <section className="prostheses patient-prostheses" aria-label={t('archProsthesis')}>
      <ul>
        {list.map((p, i) => (
          <li key={i} data-kind={p.kind}>
            <span className="prosthesis-swatch" aria-hidden="true" />
            <span>
              <strong>{prosthesisName(p, t)}</strong>
              <span className="hint"> · {t('archProsthesisTeeth', { from: p.teeth[0] ?? '', to: p.teeth[p.teeth.length - 1] ?? '', supports: p.supports.join(', ') })}</span>
            </span>
          </li>
        ))}
      </ul>
      {list.some((p) => p.pontics.length > 0) && <p className="hint small">{t('archPontic')}</p>}
    </section>
  )
}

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
export function PatientArch({ dentition, teeth, t, selected, onSelect, focus, hint, info, prostheses }: {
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
  /** Протезы на дугу — полосой над зубами, понтики — пунктиром (как у врача) */
  prostheses?: readonly ArchProsthesisData[] | null
}) {
  const byNumber = new Map(teeth.map((x) => [x.number, x]))
  const charted = teeth.map((x) => ({ number: x.number, state: x.state ?? undefined }))
  const archInfo = (n: number): ArchInfo => {
    const x = byNumber.get(n)
    const i = info(n)
    const p = prosthesisOf(prostheses, n)
    const pontic = Boolean(p?.pontics.includes(n))
    // Понтик не в плане — на карте он «удалён»: рисуем пустое место с пунктиром, а не здоровый зуб
    const state = x?.state ?? (pontic ? 'MISSING' : 'HEALTHY')
    const label = p ? `${i.label} · ${pontic ? t('archInPontic') : t('archInSupport')}` : i.label
    return {
      state, surfaces: x?.surfaces ?? undefined, endo: x?.endo,
      prosthesis: p ? { id: prostheses!.indexOf(p) + 1, kind: p.kind } : null, pontic,
      label, title: label,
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

