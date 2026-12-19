import type { Lang } from '../i18n'

/** «Мои брекеты»: коды журнала ортодонта простыми словами (ru/ky). Врачебных терминов без пояснения нет. */
type Dict = Record<string, string>
type Words = { jaw: Dict; shape: Dict; material: Dict; ligature: Dict; spring: Dict; elastic: Dict; force: Dict; side: Dict;
  wire: string; ligatureTitle: string; springTitle: string; elasticTitle: string; days: (n: number) => string }

const RU: Words = {
  jaw: { UPPER: 'Верхняя челюсть', LOWER: 'Нижняя челюсть' },
  shape: { ROUND: 'круглая', RECT: 'прямоугольная' },
  material: {
    NITI: 'мягкая никель-титановая: бережно двигает зубы',
    CU_NITI: 'термоактивная: греется во рту и мягко тянет зубы',
    SS: 'стальная: закрепляет результат',
    TMA: 'титан-молибденовая: тонкая настройка',
  },
  ligature: { ELASTIC: 'Резиночки на брекетах', METAL: 'Металлические лигатуры', SELF_LIGATING: 'Самолигирующие замки' },
  spring: { OPEN: 'Пружина — открывает место', CLOSED: 'Пружина — закрывает промежуток' },
  elastic: { CLASS_II: 'Резинки II класса — тянут верхнюю челюсть назад', CLASS_III: 'Резинки III класса — тянут нижнюю назад',
    VERTICAL: 'Вертикальные резинки — сближают зубы сверху и снизу', TRIANGLE: 'Треугольные резинки', CROSS: 'Перекрёстные резинки' },
  force: { LIGHT: 'лёгкая тяга', MEDIUM: 'средняя тяга', HEAVY: 'сильная тяга' },
  side: { LEFT: 'слева', RIGHT: 'справа', BOTH: 'с обеих сторон' },
  wire: 'Дуга', ligatureTitle: 'Лигатуры', springTitle: 'Пружина', elasticTitle: 'Резинки',
  days: (n) => (n === 0 ? 'поставлена сегодня' : `стоит ${n} ${n % 10 === 1 && n % 100 !== 11 ? 'день' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'дня' : 'дней'}`),
}

const KY: Words = {
  jaw: { UPPER: 'Үстүнкү жаак', LOWER: 'Астыңкы жаак' },
  shape: { ROUND: 'тегерек', RECT: 'төрт бурчтуу' },
  material: {
    NITI: 'жумшак никель-титан: тиштерди назик жылдырат',
    CU_NITI: 'термоактивдүү: оозда жылып, тиштерди жумшак тартат',
    SS: 'болот: жыйынтыкты бекитет',
    TMA: 'титан-молибден: так тууралоо',
  },
  ligature: { ELASTIC: 'Брекеттеги резинкалар', METAL: 'Металл лигатуралар', SELF_LIGATING: 'Өзү бекитилүүчү замоктор' },
  spring: { OPEN: 'Пружина — орун ачат', CLOSED: 'Пружина — боштукту жабат' },
  elastic: { CLASS_II: 'II класстагы резинкалар — үстүнкү жаакты артка тартат', CLASS_III: 'III класстагы резинкалар — астыңкыны артка тартат',
    VERTICAL: 'Тик резинкалар — үстүнкү жана астыңкы тиштерди жакындатат', TRIANGLE: 'Үч бурчтуу резинкалар', CROSS: 'Кесилиш резинкалар' },
  force: { LIGHT: 'жеңил тартуу', MEDIUM: 'орто тартуу', HEAVY: 'күчтүү тартуу' },
  side: { LEFT: 'сол тарапта', RIGHT: 'оң тарапта', BOTH: 'эки тарапта' },
  wire: 'Дуга', ligatureTitle: 'Лигатуралар', springTitle: 'Пружина', elasticTitle: 'Резинкалар',
  days: (n) => (n === 0 ? 'бүгүн коюлган' : `${n} күн турат`),
}

export const bracesWords = (lang: Lang): Words => (lang === 'ky' ? KY : RU)
