import { useEffect, useRef, useState } from 'react'

import { Band, SectionHead } from './ClinicSections'
import { bookGroup } from './bookingPreset'
import type { Estimate } from './PriceHonesty'
import { getJson, type ClinicPage } from './web'
import { ToothStage } from '../medical/ToothStage'
import type { BigToothLook, StoryStep } from '../medical/bigToothText'
import type { ToothPartTexts } from '../tooth3d/scene'
import './clinicTreat3d.css'

/**
 * «Лечение в 3D» на сайте клиники (2026-12-17, владелец прислал промпт сайта-примера: слева лечение с описанием, ценой и
 * записью, справа — большой 3D-зуб, выбор лечения синхронен со сценой и ценой). Только лечение, которое есть в прайсе
 * клиники; цена — её же: «≈ всё лечение» по этапам (тот же расчёт, что в «Ценах»), иначе «от» по разделу прайса.
 * 3D (three.js) грузится, только когда блок доскроллили: кто не дошёл — не скачивает.
 */
type Lang = 'ru' | 'ky' | 'en'
type Group = NonNullable<ClinicPage['services'][number]['group']>
type Id = 'fill' | 'canals' | 'crown' | 'implant'

interface Treat { id: Id; group: Group; estimate?: string; look: BigToothLook; steps: StoryStep[] }
const TREATS: readonly Treat[] = [
  { id: 'fill', group: 'THERAPY', look: { state: 'FILLING', surfaces: ['O', 'D'] }, steps: ['caries', 'clean', 'fill'] },
  { id: 'canals', group: 'THERAPY', estimate: 'canals', look: { state: 'FILLING', surfaces: ['O'], endo: 'CANALS_FILLED' },
    steps: ['caries', 'clean', 'pulpitis', 'nerve', 'canals', 'fill'] },
  { id: 'crown', group: 'PROSTHETICS', estimate: 'crown', look: { state: 'CROWN' }, steps: ['prep', 'crown'] },
  { id: 'implant', group: 'IMPLANTS', estimate: 'implant', look: { state: 'IMPLANT' }, steps: ['socket', 'implant', 'implantCrown'] },
]

const som = (n: number) => new Intl.NumberFormat('ru-RU').format(n)

