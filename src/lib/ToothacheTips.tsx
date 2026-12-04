import './toothacheTips.css'

type Lang = 'ru' | 'ky' | 'en'

/**
 * Памятка «Что делать, пока ждёте приёма» (бэклог 2026-12-01 «Идеи с сайта olio.kg», п. 4) — свёрнутой строкой в блоке
 * «Болит зуб? Свободно сегодня»: на сайте (главная, каталог — site/FreeToday) и в Mini App (FindScreen). Общие осторожные
 * советы без диагнозов и названий лекарств; когда срочно к врачу или 103; «не заменяет осмотр».
 */
const TEXTS = {
  ru: {
    summary: 'Что делать, пока ждёте приёма',
    urgentTitle: 'Срочно к врачу или звоните 103, если:',
    urgent: ['быстро растёт отёк щеки или десны', 'высокая температура', 'трудно глотать, дышать или открыть рот'],
    homeTitle: 'Дома можно:',
    home: ['прополоскать рот тёплой водой', 'принять обезболивающее — строго по инструкции к нему', 'приложить холод снаружи щеки — на 10–15 минут, через ткань'],
    dontTitle: 'Нельзя:',
    dont: ['греть щёку или десну', 'прикладывать таблетку к десне или зубу', 'полоскать горячим'],
    knocked: 'Выбили зуб? Держите его за коронку, не за корень, положите в молоко и приезжайте к врачу в течение часа.',
    note: 'Это общие советы, они не заменяют осмотр. Боль прошла — к врачу всё равно стоит сходить.',
  },
  ky: {
    summary: 'Кабыл алууну күтүп жатканда эмне кылуу керек',
    urgentTitle: 'Дароо дарыгерге барыңыз же 103кө чалыңыз, эгер:',
    urgent: ['жаак же бил тез шишип жатса', 'температура жогору болсо', 'жутуу, дем алуу же оозду ачуу кыйын болсо'],
    homeTitle: 'Үйдө болот:',
    home: ['оозду жылуу суу менен чайкоо', 'ооруну басуучу дарыны ичүү — нускамасына так ылайык', 'жаактын сыртынан муздак коюу — 10–15 мүнөт, кездеме аркылуу'],
    dontTitle: 'Болбойт:',
    dont: ['жаакты же билди жылытуу', 'дарыны билге же тишке коюу', 'ысык суу менен чайкоо'],
    knocked: 'Тиш түшүп калдыбы? Аны тамырынан эмес, таажысынан кармаңыз, сүткө салып, бир сааттын ичинде дарыгерге барыңыз.',
    note: 'Бул жалпы кеңештер, алар кароону алмаштырбайт. Оору басылса да дарыгерге барган жакшы.',
  },
  en: {
    summary: 'What to do while you wait for your visit',
    urgentTitle: 'See a doctor now or call 103 if:',
    urgent: ['swelling of the cheek or gum is growing fast', 'you have a high temperature', 'it is hard to swallow, breathe or open your mouth'],
    homeTitle: 'At home you can:',
    home: ['rinse your mouth with warm water', 'take a painkiller — strictly as the leaflet says', 'hold something cold to the outside of your cheek — 10–15 minutes, through a cloth'],
    dontTitle: 'Don’t:',
    dont: ['warm your cheek or gum', 'put a pill on the gum or tooth', 'rinse with hot water'],
    knocked: 'Knocked out a tooth? Hold it by the crown, not the root, put it in milk and get to a dentist within an hour.',
    note: 'This is general advice, not a substitute for an exam. Even if the pain is gone, it is still worth seeing a dentist.',
  },
}

export function ToothacheTips({ lang = 'ru' }: { lang?: Lang }) {
  const t = TEXTS[lang]
  return (
    <details className="toothache-tips">
      <summary>{t.summary} ›</summary>
      <div className="toothache-tips-body">
        <p className="toothache-urgent"><strong>🚑 {t.urgentTitle}</strong></p>
        <ul>{t.urgent.map((x) => <li key={x}>{x}</li>)}</ul>
        <p><strong>🏠 {t.homeTitle}</strong></p>
        <ul>{t.home.map((x) => <li key={x}>{x}</li>)}</ul>
        <p><strong>🚫 {t.dontTitle}</strong></p>
        <ul>{t.dont.map((x) => <li key={x}>{x}</li>)}</ul>
        <p>🦷 {t.knocked}</p>
        <p className="toothache-note">{t.note}</p>
      </div>
    </details>
  )
}
