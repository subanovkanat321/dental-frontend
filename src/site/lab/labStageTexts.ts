import type { Schemas } from '../../api/client'
import { plural } from '../../lib/plural'
import { translator, type LinkLang } from '../linkPage'

/** Тексты этапов работы (V566 бэкенда): страница работы в «Прайсе», «Кто делает» в заказе и очередь техника — ru/ky. */
const TEXTS = {
  ru: {
    backPrices: 'Прайс', gone: 'Этой работы в прайсе больше нет.', about: 'Работа', name: 'Название', price: 'Цена, сом', per: 'За что цена', days: 'Срок, дней',
    UNIT: 'за зуб', WORK: 'за работу', JAW: 'за челюсть', section: 'Раздел прайса', sectionHint: 'Например, «Съёмные протезы»', noSection: 'Без раздела', sectionUp: 'Раздел «{name}» — выше', higher: 'Раздел выше', addTo: 'Добавить работу в «{name}»',
    stages: 'Этапы', stagesHint: 'Закончили один этап — работа сама переходит дальше. По ним разойдётся каждый новый заказ.', addStages: 'Этапы', stagesOf: '{name}: этапы и подробности',
    none: 'Разложите работу по этапам', noneHint: 'Новый заказ сам разойдётся по техникам: первый закончил — второй сразу видит работу у себя. А вы всегда знаете, у кого она сейчас.', take: 'Взять готовые', copyFrom: 'Скопировать из другой работы', copyPick: 'Выберите работу',
    addStage: 'Этап', addFitting: 'Примерка', fitting: 'Примерка', stage: 'Название этапа', stagePh: 'Например, «Каркас»', stageN: 'этап {n}',
    rate: 'Ставка технику, сом', ratePer: 'За что ставка', noRate: 'без ставки', rateOf: 'Ставка: {name}', ownRates: 'У каждого своя ставка',
    who: 'Кто делает', anyone: 'любой техник', whoHint: 'Один — работа сразу ему. Несколько — возьмёт, кто свободен. Никого не выбрали — любой техник.', noTechs: 'Техников пока нет — отмечать этапы сможете сами.', addTechs: 'Добавить техников',
    together: 'Делают одновременно с предыдущим этапом', togetherTag: 'вместе с предыдущим', fittingHint: 'Дошло до примерки — подскажем сообщить клинике. Отметите, что примерка прошла, — откроется следующий этап.',
    up: 'Выше', down: 'Ниже', drop: 'Убрать этап', dropAsk: 'Убрать этап «{name}» из этого заказа?',
    costUNIT: 'За один зуб техникам — {som}', costWORK: 'За работу техникам — {som}', costJAW: 'За челюсть техникам — {som}', left: 'вам остаётся {som}, без материалов', leftAll: 'вам остаётся {som}', noRates: 'Впишите ставки — посчитаем, сколько уйдёт техникам.',
    saved: 'Сохранено', remove: 'Удалить работу из прайса', removeAsk: 'Удалить «{name}» из прайса? Заказы, которые уже в работе, не изменятся.', removeOk: 'Удалить', removed: 'Работа удалена из прайса',
    chain: 'Пойдёт по этапам: {list}', layOut: 'Разложить по этапам', layOutWork: '«{work}» — по каким этапам?', layOutTip: 'Чтобы работа сама переходила от техника к технику, добавьте ей этапы в прайсе.', toPrices: 'Открыть прайс',
    free: 'свободная работа', nobody: 'свободно', waitsFor: 'после: {name}', fitted: 'Примерка прошла', fittedShort: 'Примерили', atClinic: 'в клинике', spent: 'заняло {time}', going: 'в работе {time}', paused: 'пауза', PAUSED: 'На паузе', more: 'Ещё задания', details: '{name}: подробности',
    pause: 'Пауза', goOn: 'Продолжить', begin: 'Начать', takeIt: 'Взять себе', freeList: 'Свободные работы', freeOne: 'Свободная работа', freeHint: 'Возьмёт тот, кто первым нажмёт.', waitList: 'Скоро у вас', giveBack: 'Вернуть в свободные', giveBackAsk: 'Вернуть работу? Её сможет взять другой техник.', giveBackOk: 'Вернуть', took: 'Работа ваша', doneToast: '{name} — готово', path: 'Этапы работы', you: 'вы',
    finishAsk: 'Этапы отмечены не все. Отметить их готовыми — техникам начислится?', finishOk: 'Отметить готовыми', finishNo: 'Не отмечать', ready: 'Сообщите клинике', stepOf: '{done} из {total}',
    h: '{h} ч', min: '{m} мин', lessMin: 'меньше минуты',
  },
  ky: {
    backPrices: 'Баалар', gone: 'Бул жумуш баалар тизмесинде жок.', about: 'Жумуш', name: 'Аталышы', price: 'Баасы, сом', per: 'Баа эмне үчүн', days: 'Мөөнөтү, күн',
    UNIT: 'бир тишке', WORK: 'бүт ишке', JAW: 'бир жаакка', section: 'Баалардын бөлүмү', sectionHint: 'Мисалы, «Алынма протездер»', noSection: 'Бөлүмсүз', sectionUp: '«{name}» бөлүмү — жогору', higher: 'Бөлүмдү жогору', addTo: '«{name}» бөлүмүнө жумуш кошуу',
    stages: 'Этаптар', stagesHint: 'Бир этап бүтсө — жумуш өзү кийинкисине өтөт. Ар бир жаңы заказ ушул этаптар менен жүрөт.', addStages: 'Этаптар', stagesOf: '{name}: этаптары жана чоо-жайы',
    none: 'Жумушту этаптарга бөлүңүз', noneHint: 'Жаңы заказ техниктерге өзү бөлүнөт: биринчиси бүтүрсө — экинчиси жумушту дароо өзүнөн көрөт. Ал эми сиз жумуш азыр кимде экенин дайыма билесиз.', take: 'Даярын алуу', copyFrom: 'Башка жумуштан көчүрүү', copyPick: 'Жумушту тандаңыз',
    addStage: 'Этап', addFitting: 'Ченөө', fitting: 'Ченөө', stage: 'Этаптын аталышы', stagePh: 'Мисалы, «Каркас»', stageN: '{n}-этап',
    rate: 'Техниктин акысы, сом', ratePer: 'Акы эмне үчүн', noRate: 'акысы жок', rateOf: 'Акысы: {name}', ownRates: 'Ар биринин өз акысы',
    who: 'Ким жасайт', anyone: 'каалаган техник', whoHint: 'Бирөө болсо — жумуш дароо ага. Бир нече болсо — бош турганы алат. Эч ким тандалбаса — каалаган техник.', noTechs: 'Техниктер азырынча жок — этаптарды өзүңүз белгилейсиз.', addTechs: 'Техниктерди кошуу',
    together: 'Мурунку этап менен бир убакта жасалат', togetherTag: 'мурункусу менен бирге', fittingHint: 'Ченөөгө жетти — клиникага айтууну эскертебиз. Ченөө өттү деп белгилесеңиз, кийинки этап ачылат.',
    up: 'Жогору', down: 'Төмөн', drop: 'Этапты алып салуу', dropAsk: '«{name}» этабын бул заказдан алып саласызбы?',
    costUNIT: 'Бир тиш үчүн техниктерге — {som}', costWORK: 'Бүт иш үчүн техниктерге — {som}', costJAW: 'Бир жаак үчүн техниктерге — {som}', left: 'сизге калат {som}, материалсыз', leftAll: 'сизге калат {som}', noRates: 'Акыларды жазыңыз — техниктерге канча кетерин эсептейбиз.',
    saved: 'Сакталды', remove: 'Жумушту баалардан өчүрүү', removeAsk: '«{name}» жумушун баалардан өчүрөсүзбү? Иштеп жаткан заказдар өзгөрбөйт.', removeOk: 'Өчүрүү', removed: 'Жумуш баалардан өчүрүлдү',
    chain: 'Этаптар менен жүрөт: {list}', layOut: 'Этаптарга бөлүү', layOutWork: '«{work}» — кайсы этаптар менен?', layOutTip: 'Жумуш техниктен техникке өзү өтүшү үчүн баалардан ага этаптарды кошуңуз.', toPrices: 'Бааларды ачуу',
    free: 'бош жумуш', nobody: 'бош', waitsFor: 'мындан кийин: {name}', fitted: 'Ченөө өттү', fittedShort: 'Ченөө өттү', atClinic: 'клиникада', spent: 'кетти {time}', going: 'иштелүүдө {time}', paused: 'тыныгуу', PAUSED: 'Тыныгууда', more: 'Дагы иштер', details: '{name}: чоо-жайы',
    pause: 'Тыныгуу', goOn: 'Улантуу', begin: 'Баштоо', takeIt: 'Өзүмө алуу', freeList: 'Бош жумуштар', freeOne: 'Бош жумуш', freeHint: 'Биринчи баскан техник алат.', waitList: 'Жакында сизде', giveBack: 'Бош жумуштарга кайтаруу', giveBackAsk: 'Жумушту кайтарасызбы? Аны башка техник ала алат.', giveBackOk: 'Кайтаруу', took: 'Жумуш сиздики', doneToast: '{name} — даяр', path: 'Жумуштун этаптары', you: 'сиз',
    finishAsk: 'Бардык этаптар белгилене элек. Аларды даяр деп белгилейлиби — техниктерге акысы эсептелет?', finishOk: 'Даяр деп белгилөө', finishNo: 'Белгилебөө', ready: 'Клиникага айтыңыз', stepOf: '{total} ичинен {done}',
    h: '{h} с', min: '{m} мүн', lessMin: 'бир мүнөттөн аз',
  },
} as const

