/** Звёздочка-искорка (4 луча). */
const STAR = 'M12 0l2.4 9.6L24 12l-9.6 2.4L12 24l-2.4-9.6L0 12l9.6-2.4z'

/**
 * Сценка заставки (владелец 2026-11-30: «врач на своём кресле под лампой лечит пациента, со звуком „ззз“»; затем
 * «веселее, пациента сзади — видно только голову, чтобы врач лечил именно зуб»). Камера за креслом: спинка
 * и подголовник, затылок пациента; врач напротив, лицом к нам, в шапочке, маске и лупах, склонился над пациентом —
 * наконечник и зеркальце уходят за голову, туда, где рот. Вся анимация — CSS (welcome.css): лампа включается →
 * врач склоняется, глаза улыбаются → наконечник жужжит, пузыри «З-з-з!», голова пациента подрагивает, «!» и капелька →
 * рука пациента с «классом» из-за кресла, искорки, врач подмигивает. Базовые стили — последний кадр (его видно
 * при reduced motion), ключевые кадры начинаются с начального состояния.
 *
 * newYear — новогодний сезон (владелец 2026-12-09: «текущую анимацию … на деда мороза поменять»): та же сценка и та же
 * анимация, врач — Дед Мороз: высокая круглая красная шапка с белым меховым околышем вместо шапочки, маска снята —
 * красный нос, белые усы и длинная борода поверх шубы; халат — красная шуба с белой опушкой по борту и на манжетах.
 * Лупы, перчатки и инструменты те же; классы глаз те же — подмигивание работает.
 */