const TEXTS: Record<Lang, {
  eyebrow: string; title: string; lead: string; book: string; full: (n: string) => string; from: (n: string) => string; ask: string
  note: string; invite: string; done: string
  names: Record<Id, string>; about: Record<Id, string>; story: Record<StoryStep, string>
  ui: { play: string; stop: string; again: string; hint: string; loading: string; whole: string; inside: string; view: string; built: string; apart: string; of: (n: number, t: number) => string }
  parts?: ToothPartTexts
}> = {
  ru: {
    eyebrow: 'Лечение в 3D', title: 'Посмотрите, как лечат зуб', lead: 'Выберите лечение — зуб покажет его по шагам. Поверните зуб пальцем, включите «В разрезе».',
    book: 'Записаться', full: (n) => `≈ ${n} сом за всё лечение`, from: (n) => `от ${n} сом`, ask: 'Цену назовёт врач после осмотра',
    note: 'Цены — из прайса клиники. Точную стоимость врач назовёт после осмотра.',
    invite: 'Нажмите — покажем по шагам', done: 'Вот и всё — зуб снова целый',
    names: { fill: 'Кариес и пломба', canals: 'Лечение каналов', crown: 'Коронка', implant: 'Имплант' },
    about: {
      fill: 'Убираем кариес и восстанавливаем зуб пломбой — за один визит, под анестезией.',
      canals: 'Когда воспалён нерв: убираем его, чистим и пломбируем каналы до верхушки корня, затем восстанавливаем зуб.',
      crown: 'Коронка закрывает сильно разрушенный зуб целиком и защищает его, как шлем.',
      implant: 'Титановый корень вместо потерянного зуба, на нём — коронка. Выглядит и жуёт как свой зуб.',
    },
    story: {
      caries: 'Кариес — бактерии разрушают зуб', clean: 'Убираем кариес и очищаем зуб', pulpitis: 'Нерв воспалён — отсюда боль',
      nerve: 'Убираем больной нерв — под анестезией, без боли', canals: 'Чистим каналы и пломбируем до верхушки корня',
      fill: 'Ставим пломбу — зуб снова целый', prep: 'Готовим зуб под коронку', crown: 'Надеваем коронку — она защищает зуб, как шлем',
      socket: 'На этом месте зуба нет', extract: 'Удаляем зуб, который уже не спасти', implant: 'Ставим имплант — искусственный корень из титана',
      implantCrown: 'На имплант надеваем коронку — как настоящий зуб',
    },
    ui: { play: '▶ Как лечат', stop: '■ Стоп', again: '↻ Ещё раз', hint: 'Поверните пальцем — зуб со всех сторон', loading: 'Загружаем зуб…',
      whole: 'Целый зуб', inside: 'Насквозь', view: 'Как показать зуб', built: 'Собран', apart: 'По частям', of: (n, t) => `${n} из ${t}` },
  },
  ky: {
    eyebrow: '3D дарылоо', title: 'Тиш кантип дарыланарын көрүңүз', lead: 'Дарылоону тандаңыз — тиш аны кадам менен көрсөтөт. Тишти манжа менен буруңуз, «Кесилиши» баскычын басыңыз.',
    book: 'Жазылуу', full: (n) => `≈ ${n} сом бүт дарылоо`, from: (n) => `${n} сомдон баштап`, ask: 'Баасын дарыгер кароодон кийин айтат',
    note: 'Баалар — клиниканын прайсынан. Так баасын дарыгер кароодон кийин айтат.',
    invite: 'Басыңыз — кадам менен көрсөтөбүз', done: 'Болду — тиш кайра бүтүн',
    names: { fill: 'Кариес жана пломба', canals: 'Каналдарды дарылоо', crown: 'Таажы', implant: 'Имплант' },
    about: {
      fill: 'Кариести алып, тишти пломба менен калыбына келтиребиз — бир келгенде, наркоз менен.',
      canals: 'Нерв сезгенгенде: аны алып, каналдарды тазалап, тамырдын учуна чейин пломбалайбыз, андан кийин тишти калыбына келтиребиз.',
      crown: 'Таажы катуу бузулган тишти толук жаап, аны туулгадай коргойт.',
      implant: 'Жоголгон тиштин ордуна титан тамыр, анын үстүндө — таажы. Өз тишиңдей көрүнөт жана чайнайт.',
    },
    story: {
      caries: 'Кариес — бактериялар тишти бузуп жатат', clean: 'Кариести алып, тишти тазалайбыз', pulpitis: 'Нерв сезгенген — оору ошондон',
      nerve: 'Ооруган нервди алабыз — наркоз менен, оорутпай', canals: 'Каналдарды тазалап, тамырдын учуна чейин пломбалайбыз',
      fill: 'Пломба коёбуз — тиш кайра бүтүн', prep: 'Тишти таажыга даярдайбыз', crown: 'Таажы кийгизебиз — ал тишти туулгадай коргойт',
      socket: 'Бул жерде тиш жок', extract: 'Сактап калуу мүмкүн болбогон тишти жулабыз', implant: 'Имплант коёбуз — титандан жасалма тамыр',
      implantCrown: 'Имплантка таажы кийгизебиз — чыныгы тиштей',
    },
    ui: { play: '▶ Кантип дарылашат', stop: '■ Токтот', again: '↻ Дагы бир жолу', hint: 'Манжа менен буруңуз — тиш ар тараптан', loading: 'Тиш жүктөлүүдө…',
      whole: 'Бүтүн тиш', inside: 'Ичи көрүнсүн', view: 'Тишти кантип көрсөтөбүз', built: 'Чогултулган', apart: 'Бөлүктөрү', of: (n, t) => `${n} / ${t}` },
    parts: {
      visible: 'Ооздо көрүнөт', crown: 'Таажы', implantCrown: 'Имплантагы таажы', gum: 'Бүйлө', root: 'Тамыры — сөөктө',
      implant: 'Тамырдын ордуна имплант', nerve: 'Нерв', canalsFilled: 'Каналдар пломбаланган', nerveRemoved: 'Нерв алынган', abutment: 'Абатмент — өткөргүч', screw: 'Абатменттин винти',
    },
  },
  en: {
    eyebrow: 'Treatment in 3D', title: 'See how a tooth is treated', lead: 'Pick a treatment — the tooth shows it step by step. Turn it with your finger, switch to “Cross-section”.',
    book: 'Book', full: (n) => `≈ ${n} som for the whole treatment`, from: (n) => `from ${n} som`, ask: 'The dentist will quote after an exam',
    note: 'Prices are from the clinic’s price list. The dentist gives the exact cost after an exam.',
    invite: 'Tap to see it step by step', done: 'That’s it — the tooth is whole again',
    names: { fill: 'Caries and filling', canals: 'Root canal treatment', crown: 'Crown', implant: 'Implant' },
    about: {
      fill: 'We remove the decay and restore the tooth with a filling — in one visit, under anaesthesia.',
      canals: 'When the nerve is inflamed: we remove it, clean and fill the canals to the root tip, then restore the tooth.',
      crown: 'A crown covers a badly damaged tooth completely and protects it like a helmet.',
      implant: 'A titanium root in place of a lost tooth, with a crown on top. Looks and chews like your own tooth.',
    },
    story: {
      caries: 'Caries — bacteria are destroying the tooth', clean: 'We remove the decay and clean the tooth', pulpitis: 'The nerve is inflamed — that is the pain',
      nerve: 'We remove the sick nerve — under anaesthesia, painless', canals: 'We clean the canals and fill them to the root tip',
      fill: 'We place a filling — the tooth is whole again', prep: 'We prepare the tooth for a crown', crown: 'We fit the crown — it protects the tooth like a helmet',
      socket: 'There is no tooth here', extract: 'We remove a tooth that can’t be saved', implant: 'We place an implant — an artificial titanium root',
      implantCrown: 'We put a crown on the implant — like a real tooth',
    },
    ui: { play: '▶ How it’s done', stop: '■ Stop', again: '↻ Again', hint: 'Turn with your finger — see every side', loading: 'Loading the tooth…',
      whole: 'Whole tooth', inside: 'See inside', view: 'How to show the tooth', built: 'Assembled', apart: 'Exploded view', of: (n, t) => `${n} of ${t}` },
    parts: {
      visible: 'Visible in the mouth', crown: 'Crown', implantCrown: 'Crown on implant', gum: 'Gum', root: 'Root — in the bone',
      implant: 'Implant instead of root', nerve: 'Nerve', canalsFilled: 'Canals filled', nerveRemoved: 'Nerve removed', abutment: 'Abutment — the connector', screw: 'Abutment screw',
    },
  },
}