export type StageKey = keyof (typeof TEXTS)['ru']
export type StageText = ReturnType<typeof stageText>
export const stageText = (lang: LinkLang) => translator<StageKey>(TEXTS, lang)

/** «4 этапа» / «4 этап». */
export const stagesCount = (lang: LinkLang, n: number) => lang === 'ky' ? `${n} этап` : `${n} ${plural(n, 'этап', 'этапа', 'этапов')}`

/** «1 ч 20 мин» — сколько ушло на этап. */
export function spentText(lang: LinkLang, minutes: number): string {
  const t = stageText(lang)
  if (minutes < 1) return t('lessMin')
  const h = Math.floor(minutes / 60), m = minutes % 60
  return [h > 0 && t('h', { h }), (m > 0 || h === 0) && t('min', { m })].filter(Boolean).join(' ')
}

/** Сколько ушло на задание: «в работе 1 ч 20 мин», «пауза · 40 мин», «заняло 2 ч». Не начинали или отметили сразу — null. */
export function taskTime(lang: LinkLang, t: Pick<Schemas['LabTeamViewsTask'], 'startedAt' | 'spentMin' | 'status' | 'running'>): string | null {
  if (!t.startedAt || (t.spentMin === 0 && t.status === 'DONE')) return null
  const st = stageText(lang)
  const time = spentText(lang, t.spentMin)
  return t.status === 'DONE' ? st('spent', { time }) : t.running ? st('going', { time }) : `${st('paused')} · ${time}`
}
