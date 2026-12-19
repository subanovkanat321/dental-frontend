// Новогодняя иконка Tish: «вязаная» Тишка в колпаке (стиль шерстяных иконок). Запуск: node tools/icon-ny/make.mjs
// Рисует SVG и снимает PNG через Chromium (Playwright): icon-512/192, maskable, apple-touch.
import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

const tooth = 'M60,110 C60,38 122,28 150,56 C178,28 240,38 240,110 C240,170 226,200 216,250 C206,300 196,332 180,332 C162,332 162,282 150,272 C138,282 138,332 120,332 C104,332 94,300 84,250 C74,200 60,170 60,110 Z'
const hat = 'M80,64 C96,8 150,-30 214,-22 C238,-18 252,-2 250,22 C236,6 214,8 202,22 C212,34 220,48 222,64 Z'

const svg = (scale) => `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1FB5A3"/><stop offset="1" stop-color="#0B7C73"/></linearGradient>
  <radialGradient id="glow" cx=".35" cy=".25" r=".9"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
  <radialGradient id="shade" cx=".5" cy=".5" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></radialGradient>
  <!-- ряд вязаных «ёлочек»: светлый и тёмный штрих на каждой петле -->
  <pattern id="knit" width="16" height="18" patternUnits="userSpaceOnUse">
    <path d="M1.5,1.5 L8,14.5 L14.5,1.5" fill="none" stroke="#000" stroke-opacity=".3" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" transform="translate(0.9 1.2)"/>
    <path d="M1.5,1.5 L8,14.5 L14.5,1.5" fill="none" stroke="#fff" stroke-opacity=".42" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>
  </pattern>
  <pattern id="knitBig" width="26" height="30" patternUnits="userSpaceOnUse">
    <path d="M2.5,2.5 L13,24 L23.5,2.5" fill="none" stroke="#000" stroke-opacity=".26" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round" transform="translate(1 1.5)"/>
    <path d="M2.5,2.5 L13,24 L23.5,2.5" fill="none" stroke="#fff" stroke-opacity=".38" stroke-width="5.2" stroke-linecap="round" stroke-linejoin="round"/>
  </pattern>
  <filter id="fuzz" x="-10%" y="-10%" width="120%" height="120%">
    <feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="4" result="n"/>
    <feDisplacementMap in="SourceGraphic" in2="n" scale="5" xChannelSelector="R" yChannelSelector="G"/>
  </filter>
  <filter id="drop" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="7" stdDeviation="7" flood-color="#04302c" flood-opacity=".5"/></filter>
  <clipPath id="cTooth"><path d="${tooth}"/></clipPath>
  <clipPath id="cHat"><path d="${hat}"/></clipPath>
</defs>
<rect width="512" height="512" fill="url(#bg)"/>
<rect width="512" height="512" fill="url(#knit)" opacity=".55"/>
<rect width="512" height="512" fill="url(#glow)"/>
<rect width="512" height="512" fill="url(#shade)"/>
<g transform="translate(${256 - 156 * scale} ${256 - 159 * scale}) scale(${scale})" filter="url(#drop)">
  <g filter="url(#fuzz)">
    <!-- лапки -->
    <path d="M118,322 q-4,22 -30,26 q-6,-14 8,-24 Z M182,322 q4,22 30,26 q6,-14 -8,-24 Z" fill="#F2B33D" stroke="#C98A1B" stroke-width="5" stroke-linejoin="round"/>
    <!-- тело -->
    <path d="${tooth}" fill="#FBF6EA" stroke="#D9CDB0" stroke-width="7" stroke-linejoin="round"/>
    <g clip-path="url(#cTooth)"><rect x="40" y="20" width="220" height="330" fill="url(#knitBig)"/>
      <path d="M60,200 C90,290 120,330 150,332 L60,332 Z" fill="#8a7a55" opacity=".10"/></g>
    <!-- шарф -->
    <path d="M70,212 C110,232 190,232 230,212 L224,244 C188,262 112,262 76,244 Z" fill="#F2B33D" stroke="#C98A1B" stroke-width="5" stroke-linejoin="round"/>
    <path d="M70,212 C110,232 190,232 230,212 L224,244 C188,262 112,262 76,244 Z" fill="url(#knit)"/>
    <path d="M192,238 l30,40 l-26,8 Z" fill="#F2B33D" stroke="#C98A1B" stroke-width="5" stroke-linejoin="round"/>
    <path d="M192,238 l30,40 l-26,8 Z" fill="url(#knit)"/>
    <path d="M204,270 v14 M212,272 v14 M220,274 v12" stroke="#C98A1B" stroke-width="3" stroke-linecap="round" transform="translate(-4 4)"/>
  </g>
  <!-- лицо: очки, улыбка -->
  <ellipse cx="122" cy="152" rx="11" ry="14" fill="#23434A"/><ellipse cx="180" cy="152" rx="11" ry="14" fill="#23434A"/>
  <circle cx="126" cy="146" r="4" fill="#fff"/><circle cx="184" cy="146" r="4" fill="#fff"/>
  <g fill="#fff" opacity=".35"><circle cx="122" cy="152" r="21"/><circle cx="180" cy="152" r="21"/></g>
  <g fill="none" stroke="#23434A" stroke-width="5"><circle cx="122" cy="152" r="23"/><circle cx="180" cy="152" r="23"/><path d="M145,150 Q151,145 157,150"/></g>
  <path d="M134,188 Q151,200 168,188" stroke="#23434A" stroke-width="6" fill="none" stroke-linecap="round"/>
  <!-- колпак -->
  <g transform="rotate(-8 150 60)">
    <g filter="url(#fuzz)">
      <path d="${hat}" fill="#D63C3C" stroke="#A82626" stroke-width="6" stroke-linejoin="round"/>
      <g clip-path="url(#cHat)"><rect x="60" y="-40" width="220" height="120" fill="url(#knitBig)"/></g>
      <rect x="62" y="48" width="178" height="38" rx="19" fill="#FFFDF6" stroke="#DDD2B8" stroke-width="5"/>
      <rect x="62" y="48" width="178" height="38" rx="19" fill="url(#knit)"/>
      <circle cx="252" cy="28" r="21" fill="#FFFDF6" stroke="#DDD2B8" stroke-width="5"/>
      <circle cx="252" cy="28" r="21" fill="url(#knit)"/>
      <g fill="#FFFDF6" stroke="#DDD2B8" stroke-width="2"><circle cx="238" cy="14" r="5"/><circle cx="268" cy="14" r="4.5"/><circle cx="270" cy="40" r="5"/><circle cx="236" cy="42" r="4.5"/></g>
    </g>
  </g>
</g>
</svg>`

const out = new URL('../../public/', import.meta.url).pathname
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 512, height: 512 } })
const shots = [
  ['icon-512-ny.png', 512, 1.12], ['icon-192-ny.png', 192, 1.12], ['apple-touch-icon-ny.png', 180, 1.12],
  ['icon-maskable-512-ny.png', 512, 0.9],
]
for (const [name, size, scale] of shots) {
  await page.setViewportSize({ width: 512, height: 512 })
  await page.setContent(`<body style="margin:0">${svg(scale)}</body>`)
  const buf = await page.screenshot({ clip: { x: 0, y: 0, width: 512, height: 512 } })
  if (size === 512) writeFileSync(out + name, buf)
  else {
    await page.setContent(`<body style="margin:0"><img width="${size}" height="${size}" src="data:image/png;base64,${buf.toString('base64')}"></body>`)
    writeFileSync(out + name, await page.screenshot({ clip: { x: 0, y: 0, width: size, height: size } }))
  }
}
writeFileSync('/tmp/claude-0/-home-user/7b03956d-e4f7-5fa8-b71b-4dba7b0587cf/scratchpad/icon-ny.svg', svg(1.12))
await browser.close()
