/** Звёздочка-искорка (4 луча). */
const STAR = 'M12 0l2.4 9.6L24 12l-9.6 2.4L12 24l-2.4-9.6L0 12l9.6-2.4z'

/**
 * Нога пациента сбоку: штанина (бедро по сиденью → колено → голень вдоль подножки) и ботинок носком вверх с подошвой.
 * Сдвиг (dx, dy) — для дальней ноги: атрибут transform у фигур сцены нельзя (его ломает transform-box: fill-box в CSS).
 */
function Leg({ dx = 0, dy = 0, far = false }: { dx?: number; dy?: number; far?: boolean }) {
  const at = (x: number, y: number) => `${x + dx} ${y + dy}`
  const cls = far ? ' ws-far' : ''
  return (
    <>
      <path className={'ws-shoe ws-boot' + cls}
        d={`M${at(253.5, 183)}L${at(258.6, 189.6)}Q${at(259.6, 190.4)} ${at(260.6, 189.6)}L${at(271.2, 179.8)}Q${at(274.4, 175.6)} ${at(268.6, 173.4)}Q${at(263, 173.4)} ${at(258, 177.6)}z`} />
      <path className={'ws-sole' + cls} d={`M${at(260.4, 189)}L${at(271, 179.2)}`} />
      <path className={'ws-trousers' + cls}
        d={`M${at(192, 152)}C${at(210, 147)} ${at(226, 148)} ${at(234, 150)}Q${at(244, 151)} ${at(243.5, 157.5)}L${at(260.5, 178)}L${at(255, 183.5)}Q${at(243.5, 175.5)} ${at(234, 165)}L${at(192, 165)}z`} />
    </>
  )
}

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
      <path className="ws-arm-lamp" d="M262 4h-96q-8 0-8 8v41" />
      {/* Врач — в профиль, лицом к пациенту (владелец 2026-12-10: «смотрит на нас, а не на пациента», «сделай идеальным»):
          стоит у изголовья, склонился вперёд, голова опущена к рту пациента; руки — к рту (наконечник и зеркальце).
          Дальние нога и рука темнее — так читается объём. Фигура нарисована сразу с наклоном, без CSS-поворотов. */}
      <g className="ws-dentist">
        <path className="ws-arm ws-far" d="M103 103q2 12 8 18" />
        <path className="ws-leg ws-far" d="M80 160l-3 46" />
        <path className="ws-leg" d="M92 160l6 46" />
        <ellipse className="ws-shoe" cx="81" cy="209" rx="10" ry="4.5" />
        <ellipse className="ws-shoe" cx="103" cy="209" rx="10" ry="4.5" />
        <path className="ws-scrubs" d="M66 170L83 106Q89 92 105 92Q123 94 120 112L109 172Q87 177 66 170z" />
        {newYear ? (
          <>
            <path className="ws-fur" d="M113 96l8 2-12 75h-8z" />
            <path className="ws-fur" d="M64 167q23 8 46 3l1 8q-24 6-48-3z" />
          </>
        ) : <path className="ws-vneck" d="M106 95q5 7 12 8" />}
        <path className="ws-skin" d="M107 97l5-12 11 4-5 11z" />
        {/* Голова в профиль, лицом вниз-вправо: ухо сзади, лупы и глаза спереди */}
        <path className="ws-hair" d="M103 83q1 9 8 12l4-6q-6-1-8-7z" />
        <circle className="ws-skin" cx="120" cy="78" r="18" />
        <circle className="ws-ear" cx="113" cy="81" r="3.8" />
        {newYear ? (
          <>
            <path className="ws-beard" d="M115 85c-2 15 7 27 22 29c6-6 7-18 2-28c-8 6-17 6-24-1z" />
            <path className="ws-beard-line" d="M124 98q2 6 6 9M131 95q1 6 4 10" />
            <circle className="ws-cheek" cx="126" cy="81" r="2.8" />
            <path className="ws-beard" d="M124 87q7-5 15 0q-7 5-15 0z" />
            <circle className="ws-nose" cx="137.5" cy="82" r="3.3" />
            <path className="ws-hat" d="M103 85C95 62 106 46 121 47c10 1 14 9 10 18z" />
            <path className="ws-hat-shine" d="M108 66q1-8 8-12" />
            <path className="ws-fur" d="M99 82l29-21 6 7-29 22z" />
          </>
        ) : (
          <>
            <path className="ws-cap" d="M131 62A19.5 19.5 0 0 0 102 87Q114 70 131 62z" />
            <circle className="ws-cap-dot" cx="112" cy="67" r="2.4" />
            <path className="ws-mask" d="M136.5 73c4 10-1 22-15 24c-4-4-4-10 0-13c7-2 12-6 15-11z" />
            <path className="ws-mask-fold" d="M124 89q6-2 10-6M125 93q5-2 9-6" />
            <path className="ws-mask-fold" d="M122 85l-7-4" />
          </>
        )}
        {/* Лупа-очки в профиль: одно стекло и дужка к уху; глаз смотрит вниз-вправо, на рот пациента */}
        <path className="ws-loupe-bridge" d="M124 76l-8 3" />
        <circle className="ws-loupe" cx="129.5" cy="74.5" r="5.6" />
        <circle className="ws-eye e-dot-r" cx="131.2" cy="76.2" r="1.9" />
        <path className="ws-eye-line e-sq-r" d="M127 76q3-3 6 0" />
        <path className="ws-eye-line e-wink-r" d="M127 75.2q3 2.2 6 0" />
      </g>
      {/* Кресло сбоку: основание, стойка, сиденье, спинка откинута влево к подголовнику, подножка вправо вниз */}
      <rect className="ws-chair-post" x="203" y="168" width="12" height="38" />
      <rect className="ws-chair" x="170" y="203" width="80" height="9" rx="4.5" />
      <path className="ws-chair-back" d="M134 150L188 168h44l30 26" />
      <path className="ws-chair-seam" d="M144 150L188 164h42" />
      <path className="ws-chair-head" d="M122 150l26 6" />
      {/* Пациент полулежит лицом вверх: ноги на подножке, туловище по спинке, голова на подголовнике */}
      {/* Ноги (владелец 2026-12-10: «ногу сделать для пациента»): бедро по сиденью, колено, голень вдоль подножки, ботинок
          носком вверх. Обе ноги; дальняя — темнее и чуть выше, как дальние рука и нога врача */}
      <g className="ws-patient-legs">
        <Leg dx={4} dy={-4} far />
        <Leg />
      </g>
      <path className="ws-patient-body" d="M158 146L204 159" />
      {/* Свет лампы — на лицо: конус от плафона и пятно света вокруг лица (под головой — лицо не тонет в свете) */}
      <polygon className="ws-cone" points="150,64 166,64 172,124 138,124" fill="url(#welcome-cone)" />
      <ellipse className="ws-cone ws-spot" cx="154" cy="124" rx="17" ry="9" />
      <path className="ws-lamp" d="M143 64a15 11 0 0 1 30 0z" />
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
      {/* Руки врача (владелец 2026-12-10: «руки нормальные»): от плеча — рукав костюма, ниже локтя — предплечье, кисть в
          перчатке — варежка с большим пальцем. Дальняя рука (темнее) держит зеркальце, ближняя — наконечник «как ручку»:
          ладонь под ним, указательный и большой пальцы поверх. Локоть дальней руки спрятан за ближним рукавом */}
      <g className="ws-dentist ws-hands">
        <path className="ws-forearm ws-far" d="M119.5 120Q131 116 143.5 108.5" />
        <path className="ws-mirror" d="M150 106l6 14" />
        <circle className="ws-mirror-head" cx="156.8" cy="122" r="2.6" />
        <path className="ws-palm ws-far" d="M144 108l5.5-3.6" />
        <path className="ws-finger ws-far" d="M147.6 106.6l3.6 5.4" />
        {newYear && <path className="ws-cuff" d="M138.2 106.4l3.6 7.2" />}
        <path className="ws-forearm" d="M114.5 117L118 124.5L132.5 113.5" />
        <path className="ws-sleeve" d="M106 98C110 94.5 114.5 96 116 101L120.5 116.5Q115 121.5 109 118.5L104.6 103Q104 99.8 106 98z" />
        <path className="ws-sleeve-hem" d="M109.6 118.4Q115 120.6 120.2 116.4" />
        <path className="ws-palm" d="M133 112.4l5.6-4.2" />
        {newYear && <path className="ws-cuff" d="M126.4 112l5.2 7" />}
        <g className="ws-tool">
          <path className="ws-handpiece" d="M138 106l12 14" />
          <path className="ws-handpiece-ring" d="M145.8 115.2l2.2 2.6" />
          <path className="ws-bur" d="M150 120l4 6" />
        </g>
        <path className="ws-finger" d="M137.4 106.2l5.6 6.6" />
        <path className="ws-finger" d="M136.4 112.6l5 3.4" />
      </g>
      {/* Пациент из кресла показывает «класс»: рука от груди вверх */}
      {/* 👍 — кулак боком: четыре согнутых пальца видны рядком справа, большой палец слева вверх, чуть наклонён
          (2026-11-30: прежняя рука читалась как неприличный жест) */}
      <g className="ws-thumb">
        <path className="ws-patient-sleeve" d="M186 155q8-6 10-20" />
        <path className="ws-skin" d="M190.5 121.5h9v15.5h-6a5 5 0 0 1-5-5v-8.5a2 2 0 0 1 2-2z" />
        <rect className="ws-skin" x="195" y="120.5" width="11.5" height="4.6" rx="2.3" />
        <rect className="ws-skin" x="195" y="124.6" width="12" height="4.6" rx="2.3" />
        <rect className="ws-skin" x="195" y="128.7" width="11.5" height="4.6" rx="2.3" />
        <rect className="ws-skin" x="195" y="132.8" width="10" height="4.4" rx="2.2" />
        <path className="ws-knuckles" d="M199 124.9h5.6M199 129h6M199 133.1h5" />
        <path className="ws-thumb-up" d="M191.8 123.5L193.4 113.6" />
        <path className="ws-knuckles" d="M193.2 119.6q2.2 .8 3.4 2.6" />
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
