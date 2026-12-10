/** Звёздочка-искорка (4 луча). */
const STAR = 'M12 0l2.4 9.6L24 12l-9.6 2.4L12 24l-2.4-9.6L0 12l9.6-2.4z'

/**
 * Сценка заставки (владелец 2026-11-30: «врач на своём кресле под лампой лечит пациента, со звуком „ззз“»).
 * Поза врача — по образцу владельца (2026-12-10): стоит слева от изголовья, склонился к пациенту, одной рукой держит
 * зеркальце, другой — наконечник у рта (лампу руками не держит — владелец 2026-12-10). Вид сбоку (владелец 2026-12-10: раньше пациент сидел спиной к врачу — голова закрывала грудь врача, инструменты
 * упирались в волосы): пациент полулежит в кресле лицом вверх, голова на подголовнике слева, ноги на подножке справа;
 * врач стоит у изголовья лицом к нам, склонился и держит наконечник и зеркальце у рта пациента. Лампа на кронштейне
 * сверху светит конусом на лицо. Вся анимация — CSS (welcome.css): лампа включается → врач склоняется, глаза улыбаются →
 * наконечник жужжит, пузыри «вжжж» и «ж-ж-ж!», голова пациента подрагивает, «!» и капелька → пациент из кресла
 * показывает «класс», искорки, врач подмигивает. Базовые стили — последний кадр (его видно при reduced motion),
 * ключевые кадры начинаются с начального состояния.
 *
 * newYear — новогодний сезон (владелец 2026-12-09): та же сценка и анимация, врач — Дед Мороз: высокая круглая красная
 * шапка с белым околышем вместо шапочки, маска снята — красный нос, белые усы и борода; красная шуба с белой опушкой.
 * Лупы-очки, перчатки и инструменты те же; классы глаз те же — подмигивание работает.
 */
