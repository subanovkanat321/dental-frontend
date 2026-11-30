/** Звёздочка-искорка (4 луча), общая для «чистой улыбки». */
const STAR = 'M12 0l2.4 9.6L24 12l-9.6 2.4L12 24l-2.4-9.6L0 12l9.6-2.4z'

/**
 * Сценка заставки (владелец 2026-11-30: «врач, который на своём кресле под лампой лечит пациента, со звуком „ззз“»):
 * плоская картинка из простых фигур — кресло с откинутым пациентом, лампа сверху, врач в шапочке и маске с наконечником.
 * Вся анимация — CSS (welcome.css): лампа включается → врач наклоняется → наконечник дрожит и вылетают «з-з-з» →
 * врач выпрямляется, искорка на улыбке и «класс» пациента. Без анимации (reduced motion) видна последняя картинка:
 * базовые стили — конечное состояние, ключевые кадры начинаются с начального.
 */
export function WelcomeScene() {
  return (
    <svg className="welcome-scene" viewBox="28 -4 266 196" role="img" aria-label="Врач лечит зуб пациенту в кресле под лампой">
      <defs>
        <linearGradient id="welcome-cone" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFE7A0" stopOpacity=".95" />
          <stop offset="1" stopColor="#FFE7A0" stopOpacity="0" />
        </linearGradient>
      </defs>
      <ellipse cx="160" cy="187" rx="130" ry="6" className="ws-floor" />
      {/* Лампа: штанга с потолка, плафон, конус света на лицо пациента */}
      <polygon className="ws-cone" points="112,46 140,46 156,122 92,122" fill="url(#welcome-cone)" />
      <path className="ws-metal" d="M170 0v20q0 8-8 10l-24 6" fill="none" strokeWidth="4" strokeLinecap="round" />
      <path className="ws-lamp" d="M108 46a18 12 0 0 1 36 0z" />
      {/* Кресло: изголовье, спинка, сиденье, подставка для ног, стойка */}
      <rect className="ws-metal-fill" x="182" y="132" width="16" height="48" rx="3" />
      <rect className="ws-metal-fill" x="152" y="176" width="76" height="9" rx="4.5" />
      <path className="ws-chair" d="M100 124L170 134H234L268 162" />
      {/* Пациент: ноги, тело в нагруднике с зубиком Tish, голова лицом вверх */}
      <path className="ws-legs" d="M204 124H236L262 152" />
      <path className="ws-shirt" d="M134 116L206 122" />
      <rect className="ws-bib" x="138" y="104" width="30" height="20" rx="5" />
      <path className="ws-bib-logo" d="M148 109c2-1.6 3.4-.4 5-.4s3-1.2 5 .4c1.4 2-.4 5-1 7.4-.4 1.6-1.6 1.6-2 0l-.6-2.4h-2.8l-.6 2.4c-.4 1.6-1.6 1.6-2 0-.6-2.4-2.4-5.4-1-7.4z" />
      <circle className="ws-skin" cx="120" cy="112" r="13" />
      <path className="ws-hair" d="M108 104a13 13 0 0 0 0 16q-5-8 0-16z" />
      <path className="ws-face" d="M123 106q2.4 1.8 4.8 0M124 116q3 2.6 6-.6" />
      <g className="ws-thumb">
        <circle className="ws-skin" cx="186" cy="104" r="6.5" />
        <rect className="ws-skin" x="183.5" y="90" width="5" height="12" rx="2.5" />
      </g>
      <g transform="translate(126 92) scale(.6)"><path className="ws-spark" d={STAR} /></g>
      {/* Врач: ноги стоят, верх тела наклоняется к пациенту (поворот вокруг пояса) */}
      <path className="ws-pants" d="M62 140V182M78 140V182" />
      <g className="ws-doctor">
        <rect className="ws-scrubs" x="54" y="90" width="34" height="56" rx="13" />
        <circle className="ws-skin" cx="72" cy="76" r="12" />
        <path className="ws-cap" d="M59 74a13 13 0 0 1 26-2q-12-4-26 2z" />
        <path className="ws-mask" d="M74 79h11a4 4 0 0 1-4 9h-7z" />
        <circle className="ws-eye" cx="79" cy="74" r="1.6" />
        <g className="ws-tool">
          <path className="ws-handpiece" d="M100 101L124 112" />
          <path className="ws-tool-tip" d="M124 112l3 1.5" />
        </g>
        <path className="ws-arm" d="M80 100L100 102" />
        <circle className="ws-skin" cx="101" cy="102" r="4.5" />
      </g>
      {/* «ззз» комиксом: буквы выскакивают по очереди и дрожат вместе с наконечником */}
      <g className="ws-zzz" aria-hidden="true">
        <path className="ws-lines" d="M128 102q3 2 2.4 5.4M131.6 99q4.4 3 3.6 8.4" />
        <text className="z1" x="134" y="97">з</text>
        <text className="z2" x="142" y="85">з-з</text>
        <text className="z3" x="154" y="71">З-з-з!</text>
      </g>
    </svg>
  )
}
