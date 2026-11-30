/**
 * Виды «Клиника → Рабочее время» (WorkTimePage) — отдельно от экрана: их же показывает лист подразделов на телефоне
 * (layout/NavSheet → nav.ts `innerTabsOf`), а меню не должно тянуть код графиков.
 *
 * Адрес вида (с 2026-11-30): #/clinic/hours — «Обычная неделя», #/clinic/hours/week — «Неделя по датам»,
 * #/clinic/hours/timeoff — «Перерывы и выходные». Старые #/clinic/shifts (кнопка бота «Кто на смене») и
 * #/clinic/timeoff работают как раньше; #/clinic/hours/d12 (редактор недели человека) — «Обычная неделя».
 */
export type WorkView = 'template' | 'week' | 'timeoff'

export const WORK_VIEWS: readonly { key: WorkView; title: string; short: string; slug: string | null }[] = [
  { key: 'template', title: 'Обычная неделя', short: 'Обычная', slug: null },
  { key: 'week', title: 'Неделя по датам', short: 'По датам', slug: 'week' },
  { key: 'timeoff', title: 'Перерывы и выходные', short: 'Перерывы', slug: 'timeoff' },
]

function parts(): string[] {
  return window.location.hash.replace(/^#\/?/, '').split('/')
}

/** Вид из адреса; null — адрес не «Рабочего времени». */
export function workViewInHash(): WorkView | null {
  const [name, item, slug] = parts()
  if (name !== 'clinic') return null
  if (item === 'shifts') return 'week'
  if (item === 'timeoff') return 'timeoff'
  if (item !== 'hours') return null
  return WORK_VIEWS.find((v) => v.slug != null && v.slug === slug)?.key ?? 'template'
}

/** Сменили вид на странице — адрес заменой (переключатель не копит шаги «назад»): обновили страницу — тот же вид. */
export function setWorkViewInHash(view: WorkView): void {
  if (workViewInHash() == null) return
  const slug = WORK_VIEWS.find((v) => v.key === view)?.slug
  window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}#/clinic/hours${slug ? `/${slug}` : ''}`)
}
