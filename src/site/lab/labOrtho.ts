import { applianceOf } from '../../lab/ortho'
import type { LinkLang } from '../linkPage'
import type { Stage } from './labStages'
import type { Per } from './labUnits'

type Work = { name: Record<LinkLang, string>; per: Per; stages: Record<LinkLang, string[]> }

/** Работы ортодонта для готового прайса — сразу с этапами. Названия — как у клиники в наряде (src/lab/ortho.ts), порядок тот же. */
const WORKS: readonly Work[] = [
  { name: { ru: 'Пластинка съёмная', ky: 'Алынма пластинка' }, per: 'JAW', stages: { ru: ['Модель', 'Кламмеры и дуга', 'Пластмасса и винт', 'Полировка'], ky: ['Модель', 'Кламмер жана дуга', 'Пластмасса жана винт', 'Жылтыратуу'] } },
  { name: { ru: 'Расширитель с винтом', ky: 'Винттүү кеңейткич' }, per: 'WORK', stages: { ru: ['Модель с кольцами', 'Пайка винта', 'Полировка'], ky: ['Шакекчелүү модель', 'Винтти ширетүү', 'Жылтыратуу'] } },
  { name: { ru: 'Капа-ретейнер', ky: 'Капа-ретейнер' }, per: 'JAW', stages: { ru: ['Модель', 'Формовка', 'Обрезка и полировка'], ky: ['Модель', 'Калыптоо', 'Кесүү жана жылтыратуу'] } },
  { name: { ru: 'Ретейнер проволочный', ky: 'Зым ретейнер' }, per: 'JAW', stages: { ru: ['Модель', 'Изгиб проволоки', 'Ключ для фиксации'], ky: ['Модель', 'Зымды ийүү', 'Бекитүү ачкычы'] } },
  { name: { ru: 'Элайнеры (комплект)', ky: 'Элайнерлер (комплект)' }, per: 'WORK', stages: { ru: ['План перемещения', 'Печать моделей', 'Формовка', 'Обрезка и полировка'], ky: ['Жылдыруу планы', 'Моделдерди басып чыгаруу', 'Калыптоо', 'Кесүү жана жылтыратуу'] } },
  { name: { ru: 'Модель челюсти', ky: 'Жаак модели' }, per: 'JAW', stages: { ru: ['Отливка или печать', 'Обработка'], ky: ['Куюу же басып чыгаруу', 'Иштетүү'] } },
]

const SECTION: Record<LinkLang, string> = { ru: 'Ортодонтия', ky: 'Ортодонтия' }

const stagesOf = (lang: LinkLang, w: Work): Stage[] => w.stages[lang].map((name) => ({ name, kind: 'WORK', per: w.per, withPrev: false, techs: [] }))

export const orthoWorks = (lang: LinkLang) => WORKS.map((w) => ({ name: w.name[lang], section: SECTION[lang], per: w.per, stages: stagesOf(lang, w) }))

/** Этапы аппарата, как бы его ни назвали в прайсе: «Пластинка с винтом» — это пластинка. Не аппарат — null. */
export function orthoChain(lang: LinkLang, work: string) {
  const appliance = applianceOf(work)
  const known = appliance && WORKS.find((w) => w.name.ru === appliance.name)
  return known ? { label: known.name[lang], stages: stagesOf(lang, known) } : null
}
