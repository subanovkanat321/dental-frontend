/** Ортодонтические работы в наряде: аппараты, которые заказывают технику, и чем они отличаются. Свой аппарат всегда можно вписать словами. */

export type Appliance = {
  name: string
  /** Как ещё его зовут в прайсе лаборатории и в плане лечения — ru и ky */
  like: RegExp
  /** С чем он — короткими словами: вся подпись вместе с аппаратом до 80 символов (сервер — LabOrders) */
  details: readonly string[]
  /** Из цветной пластмассы: спросить цвет */
  plastic?: boolean
}

export const JAWS = ['верх', 'низ'] as const
export const PLASTIC = ['розовый', 'прозрачный', 'голубой', 'зелёный', 'с блёстками'] as const

/** Название — без запятых: до первой запятой сервер читает аппарат, дальше — подробности (LabKind.parts). Капа — раньше проволочного. */
export const APPLIANCES: readonly Appliance[] = [
  { name: 'Пластинка съёмная', like: /пластинк/, details: ['винт', 'кламмеры', 'дуга', 'площадка', 'заслонка', 'пружины'], plastic: true },
  { name: 'Расширитель с винтом', like: /расширител|кеңейткич|хайрекс|hyrax/, details: ['на кольцах', 'на коронках', 'крючки для маски'] },
  { name: 'Держатель места', like: /держател\S* места|удерживател|сохраняющ\S* место/, details: ['на кольце', 'съёмный'] },
  { name: 'Капа-ретейнер', like: /кап\S*[ -]+рет|ретенцион\S* кап/, details: ['0.75 мм', '1 мм'] },
  { name: 'Ретейнер проволочный', like: /ретейнер|ретенцион/, details: ['от клыка до клыка', 'с ключом'] },
  { name: 'Элайнеры (комплект)', like: /элайнер/, details: ['с шаблоном аттачментов', 'дополнительный'] },
  { name: 'Модель челюсти', like: /модел/, details: ['гипс', 'печать', 'с цоколем'] },
]

/** «Пластинка с винтом» из прайса — та же пластинка: её подробности и цвет. */
export const applianceOf = (name: string) => APPLIANCES.find((a) => a.like.test(name.toLowerCase()))
/** Работа ортодонта по одному названию. Модель отливают кому угодно — сама по себе она ещё не ортодонтия. */
export const isOrtho = (name: string) => !['Модель челюсти', undefined].includes(applianceOf(name)?.name)

const parts = (note: string) => note.split(',').map((s) => s.trim())
/** «Пластинка съёмная, верх, винт» → «Пластинка съёмная». */
export const orthoName = (note: string) => parts(note)[0]!
/** …и что после: «верх», «винт». */
export const orthoDetails = (note: string) => parts(note).slice(1).filter(Boolean)
/** На какие челюсти: по словам в подробностях. */
export const orthoJaws = (note: string) => orthoDetails(note).filter((d) => JAWS.some((j) => j === d.toLowerCase()))

/** Выбрали аппарат: челюсть остаётся, подробности прежнего — уже не о нём. */
export const withAppliance = (note: string, name: string) => [name, ...orthoJaws(note)].join(', ')

/** Нажали подробность — появилась (или ушла); порядок — как на кнопках, своё — в конце. */
export function toggleDetail(note: string, detail: string): string {
  const order: string[] = [...JAWS, ...applianceOf(orthoName(note))?.details ?? []]
  const was = orthoDetails(note)
  const now = was.includes(detail) ? was.filter((d) => d !== detail) : [...was, detail]
  const at = (d: string) => order.includes(d) ? order.indexOf(d) : order.length
  return [orthoName(note), ...now.sort((a, b) => at(a) - at(b))].join(', ')
}
