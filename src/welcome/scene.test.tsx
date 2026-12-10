import { render, screen } from '@testing-library/react'

import { WelcomeScene } from './Scene'

test('сценка заставки: картинка с подписью для экранного диктора, звук бормашины скрыт от него', () => {
  const { container } = render(<WelcomeScene />)
  expect(screen.getByRole('img', { name: 'Врач лечит зуб пациенту в кресле под лампой' })).toBeInTheDocument()
  expect(container.querySelector('.ws-zzz')).toHaveAttribute('aria-hidden', 'true')
  // Пузыри — «вжжж» и «ж-ж-ж!», одинаковые (владелец 2026-12-10: вместо «з-з»)
  expect([...container.querySelectorAll('.ws-zzz text')].map((t) => t.textContent)).toEqual(['вжжж', 'ж-ж-ж!'])
  const bubbles = [...container.querySelectorAll('.ws-zzz rect')]
  expect(new Set(bubbles.map((r) => `${r.getAttribute('height')}/${r.getAttribute('rx')}`)).size).toBe(1)
  // Вид сбоку: пациент лицом вверх (рот, нос) в кресле со спинкой и подголовником, «класс» из кресла
  expect(container.querySelector('.ws-head .ws-mouth')).not.toBeNull()
  expect(container.querySelector('.ws-chair-back')).not.toBeNull()
  expect(container.querySelector('.ws-chair-head')).not.toBeNull()
  expect(container.querySelector('.ws-thumb')).not.toBeNull()
  // Ноги пациента (владелец 2026-12-10): обе — штанина и ботинок, дальняя темнее
  expect(container.querySelectorAll('.ws-patient-legs .ws-trousers')).toHaveLength(2)
  expect(container.querySelectorAll('.ws-patient-legs .ws-boot')).toHaveLength(2)
  expect(container.querySelectorAll('.ws-patient-legs .ws-far')).toHaveLength(3)
  // Руки врача: рукав от плеча, обе кисти в перчатках с пальцами; «класс» — кулак с большим пальцем вверх
  expect(container.querySelector('.ws-hands .ws-sleeve')).not.toBeNull()
  expect(container.querySelectorAll('.ws-hands .ws-palm')).toHaveLength(2)
  expect(container.querySelector('.ws-thumb .ws-thumb-up')).not.toBeNull()
  expect(container.querySelector('.ws-cuff')).toBeNull()
  // Свет лампы — конус и пятно на лице
  expect(container.querySelectorAll('.ws-cone')).toHaveLength(2)
  // Атрибут transform у фигур сцены ломается CSS-правилом transform-box: fill-box — не используем (кроме искорок в обёртках)
  expect([...container.querySelectorAll('[transform]')].every((el) => el.parentElement?.classList.contains('ws-sparks'))).toBe(true)
})

test('новогодний сезон (newYear): врач — Дед Мороз: шапка с мехом, борода, шуба; лупа, подмигивание и инструменты те же', () => {
  const { container } = render(<WelcomeScene newYear />)
  expect(screen.getByRole('img', { name: 'Дед Мороз лечит зуб пациенту в кресле под лампой' })).toBeInTheDocument()
  expect(container.querySelector('.welcome-scene.ny')).not.toBeNull()
  expect(container.querySelector('.ws-dentist .ws-hat')).not.toBeNull()
  expect(container.querySelectorAll('.ws-dentist .ws-beard').length).toBeGreaterThan(0)
  expect(container.querySelectorAll('.ws-dentist .ws-fur').length).toBeGreaterThan(0)
  // Шапочки и маски врача нет; подмигивание, лупы и наконечник на месте — анимация та же
  expect(container.querySelector('.ws-cap')).toBeNull()
  expect(container.querySelector('.ws-mask')).toBeNull()
  expect(container.querySelector('.e-wink-r')).not.toBeNull()
  // Врач в профиль, лицом к пациенту (2026-12-10): видно одно стекло лупы
  expect(container.querySelectorAll('.ws-loupe')).toHaveLength(1)
  expect(container.querySelector('.ws-tool .ws-handpiece')).not.toBeNull()
  // Белая опушка рукавов шубы — на обоих запястьях
  expect(container.querySelectorAll('.ws-hands .ws-cuff')).toHaveLength(2)
})

test('вне сезона — обычный врач в шапочке и маске, без Деда Мороза', () => {
  const { container } = render(<WelcomeScene />)
  expect(container.querySelector('.welcome-scene.ny')).toBeNull()
  expect(container.querySelector('.ws-cap')).not.toBeNull()
  expect(container.querySelector('.ws-mask')).not.toBeNull()
  expect(container.querySelector('.ws-hat')).toBeNull()
  expect(container.querySelector('.ws-beard')).toBeNull()
})
