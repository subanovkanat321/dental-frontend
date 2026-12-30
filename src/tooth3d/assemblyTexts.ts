import type { AssemblyStage, ImplantKind } from './assembly'

export type AssemblyLang = 'ru' | 'ky' | 'en'
type Texts = {
  play: string; back: string; pause: string; progress: string; whole: string; cut: string; view: string; turns: string; hint: string; kind: string; canvas: string
  stage: Record<AssemblyStage, string>; kinds: Record<ImplantKind, [name: string, about: string]>
}

/** Подписи сборки импланта. О форме — только чем отличается: какой нужен, решает врач. */
export const ASSEMBLY: Record<AssemblyLang, Texts> = {
  ru: {
    play: '▶ Собрать', back: '▶ Разобрать', pause: 'Пауза', progress: 'Ход сборки', whole: 'Целиком', cut: 'В разрезе', view: 'Как показать имплант', turns: 'Обороты винта',
    hint: 'Общая схема, не модель вашей марки. Какой имплант подходит, решает врач.', kind: 'Форма импланта', canvas: 'Сборка импланта в 3D. Поверните пальцем или стрелками',
    stage: { abutment: 'Абатмент входит в имплант', screw: 'Винт прижимает абатмент', crown: 'Коронка садится сверху', done: 'Собрано: коронку держит абатмент, а его — винт' },
    kinds: {
      tapered: ['Конусный', 'сужается к концу, как корень зуба'], straight: ['Прямой', 'одна толщина по всей длине'], ceramic: ['Керамика', 'белый, без металла'],
      short: ['Короткий', 'когда кости мало в высоту'], narrow: ['Узкий', 'когда мало места по ширине'], wide: ['Широкий', 'обычно для жевательных зубов'],
    },
  },
  ky: {
    play: '▶ Чогултуу', back: '▶ Ажыратуу', pause: 'Тыныгуу', progress: 'Чогултуунун жүрүшү', whole: 'Бүтүн', cut: 'Кесилиши', view: 'Имплантты кантип көрсөтөбүз', turns: 'Винттин айланышы',
    hint: 'Жалпы схема, белгилүү бир маркага таандык эмес. Кайсы имплант туура келерин врач чечет.', kind: 'Импланттын формасы', canvas: 'Импланттын 3D чогултулушу. Манжа же жебелер менен айландырыңыз',
    stage: { abutment: 'Абатмент имплантка кирет', screw: 'Винт абатментти бекемдейт', crown: 'Коронка үстүнө отурат', done: 'Чогултулду: коронканы абатмент, аны винт кармайт' },
    kinds: {
      tapered: ['Конус', 'тиштин тамырындай учуна карай ичкерет'], straight: ['Түз', 'узундугу боюнча бирдей жоон'], ceramic: ['Керамика', 'ак, металлсыз'],
      short: ['Кыска', 'сөөктүн бийиктиги аз болгондо'], narrow: ['Ичке', 'туурасынан орун аз болгондо'], wide: ['Жоон', 'көбүнчө чайноочу тиштерге'],
    },
  },
  en: {
    play: '▶ Assemble', back: '▶ Take apart', pause: 'Pause', progress: 'Assembly progress', whole: 'Whole', cut: 'Cutaway', view: 'How to show the implant', turns: 'Screw turns',
    hint: 'A general model, not a specific brand. Your dentist decides which implant fits.', kind: 'Implant shape', canvas: 'Implant assembly in 3D. Rotate with a finger or arrow keys',
    stage: { abutment: 'The abutment goes into the implant', screw: 'The screw holds the abutment', crown: 'The crown sits on top', done: 'Assembled: the abutment holds the crown, the screw holds the abutment' },
    kinds: {
      tapered: ['Tapered', 'narrows towards the tip like a root'], straight: ['Parallel', 'the same width all the way'], ceramic: ['Ceramic', 'white, metal-free'],
      short: ['Short', 'when there is little bone height'], narrow: ['Narrow', 'when space is tight'], wide: ['Wide', 'usually for back teeth'],
    },
  },
}