export function ClinicTreat3d({ d, code, lang, onBook }: { d: ClinicPage; code: string | null; lang: Lang; onBook?: (() => void) | null }) {
  const t = TEXTS[lang]
  const groups = new Set(d.services.map((s) => s.group))
  const treats = TREATS.filter((x) => groups.has(x.group))
  const [pick, setPick] = useState<Id | null>(null)
  const [estimates, setEstimates] = useState<Estimate[]>([])
  // 3D — только когда блок близко к экрану
  // Нет IntersectionObserver (старый браузер) — показываем сразу
  const [near, setNear] = useState(() => typeof IntersectionObserver === 'undefined')
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current
    if (!el || near) return
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setNear(true) }, { rootMargin: '300px' })
    io.observe(el)
    return () => io.disconnect()
  }, [near])
  useEffect(() => {
    if (!code || !treats.some((x) => x.estimate)) return
    let cancelled = false
    void getJson<Estimate[]>(`/web/prices/clinic/${encodeURIComponent(code)}${lang === 'ky' ? '?lang=ky' : ''}`).then(({ data }) => { if (!cancelled) setEstimates(data ?? []) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, lang])
  if (!treats.length || d.settingUp) return null
  const cur = treats.find((x) => x.id === pick) ?? treats[0]!
  const price = (x: Treat) => {
    const e = x.estimate ? estimates.find((e) => e.slug === x.estimate) : undefined
    if (e?.totalSom) return t.full(som(e.totalSom))
    const own = d.services.filter((s) => s.group === x.group).map((s) => s.priceSom).filter((n): n is number => n != null && n > 0)
    return own.length ? t.from(som(Math.min(...own))) : t.ask
  }
  const webBooking = Boolean(d.bookingUrl) && !d.settingUp
  return (
    <Band id="lechenie-3d" labelledBy="cs-3d-title" className="cs-treat3d">
      <SectionHead id="cs-3d-title" eyebrow={t.eyebrow} title={t.title} lead={t.lead} />
      <div className="t3d-bento" ref={box}>
        <div className="t3d-panel cs-glass">
          <div className="t3d-tabs" role="tablist" aria-label={t.eyebrow}>
            {treats.map((x) => (
              <button key={x.id} type="button" role="tab" aria-selected={x.id === cur.id} onClick={() => setPick(x.id)}>{t.names[x.id]}</button>
            ))}
          </div>
          <div className="t3d-info" role="tabpanel" aria-live="polite">
            <h3>{t.names[cur.id]}</h3>
            <p>{t.about[cur.id]}</p>
            <p className={price(cur) === t.ask ? 't3d-ask' : 't3d-price'}>{price(cur)}</p>
            {onBook && <button type="button" className="btn primary" onClick={() => (webBooking ? bookGroup(cur.group) : onBook())}>{t.book}</button>}
            <p className="hint small">{t.note}</p>
          </div>
        </div>
        <div className="big-tooth-stage t3d-stage">
          {near && (
            <ToothStage key={cur.id} number={36} look={cur.look} invite={t.invite} autoPlay
              story={cur.steps.map((step) => ({ step, text: t.story[step] }))}
              labels={{ ...t.ui, done: t.done, parts: t.parts, lang }} />
          )}
        </div>
      </div>
    </Band>
  )
}
