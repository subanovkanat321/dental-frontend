import { plural } from '../../lib/plural'
import { KY_MONTHS } from '../../patient/linkTexts'
import { linkDayText, translator, type LinkLang } from '../linkPage'
import type { SiteProblem } from '../web'

/** Тексты «Техники» и «Мои задания» кабинета лаборатории — ru/ky, как у остальной страницы /l. */
const TEXTS = {
  ru: {
    teamEmpty: 'Добавьте техников — и отдавайте им работу прямо из наряда. Tish посчитает, сколько кому заплатить.',
    add: 'Добавить техника', name: 'Имя', phone: 'Телефон', phoneHint: 'По нему техник войдёт на эту страницу и увидит только свои задания. Без номера готовность отметите вы.',
    save: 'Сохранить', cancel: 'Отмена', edit: 'Изменить', remove: 'Убрать из списка', removeAsk: 'Убрать техника {name} из списка?',
    noOpen: 'Сейчас без работы', inTime: 'в срок {n} из {all}',
    invite: 'Пригласить в WhatsApp', inviteText: 'Здравствуйте! Ваши задания — на {url}. Войдите по этому номеру: {phone}.',
    notified: 'Бот пишет технику о новых заданиях.', notYet: 'Техник ещё не входил — пришлите ему ссылку.',
    earned: 'Начислено', pay: 'Выплатить {som}', payAsk: 'Отметить выплату {som} — {name}?', nothing: 'Сейчас выплачивать нечего.',
    noRate: 'Без ставки: {n} — впишите сумму, чтобы начислить.', payouts: 'Выплаты', undo: 'Отменить', undoAsk: 'Отменить выплату {som}? Сумма вернётся в «Начислено».',
    working: 'В работе', done: 'Готово, не оплачено',
    who: 'Кто делает', give: 'Отдать технику', tech: 'Техник', operation: 'Что сделать', operationHint: 'вся работа', units: 'Количество', rate: 'Ставка за единицу, сом',
    due: 'Срок', dueHint: 'пусто — срок наряда', total: 'Технику: {som}', dueBy: 'срок {date}', late: 'просрочено',
    NEW: 'Новое', IN_WORK: 'В работе', DONE: 'Готово', cancelled: 'Клиника отменила', noSum: 'ставка не указана',
    markDone: 'Готово', reopen: 'Вернуть в работу', take: 'Снять', takeAsk: 'Снять задание с техника {name}?',
    allDone: 'Техники всё сдали — отметьте статус для клиники.',
    mineEmpty: 'Заданий сейчас нет. Новое появится здесь.', backMine: 'Все задания',
    urgent: 'Срочно', today: 'Сегодня', tomorrow: 'Завтра', urgentHint: 'Срочно — наверх списка техника',
    waiting: 'Ждёт подтверждения', confirm: 'Подтвердить', reject: 'Отклонить', rejectAsk: 'Отклонить операцию «{name}»?',
    proposedBy: 'Техник добавил сам — проверьте и укажите ставку.', proposedMine: 'Начислим, когда руководитель подтвердит.',
    addOwn: 'Добавить операцию', addOwnHint: 'Сделали ещё что-то по этому наряду? Руководитель подтвердит и укажет ставку.', addOwnSend: 'Добавить', withdraw: 'Убрать', withdrawAsk: 'Убрать операцию «{name}»?',
    stats: 'Как идёт работа', inTime90: 'в срок за 90 дней: {n} из {all}', byMonth: 'Сдано единиц по месяцам', unitsN: '{n} ед.',
    finish: 'Готово', undoFinish: 'Ещё не готово', yours: 'Ваша работа',
    goneOrder: 'Клиника отменила наряд — делать не нужно. Спросите руководителя лаборатории.',
    failed: 'Не получилось — попробуйте ещё раз.', offline: 'Нет связи с интернетом — попробуйте ещё раз.',
  },
  ky: {
    teamEmpty: 'Техниктерди кошуп, жумушту түз эле наряддан бериңиз. Кимге канча төлөөнү Tish эсептейт.',
    add: 'Техник кошуу', name: 'Аты', phone: 'Телефон', phoneHint: 'Техник ушул номер менен кирип, өзүнүн иштерин гана көрөт. Номерсиз болсо даяр экенин сиз белгилейсиз.',
    save: 'Сактоо', cancel: 'Жокко чыгаруу', edit: 'Өзгөртүү', remove: 'Тизмеден алып салуу', removeAsk: '{name} деген техникти тизмеден алып саласызбы?',
    noOpen: 'Азыр жумушу жок', inTime: 'мөөнөтүндө {n} / {all}',
    invite: 'WhatsApp менен чакыруу', inviteText: 'Саламатсызбы! Иштериңиз — {url}. Ушул номер менен кириңиз: {phone}.',
    notified: 'Бот техникке жаңы иштер жөнүндө жазат.', notYet: 'Техник азырынча кире элек — ага шилтеме жөнөтүңүз.',
    earned: 'Эсептелди', pay: '{som} төлөө', payAsk: '{name}: {som} төлөндү деп белгилейсизби?', nothing: 'Азыр төлөй турган эч нерсе жок.',
    noRate: 'Баасы жок: {n} — эсептөө үчүн сумманы жазыңыз.', payouts: 'Төлөмдөр', undo: 'Жокко чыгаруу', undoAsk: '{som} төлөмүн жокко чыгарасызбы? Сумма «Эсептелди» бөлүмүнө кайтат.',
    working: 'Иштелүүдө', done: 'Даяр, төлөнө элек',
    who: 'Ким жасайт', give: 'Техникке берүү', tech: 'Техник', operation: 'Эмне кылуу керек', operationHint: 'бүт иш', units: 'Саны', rate: 'Бирөөнүн баасы, сом',
    due: 'Мөөнөтү', dueHint: 'бош болсо — наряддын мөөнөтү', total: 'Техникке: {som}', dueBy: 'мөөнөтү {date}', late: 'мөөнөтү өттү',
    NEW: 'Жаңы', IN_WORK: 'Иштелүүдө', DONE: 'Даяр', cancelled: 'Клиника жокко чыгарды', noSum: 'баасы көрсөтүлгөн эмес',
    markDone: 'Даяр', reopen: 'Кайра ишке', take: 'Алып салуу', takeAsk: '{name} деген техниктен ишти аласызбы?',
    allDone: 'Техниктер баарын бүтүрдү — клиника үчүн абалын белгилеңиз.',
    mineEmpty: 'Азыр иш жок. Жаңысы ушул жерде чыгат.', backMine: 'Бардык иштер',
    urgent: 'Шашылыш', today: 'Бүгүн', tomorrow: 'Эртең', urgentHint: 'Шашылыш — техниктин тизмесинин башында',
    waiting: 'Ырастоону күтүүдө', confirm: 'Ырастоо', reject: 'Четке кагуу', rejectAsk: '«{name}» ишин четке кагасызбы?',
    proposedBy: 'Техник өзү кошту — текшерип, баасын жазыңыз.', proposedMine: 'Жетекчи ырастагандан кийин эсептелет.',
    addOwn: 'Иш кошуу', addOwnHint: 'Бул наряд боюнча дагы бир нерсе жасадыңызбы? Жетекчи ырастап, баасын жазат.', addOwnSend: 'Кошуу', withdraw: 'Алып салуу', withdrawAsk: '«{name}» ишин алып саласызбы?',
    stats: 'Иш кандай жүрүүдө', inTime90: '90 күндө мөөнөтүндө: {n} / {all}', byMonth: 'Ай сайын бүткөн иштер', unitsN: '{n} даана',
    finish: 'Даяр', undoFinish: 'Азырынча даяр эмес', yours: 'Сиздин иш',
    goneOrder: 'Клиника нарядды жокко чыгарды — жасоонун кереги жок. Лабораториянын жетекчисинен сураңыз.',
    failed: 'Болбой калды — кайра аракет кылыңыз.', offline: 'Интернет жок — кайра аракет кылыңыз.',
  },
} as const

type TeamKey = keyof (typeof TEXTS)['ru']
export const teamText = (lang: LinkLang) => translator<TeamKey>(TEXTS, lang)

/** Ошибка запроса словами: сервер пишет, что не так и что делать; null — всё получилось. */
export const teamError = (r: { status: number; problem: SiteProblem | null }, lang: LinkLang): string | null => r.status >= 200 && r.status < 300 ? null
  : r.status === 0 ? teamText(lang)('offline') : r.problem?.errors?.[0]?.message ?? r.problem?.detail ?? teamText(lang)('failed')

export const dayText = linkDayText

/** «3 задания» / «3 иш» — за что выплата. */
export const tasksCount = (lang: LinkLang, n: number) => lang === 'ky' ? `${n} иш` : `${n} ${plural(n, 'задание', 'задания', 'заданий')}`

/** «2026-12» → «Декабрь» / «Декабрь». */
export function monthText(lang: LinkLang, month: string): string {
  const name = lang === 'ky' ? KY_MONTHS[Number(month.slice(5)) - 1]!
    : new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', month: 'long' }).format(new Date(`${month}-01T00:00:00Z`))
  return name[0]!.toUpperCase() + name.slice(1)
}