export function WelcomeScene({ newYear = false }: { newYear?: boolean }) {
  return (
    <svg className={newYear ? 'welcome-scene ny' : 'welcome-scene'} viewBox="28 0 262 224" role="img"
      aria-label={newYear ? 'Дед Мороз лечит зуб пациенту в кресле под лампой' : 'Врач лечит зуб пациенту в кресле под лампой'}>
      <defs>
        <linearGradient id="welcome-cone" x1="1" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFE08A" stopOpacity=".95" />
          <stop offset="1" stopColor="#FFE08A" stopOpacity=".3" />
        </linearGradient>
      </defs>
      <ellipse className="ws-floor" cx="160" cy="214" rx="124" ry="5" />
      {/* Лампа: кронштейн сверху справа, плафон над лицом пациента */}
      <path className="ws-arm-lamp" d="M262 4h-103q-8 0-8 8v41" />
      {/* Врач слева от изголовья, склонился к пациенту (владелец 2026-12-10, по образцу): одна рука держит зеркальце, другая —
          наконечник у рта. Вложенный svg со сдвигом x, а не transform: transform-box: fill-box у сцены ломает атрибут transform */}
      <svg x="-2" y="0" overflow="visible">
      <g className="ws-dentist">
        {/* Врач у изголовья, лицом к нам: ботинки, халат (шуба) до колен, голова, шапочка, маска, лупы */}
        {/* Весь врач чуть наклонён к пациенту — от пяток, ровной фигурой (CSS rotate, .ws-lean) */}
        <g className="ws-lean">
        <ellipse className="ws-shoe" cx="76" cy="209" rx="10" ry="4.5" />
        <ellipse className="ws-shoe" cx="100" cy="209" rx="10" ry="4.5" />
        <path className="ws-pants" d="M74 178h10v30h-10zM94 178h10v30h-10z" />
        <path className="ws-scrubs" d="M52 186v-56q0-32 36-32t36 32v56z" />
        {newYear ? (
          <>
            <path className="ws-fur" d="M84 101h8v85h-8z" />
            <rect className="ws-fur" x="50" y="181" width="76" height="9" rx="4.5" />
          </>
        ) : <path className="ws-vneck" d="M77 99l11 13 11-13" />}
        {/* Голова повёрнута и наклонена к пациенту, взгляд — вниз вправо, на рот (владелец 2026-12-10: «смотрит на нас») */}
        <g className="ws-look">
        <circle className="ws-skin" cx="69" cy="74" r="4" />
                <circle className="ws-skin" cx="88" cy="72" r="19" />
        {/* Лицо смещено к пациенту — поворот головы на три четверти */}
        <svg x="4" y="1" overflow="visible">
        {newYear ? (
          <>
            {/* Дед Мороз: борода до груди, усы, красный нос; высокая круглая шапка с меховым околышем (не колпак Санты) */}
            <path className="ws-beard" d="M69 76q-4 26 6 40q6 9 13 12q7-3 13-12q10-14 6-40q-6 9-19 9t-19-9z" />
            <path className="ws-beard-line" d="M82 98q-2 7 0 13M94 98q2 7 0 13M88 103v12" />
            <circle className="ws-cheek" cx="75" cy="78" r="3.2" />
            <circle className="ws-cheek" cx="101" cy="78" r="3.2" />
            <path className="ws-beard" d="M88 81q-6-3-12 0q-6 3-9-1q1 7 9 7q8 0 12-4q4 4 12 4q8 0 9-7q-3 4-9 1q-6-3-12 0z" />
            <circle className="ws-nose" cx="88" cy="78.5" r="3.4" />
            <path className="ws-hat" d="M69 62c0-13 8-21 19-21s19 8 19 21z" />
            <path className="ws-hat-shine" d="M76 54q1-6 6-8" />
            <rect className="ws-fur" x="65" y="55" width="46" height="11" rx="5.5" />
          </>
        ) : (
          <>
            <path className="ws-cap" d="M68 70a20 20 0 0 1 40 0q-20-7-40 0z" />
            <circle className="ws-cap-dot" cx="88" cy="58" r="2.6" />
            <path className="ws-mask" d="M71 75q17-4 34 0v5q0 12-17 12t-17-12z" />
            <path className="ws-mask-fold" d="M76 81q12-2.4 24 0M77 86q11-2 22 0" />
          </>
        )}
        <circle className="ws-loupe" cx="80.5" cy="68" r="6" />
        <circle className="ws-loupe" cx="95.5" cy="68" r="6" />
        <path className="ws-loupe-bridge" d="M86.5 68h3" />
        <circle className="ws-eye e-dot-l" cx="83" cy="70.5" r="1.9" />
        <path className="ws-eye-line e-sq-l" d="M77.5 69.5q3-3.4 6 0" />
        <circle className="ws-eye e-dot-r" cx="98" cy="70.5" r="1.9" />
        <path className="ws-eye-line e-sq-r" d="M92.5 69.5q3-3.4 6 0" />
        <path className="ws-eye-line e-wink-r" d="M92.5 68.5q3 2.2 6 0" />
        </svg>
        </g>
        </g>
      </g>
      </svg>
      {/* Кресло сбоку: основание, стойка, сиденье, спинка откинута влево к подголовнику, подножка вправо вниз */}
      <rect className="ws-chair-post" x="203" y="168" width="12" height="38" />
      <rect className="ws-chair" x="170" y="203" width="80" height="9" rx="4.5" />
      <path className="ws-chair-back" d="M134 150L188 168h44l30 26" />
      <path className="ws-chair-seam" d="M144 150L188 164h42" />
      <path className="ws-chair-head" d="M122 150l26 6" />
      {/* Пациент полулежит лицом вверх: ноги на подножке, туловище по спинке, голова на подголовнике */}
      <path className="ws-patient-legs" d="M206 160h24l26 26" />
      <ellipse className="ws-shoe" cx="263" cy="191" rx="6" ry="8" />
      <path className="ws-patient-body" d="M158 146L204 159" />
      {/* Свет лампы — на лицо: конус от плафона и пятно света вокруг лица (под головой — лицо не тонет в свете) */}
      <polygon className="ws-cone" points="143,64 159,64 170,124 138,124" fill="url(#welcome-cone)" />
      <ellipse className="ws-cone ws-spot" cx="154" cy="124" rx="17" ry="9" />
      <path className="ws-lamp" d="M136 64a15 11 0 0 1 30 0z" />
      <path className="ws-patient-sleeve" d="M168 150l20 6" />
      <g className="ws-head">
        <circle className="ws-skin" cx="142" cy="134" r="16" />
        {/* Профиль лицом вверх: нос, закрытый глаз, открытый рот; волосы — на затылке, к подголовнику */}
        <path className="ws-hair" d="M127 141a16 16 0 0 1 5-21q-2 9 4 14t13 4q-3 8-11 9q-8 0-11-6z" />
        <circle className="ws-skin" cx="150" cy="119" r="3.4" />
        <path className="ws-eye-line" d="M139 124q3 2.4 6 0" />
        <ellipse className="ws-mouth" cx="155.5" cy="127" rx="3.4" ry="3" />
        <circle className="ws-cheek" cx="148" cy="133" r="2.6" />
      </g>
      {/* Руки врача (в перчатках): ближняя — зеркальце у рта, дальняя — наконечник; лампу не держит (владелец 2026-12-10) */}
      <g className="ws-dentist ws-hands">
        <path className="ws-arm" d="M127 118q8-12 15-18" />
        <path className="ws-forearm" d="M142 100q6 1 9 6" />
        <path className="ws-arm" d="M68 111q8 18 32 25" />
        <path className="ws-forearm" d="M100 136q20-4 30-28" />
        {newYear && <><circle className="ws-fur" cx="142" cy="100" r="6.5" /><circle className="ws-fur" cx="100" cy="136" r="7" /></>}
        <path className="ws-mirror" d="M151 108l5 14" />
        <circle className="ws-mirror-head" cx="156.5" cy="123.5" r="2.6" />
        <ellipse className="ws-glove" cx="151" cy="107" rx="5.5" ry="5" />
        <g className="ws-tool">
          <path className="ws-handpiece" d="M132 104l20 19" />
          <path className="ws-handpiece-ring" d="M141 112.5l3.5 3.3" />
        </g>
        <ellipse className="ws-glove" cx="130" cy="107" rx="6.5" ry="5.5" />
        <circle className="ws-glove" cx="134" cy="103" r="2.6" />
      </g>
      {/* Пациент из кресла показывает «класс»: рука от груди вверх */}
      {/* 👍 — кулак, большой палец сбоку вверх, пальцы видны (2026-11-30: прежняя рука читалась как неприличный жест) */}
      <g className="ws-thumb">
        <path className="ws-patient-sleeve" d="M186 155q8-6 10-20" />
        <rect className="ws-skin" x="188" y="119" width="20" height="15" rx="5" />
        <rect className="ws-skin" x="188.5" y="109" width="6.5" height="14" rx="3.25" />
        <path className="ws-knuckles" d="M195 123h10M195 127h10M195 131h9" />
      </g>
      <path className="ws-sweat" d="M134 106q-5 8 0 10.5q5-2.5 0-10.5z" />
      <text className="ws-bang" x="166" y="112">!</text>
      <g className="ws-sparks">
        <g transform="translate(158 98) scale(.55)"><path className="ws-spark" d={STAR} /></g>
        <g transform="translate(212 104) scale(.42)"><path className="ws-spark s2" d={STAR} /></g>
      </g>
      {/* Пузыри — звук бормашины «вжжж», «ж-ж-ж!» (владелец 2026-12-10): одинаковые, выскакивают и дрожат с наконечником */}
      <g className="ws-zzz" aria-hidden="true">
        <g className="ws-bubble b1"><rect x="212" y="46" width="54" height="22" rx="11" /><text x="239" y="61">вжжж</text></g>
        <g className="ws-bubble b2"><rect x="224" y="76" width="54" height="22" rx="11" /><text x="251" y="91">ж-ж-ж!</text></g>
      </g>
    </svg>
  )
}