export function WelcomeScene({ newYear = false }: { newYear?: boolean }) {
  return (
    <svg className={newYear ? 'welcome-scene ny' : 'welcome-scene'} viewBox="40 0 224 220" role="img"
      aria-label={newYear ? 'Дед Мороз лечит зуб пациенту в кресле под лампой' : 'Врач лечит зуб пациенту в кресле под лампой'}>
      <defs>
        <linearGradient id="welcome-cone" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFE7A0" stopOpacity=".9" />
          <stop offset="1" stopColor="#FFE7A0" stopOpacity="0" />
        </linearGradient>
      </defs>
      <ellipse className="ws-floor" cx="152" cy="211" rx="74" ry="5" />
      {/* Лампа слева сверху, свет — на лицо пациента (оно за затылком) */}
      <path className="ws-arm-lamp" d="M112 4h32q8 0 8 8v11" />
      <g className="ws-dentist">
        {/* Врач лицом к нам: халат, голова, шапочка, маска, лупы */}
        <path className="ws-scrubs" d="M116 204v-74q0-32 36-32t36 32v74z" />
        {newYear ? <path className="ws-fur" d="M148 101h8v103h-8z" /> : <path className="ws-vneck" d="M141 99l11 13 11-13" />}
        <circle className="ws-skin" cx="133" cy="74" r="4" />
        <circle className="ws-skin" cx="171" cy="74" r="4" />
        <circle className="ws-skin" cx="152" cy="72" r="19" />
        {newYear ? (
          <>
            {/* Дед Мороз: борода до пояса, усы, красный нос; высокая круглая шапка с меховым околышем (не колпак Санты) */}
            <path className="ws-beard" d="M133 76q-4 30 6 46q6 10 13 13q7-3 13-13q10-16 6-46q-6 9-19 9t-19-9z" />
            <path className="ws-beard-line" d="M146 100q-2 8 0 16M158 100q2 8 0 16M152 106v14" />
            <circle className="ws-cheek" cx="139" cy="78" r="3.2" />
            <circle className="ws-cheek" cx="165" cy="78" r="3.2" />
            <path className="ws-beard" d="M152 81q-6-3-12 0q-6 3-9-1q1 7 9 7q8 0 12-4q4 4 12 4q8 0 9-7q-3 4-9 1q-6-3-12 0z" />
            <circle className="ws-nose" cx="152" cy="78.5" r="3.4" />
            <path className="ws-hat" d="M133 62c0-13 8-21 19-21s19 8 19 21z" />
            <path className="ws-hat-shine" d="M140 54q1-6 6-8" />
            <rect className="ws-fur" x="129" y="55" width="46" height="11" rx="5.5" />
          </>
        ) : (
          <>
            <path className="ws-cap" d="M132 70a20 20 0 0 1 40 0q-20-7-40 0z" />
            <circle className="ws-cap-dot" cx="152" cy="58" r="2.6" />
            <path className="ws-mask" d="M135 75q17-4 34 0v5q0 12-17 12t-17-12z" />
            <path className="ws-mask-fold" d="M140 81q12-2.4 24 0M141 86q11-2 22 0" />
          </>
        )}
        <circle className="ws-loupe" cx="144.5" cy="68" r="6" />
        <circle className="ws-loupe" cx="159.5" cy="68" r="6" />
        <path className="ws-loupe-bridge" d="M150.5 68h3" />
        <circle className="ws-eye e-dot-l" cx="144.5" cy="68.5" r="1.9" />
        <path className="ws-eye-line e-sq-l" d="M141.5 69.5q3-3.4 6 0" />
        <circle className="ws-eye e-dot-r" cx="159.5" cy="68.5" r="1.9" />
        <path className="ws-eye-line e-sq-r" d="M156.5 69.5q3-3.4 6 0" />
        <path className="ws-eye-line e-wink-r" d="M156.5 68.5q3 2.2 6 0" />
        {/* Руки (владелец 2026-11-30: «а где руки самого врача»): локти в стороны за силуэт, короткий рукав халата,
            предплечья, в перчатках — зеркальце и наконечник; концы инструментов уходят за затылок — в рот */}
        <path className="ws-arm" d="M122 109q-12 9-15 24" />
        <path className="ws-arm" d="M182 109q12 9 15 24" />
        <path className="ws-forearm" d="M107 134q12-1 25-13" />
        <path className="ws-forearm" d="M197 134q-13-4-24-22" />
        {newYear && <><circle className="ws-fur" cx="108" cy="133" r="6.5" /><circle className="ws-fur" cx="196" cy="133" r="6.5" /></>}
        <path className="ws-mirror" d="M133 119l14 22" />
        <g className="ws-tool">
          <path className="ws-handpiece" d="M173 106l-18 30" />
          <path className="ws-handpiece-ring" d="M170 111l-3 5" />
        </g>
        <ellipse className="ws-glove" cx="133" cy="119" rx="6.5" ry="5.5" />
        <circle className="ws-glove" cx="128.5" cy="114.5" r="2.6" />
        <ellipse className="ws-glove" cx="173" cy="108" rx="6.5" ry="5.5" />
        <circle className="ws-glove" cx="178" cy="104" r="2.6" />
      </g>
      <polygon className="ws-cone" points="138,36 166,36 180,132 124,132" fill="url(#welcome-cone)" />
      <path className="ws-lamp" d="M134 36a18 13 0 0 1 36 0z" />
      {/* Пациент сзади: уши, затылок; тень на подголовник */}
      <g className="ws-head">
        <ellipse className="ws-skin" cx="129" cy="154" rx="4.5" ry="6.5" />
        <ellipse className="ws-skin" cx="175" cy="154" rx="4.5" ry="6.5" />
        <circle className="ws-hair" cx="152" cy="150" r="23" />
        <path className="ws-hair-shine" d="M139 138q7-7 17-7M164 135q4 3 6 7" />
      </g>
      <ellipse className="ws-shade" cx="152" cy="171" rx="22" ry="4" />
      {/* Кресло со спины: подголовник, стойка, спинка */}
      <rect className="ws-chair" x="128" y="165" width="48" height="18" rx="9" />
      <rect className="ws-chair-post" x="147" y="181" width="10" height="7" />
      <rect className="ws-chair" x="96" y="186" width="112" height="30" rx="15" />
      <path className="ws-chair-seam" d="M110 197h84" />
      {/* Рука пациента с «классом» из-за кресла */}
      {/* 👍 — кулак, большой палец сбоку вверх, пальцы видны (2026-11-30: прежняя рука читалась как неприличный жест) */}
      <g className="ws-thumb">
        <path className="ws-patient-sleeve" d="M214 209v-6q0-7 7-7" />
        <rect className="ws-skin" x="211" y="183" width="20" height="15" rx="5" />
        <rect className="ws-skin" x="211.5" y="173" width="6.5" height="14" rx="3.25" />
        <path className="ws-knuckles" d="M218 187h10M218 191h10M218 195h9" />
      </g>
      <path className="ws-sweat" d="M124 120q-5 8 0 10.5q5-2.5 0-10.5z" />
      <text className="ws-bang" x="184" y="150">!</text>
      <g className="ws-sparks">
        <g transform="translate(144 116) scale(.7)"><path className="ws-spark" d={STAR} /></g>
        <g transform="translate(180 132) scale(.42)"><path className="ws-spark s2" d={STAR} /></g>
      </g>
      {/* Пузыри «З-з-з!» комиксом: выскакивают, подпрыгивают и дрожат вместе с наконечником */}
      <g className="ws-zzz" aria-hidden="true">
        <g className="ws-bubble b1"><rect x="196" y="78" width="52" height="24" rx="12" /><text x="222" y="95">З-з-з!</text></g>
        <g className="ws-bubble b2"><rect x="56" y="88" width="38" height="20" rx="10" /><text x="75" y="102">з-з</text></g>
        <g className="ws-bubble b3"><rect x="206" y="108" width="40" height="18" rx="9" /><text x="226" y="121">з-з-з</text></g>
      </g>
    </svg>
  )
}
