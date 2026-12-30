// Кадры и ролики для презентаций «Для пациента» (src/learn) — из нашего 3D-атласа (src/atlas), без стоков.
//   node scripts/learn-art.mjs                — всё: кадры WebP (640 и 1280 px) и ролики webm + mp4 в public/content/learn/,
//                                               точки подписей — в src/learn/shots.gen.ts
//   LEARN_ART=caries,filling node scripts/…   — только эти (по началу имени); shots.gen.ts дополняется, не теряя остальных
//   LEARN_ART_DRAFT=1 …                       — только PNG-черновики кадров в LEARN_ART_TMP (подобрать камеру)
//   LEARN_ART_URL=http://localhost:5173 …     — взять уже запущенный vite dev (иначе скрипт поднимает свой на :5199)
// Как работает: vite dev отдаёт служебную страницу tools/learn-art/index.html — один холст атласа без интерфейса.
// Скрипт ставит сцену (режим, стадия, камера) и время ролика, страница отдаёт PNG холста с прозрачным фоном
// и где на нём точки частей (эмаль, пульпа…). Chromium без видеокарты рисует WebGL программно (SwiftShader):
// медленно, но кадр зависит только от времени сцены. PNG → ffmpeg: WebP с прозрачностью; кадры роликов
// кладутся на белый (PLATE) → VP9 и H.264. Временные файлы удаляются.
// Playwright: из node_modules фронта, иначе из соседнего бэкенда (../dental/e2e) или PLAYWRIGHT_MODULE.
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const OUT = path.join(ROOT, 'public/content/learn')
const GEN = path.join(ROOT, 'src/learn/shots.gen.ts')
const TMP = process.env.LEARN_ART_TMP || fs.mkdtempSync(path.join(os.tmpdir(), 'learn-art-'))
const ONLY = process.env.LEARN_ART ? process.env.LEARN_ART.split(',') : null
const DRAFT = !!process.env.LEARN_ART_DRAFT
/** Фон роликов — белый: на светлой пластине слайда ролик кладётся через mix-blend-mode: multiply (.lsn-clip в learn.css),
 * белое исчезает в её градиенте, без шва. */
const PLATE = '0xffffff'
const FPS = 24

/** Камера: смотрим на target с направления атласа (спереди-справа-сверху, видны обе плоскости среза). */
const DIR = norm([2.65, 1.78, 5.0])
function norm(v) { const l = Math.hypot(...v); return v.map((x) => x / l) }
const cam = (target, dist, fov, dir = DIR) => ({ target, pos: target.map((t, i) => t + dir[i] * dist), fov })

/**
 * Кадрирование: размер страницы (CSS px, ×2 — плотность) и камера. До setCameraPose «точно в позу» движок
 * не подпускал камеру ближе 5,04 (предел зума атласа) — «зуб» и «коронка» сняты с этого расстояния, так и оставлено.
 */
const FRAMES = {
  // Зуб в разрезе целиком: коронка, корни, кость, десна
  tooth: { w: 800, h: 960, ...cam([0.1, -0.62, 0], 5.04, 42) },
  // То же, но выше: коронка или части импланта ещё над зубом
  tall: { w: 800, h: 960, ...cam([0.1, -0.12, 0], 6.4, 42) },
  // Коронка крупно — стадии кариеса в карточках (на целом зубе мелкая точка не видна)
  crown: { w: 800, h: 640, ...cam([0.05, -0.05, 0], 5.04, 30) },
  // Шейка зуба крупнее: коронка, край десны и гребень кости — камень, воспалённая десна, убыль кости
  neck: { w: 800, h: 800, ...cam([0.1, -0.2, 0], 4.1, 34) },
  // Жевательная поверхность сверху-спереди: фиссуры и герметик
  occlusal: { w: 800, h: 640, ...cam([0.0, 0.55, 0.0], 2.9, 30, norm([0.9, 3.0, 2.2])) },
  // Участок челюсти сбоку в разрезе (зуб мудрости): спереди и чуть сверху
  segment: { w: 900, h: 640, ...cam([0.2, -0.75, 0], 7.2, 30, norm([0.35, 0.55, 2.6])) },
  // Пустое место: обе челюсти — плотно, чтобы на плакате «Если зуба нет» в узкой колонке было крупно
  gap: { w: 800, h: 760, ...cam([0.1, 0.15, 0], 9.0, 30, norm([0.3, 0.3, 2.6])) },
  // Наращивание кости: одна челюсть крупно, снизу — гребень, сверху — пазуха
  bone: { w: 800, h: 760, ...cam([0.1, -0.72, 0], 7.0, 30, norm([0.3, 0.3, 2.6])) },
  sinus: { w: 800, h: 760, ...cam([0.1, -0.6, 0], 7.4, 30, norm([0.3, 0.3, 2.6])) },
  // Улыбка спереди: передние зубы в десне
  smile: { w: 900, h: 600, target: [0, 0.62, 0.5], pos: [0, 0.95, 6.4], fov: 26 },
  // Шкала оттенков: образцы на держателе
  shades: { w: 900, h: 520, ...cam([0, -0.28, 0], 6.3, 30, norm([0.0, 0.9, 3.0])) },
  // Вся челюсть («Все зубы на имплантах», брекеты): камеру ставит сам атлас — как на экране вида
  arch: { w: 900, h: 700 },
}

/**
 * Кадры: имя файла, кадрирование, сцена, время ролика t (с). Только те, что показывают слайды (topics.tsx);
 * конец роликов каналов и коронки — их постеры. Метки частей пишутся в shots.gen.ts для всех кадров зуба —
 * какие показать, решает слайд.
 */
const SHOTS = [
  { name: 'healthy', frame: 'tooth', set: { view: 'tooth', mode: 'healthy' } },
  // Кариес в дентине и до пульпы — целым зубом (слайды «что это»); все четыре стадии — крупно, для карточек
  ...[2, 3].map((s) => ({ name: `caries-${s + 1}`, frame: 'tooth', set: { view: 'tooth', mode: 'caries', stage: s } })),
  // Стадия 1 (белое пятно) — своя сцена ниже: в фиссуре атласа пятно почти не видно
  ...[1, 2, 3].map((s) => ({ name: `caries-${s + 1}-close`, frame: 'crown', set: { view: 'tooth', mode: 'caries', stage: s } })),
  { name: 'filling', frame: 'tooth', set: { view: 'tooth', mode: 'filling' }, t: 5.4 },
  // Коронка ещё над зубом: точка подписи — где она в момент t (сдвиг по формулам ролика в engine/toothScene.ts)
  // (времена — по TIMELINE: коронка опускается на 6,7–8,1 с, у импланта коронка — на 8,7–9,8 с)
  { name: 'crown-fit', frame: 'tall', set: { view: 'tooth', mode: 'crown', extra: { crown: [0.45, 1.25, 0] } }, t: 7.7 },
  { name: 'implant-parts', frame: 'tall', set: { view: 'tooth', mode: 'implant', extra: { crown: [0.4, 1.6, 0] } }, t: 9.0 },
  { name: 'implant', frame: 'tooth', set: { view: 'tooth', mode: 'implant' }, t: 10.0 },
  // Шаги ролика «Коронка» и «Имплант» — плакаты «Как ставят …» (метки — как у кадров зуба)
  ...[['prep', 1.6], ['scan', 3.6], ['temp', 5.6], ['done', 8.4]].map(([id, t]) => ({ name: `crown-step-${id}`, frame: 'tall', set: { view: 'tooth', mode: 'crown' }, t })),
  ...[['drill', 1.4], ['screw', 4.5], ['heal', 6.6], ['abut', 8.5], ['done', 10.0]].map(([id, t]) => ({ name: `implant-step-${id}`, frame: 'tall', set: { view: 'tooth', mode: 'implant' }, t })),
  // Вся челюсть на имплантах и брекеты: план и шаг пошагового ролика, без меток частей зуба
  ...[
    ['allon-empty', 'all4-lower', 0, false], ['allon-implants', 'all4-lower', 2, true], ['allon-mu', 'all4-lower', 3, true], ['allon-final', 'all4-lower', 5, false],
    ['allon-upper', 'all4-upper', 2, true], ['allon6', 'all6', 2, true], ['allon-zygoma', 'zygoma', 2, true],
    ['allon-bar', 'bar', 2, false], ['allon-locator', 'locator', 2, false],
  ].map(([name, arch, step, xray]) => ({ name, frame: 'arch', set: { view: 'arch', arch, xray }, step, noLabels: true })),
  ...[['braces-before', 'braces', 0], ['braces-on', 'braces', 2], ['braces-after', 'braces', 4], ['aligners', 'aligners', 2]]
    .map(([name, ortho, step]) => ({ name, frame: 'arch', set: { view: 'braces', ortho }, step, noLabels: true })),
  // Сцены презентаций сверх режимов атласа (src/atlas/engine/learnScene.ts): тем же светом и материалами
  ...['pulp-dead', 'abscess', 'socket', 'kid', 'kid-caries', 'kid-deep', 'kid-lost'].map((id) => ({ name: id, frame: 'tooth', set: { learn: id } })),
  ...['healthy', 'plaque', 'tartar', 'gingivitis', 'tartar-below', 'perio', 'perio-severe'].map((id) => ({ name: id, frame: 'neck', set: { learn: id } })),
  // Здоровая десна в том же кадре — первая карточка стадий «Дёсен»
  { name: 'healthy-neck', frame: 'neck', set: { view: 'tooth', mode: 'healthy' } },
  // Первая стадия кариеса — белое меловое пятно на щёчной стороне (в атласе пятно в фиссуре почти не видно)
  { name: 'caries-1-close', frame: 'crown', set: { learn: 'spot' } },
  // Трещины и скол — коронка крупно (на целом зубе тонкая линия не видна); у «до корня» срез виден ниже шейки
  ...['crack-line', 'crack-chip', 'crack-split'].map((id) => ({ name: id, frame: 'crown', set: { learn: id } })),
  { name: 'sealant', frame: 'occlusal', set: { learn: 'sealant' } },
  ...['wisdom-tilt', 'wisdom-half', 'wisdom-decay'].map((id) => ({ name: id, frame: 'segment', set: { learn: id } })),
  ...['gap-1', 'gap-2', 'gap-3'].map((id) => ({ name: id, frame: 'gap', set: { learn: id } })),
  // Чем заменить потерянный зуб — то же пустое место (плакат «Если зуба нет»): имплант, мост, съёмный протез
  ...['fix-implant', 'fix-bridge', 'fix-denture'].map((id) => ({ name: id, frame: 'gap', set: { learn: id } })),
  // Наращивание кости: мало кости → материал → имплант
  ...['low', 'graft', 'implant'].flatMap((id) => ['bone', 'sinus'].map((k) => ({ name: `${k}-${id}`, frame: k, set: { learn: `${k}-${id}` } }))),
  { name: 'whiten-split', frame: 'smile', set: { learn: 'whiten-split' } },
  { name: 'veneer-end', frame: 'smile', set: { learn: 'veneer' }, t: 4.5 },
  { name: 'veneer-mid', frame: 'smile', set: { learn: 'veneer' }, t: 1.6 },
  { name: 'shades', frame: 'shades', set: { learn: 'shades' } },
]

/**
 * Ролики: ролик режима атласа (TIMELINE в engine/toothScene.ts) или сцены set (вид «Импланты», «Брекеты») от from до to
 * секунд (кадрирование — frame, по умолчанию зуб целиком), speed — ускорение,
 * hold — сколько секунд стоять на последнем кадре перед повтором. Постер — последний кадр (WebP).
 */
const CLIPS = [
  // Пломба — коронка крупно: на целом зубе полость мелкая, слоёв не видно
  { name: 'filling-clip', frame: 'crown', mode: 'filling', from: 0.6, to: 4.8, speed: 1, hold: 0.8 },
  { name: 'canals-clip', mode: 'endo', from: 0.2, to: 7.8, speed: 1.6, hold: 0.8 },
  // Коронка опускается сверху — кадр выше, чтобы её было видно с начала
  { name: 'crown-clip', frame: 'tall', mode: 'crown', from: 6.6, to: 8.4, speed: 0.8, hold: 1.2 },
  { name: 'implant-clip', mode: 'implant', from: 0.2, to: 10.0, speed: 2.2, hold: 0.8 },
  // Сцены презентаций: заживление лунки, герметик, отбеливание (ролики — в engine/learnScene.ts)
  { name: 'socket-clip', learn: 'socket-heal', from: 0.2, to: 3.5, speed: 1, hold: 1.0 },
  { name: 'sealant-clip', frame: 'occlusal', learn: 'sealant-apply', from: 0.2, to: 3.8, speed: 1, hold: 0.8 },
  { name: 'whiten-clip', frame: 'smile', learn: 'whiten', from: 0.2, to: 3.3, speed: 1, hold: 1.2 },
  // Пошаговые сцены атласа (set — как у кадров): All-on-4 снизу целиком (импланты → мультиюниты → протез → винты)
  // и брекеты (замочки → дуга → выравнивание → ретейнер); «насквозь» — сам по шагам, как в атласе
  { name: 'allon-clip', frame: 'arch', set: { view: 'arch', arch: 'all4-lower' }, from: 0.2, to: 11.6, speed: 2, hold: 1.4 },
  { name: 'braces-clip', frame: 'arch', set: { view: 'braces', ortho: 'braces' }, from: 0.2, to: 10.7, speed: 2, hold: 1.4 },
  // Виниры надеваются на передние зубы
  { name: 'veneer-clip', frame: 'smile', learn: 'veneer', from: 0.2, to: 3.2, speed: 1, hold: 1.4 },
]
const CLIP_W = 640

const pick = (list) => list.filter((s) => !ONLY || ONLY.some((o) => s.name.startsWith(o)))
const ff = (args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: ['ignore', 'inherit', 'inherit'] })

async function loadPlaywright() {
  const tries = [process.env.PLAYWRIGHT_MODULE, 'playwright', path.resolve(ROOT, '../dental/e2e/node_modules/playwright/index.mjs')].filter(Boolean)
  for (const t of tries) {
    try { return await import(t) } catch { /* следующий */ }
  }
  throw new Error('Нет Playwright: npm i -D playwright или PLAYWRIGHT_MODULE=…/playwright/index.mjs')
}

async function startVite() {
  if (process.env.LEARN_ART_URL) return { url: process.env.LEARN_ART_URL, stop: () => undefined }
  const port = 5199
  const proc = spawn('npx', ['vite', '--port', String(port), '--strictPort'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'], detached: true })
  await new Promise((resolve, reject) => {
    proc.stdout.on('data', (d) => { if (String(d).includes('Local')) resolve() })
    proc.on('exit', (code) => reject(new Error(`vite завершился: ${code}`)))
  })
  return { url: `http://localhost:${port}`, stop: () => { try { process.kill(-proc.pid) } catch { /* уже нет */ } } }
}

async function openPage(browser, url, frame) {
  const page = await browser.newPage({ viewport: { width: frame.w, height: frame.h }, deviceScaleFactor: 2 })
  page.on('pageerror', (e) => console.error('  страница:', e.message))
  // Движок на «слабом» устройстве (мало ядер) берёт плотность 1,5 — для кадров нужна полная
  await page.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 }))
  await page.goto(`${url}/tools/learn-art/index.html`)
  await page.waitForFunction(() => window.shot)
  await settle(page)
  return page
}

const advance = (page, ms) => page.evaluate((ms) => window.shot.advance(ms), ms)

/** Дождаться, пока движок построит сетки режима (Web Worker). */
async function settle(page) {
  // Сетки строит Web Worker в настоящем времени: ждём по 50 мс, время сцены идёт так же
  for (let i = 0; i < 2400; i++) {
    await advance(page, 50)
    await new Promise((r) => setTimeout(r, 50))
    const { loading, error } = await page.evaluate(() => ({ loading: window.shot.loading(), error: window.shot.error() }))
    if (error) throw new Error(error)
    if (!loading) return
  }
  throw new Error('модель не построилась')
}

async function setScene(page, frame, set) {
  // Сцена презентаций или атлас: learn: null возвращает вид атласа после сцены
  await page.evaluate((s) => window.shot.set(s), { learn: null, ...set, pos: frame.pos, target: frame.target, fov: frame.fov })
  await settle(page)
}

async function capture(page) {
  const { png, points } = await page.evaluate(() => window.shot.capture())
  return { buf: Buffer.from(png.split(',')[1], 'base64'), points }
}

// После уменьшения почти прозрачное (alpha 1–3 от округления) — в ноль: иначе на пластине виден прямоугольник кадра
const webp = (src, dest, width) => ff(['-i', src, '-vf', `scale=${width}:-2:flags=lanczos,format=rgba,lut=a='if(lt(val,6),0,val)'`, '-c:v', 'libwebp', '-quality', '82', '-compression_level', '6', '-pix_fmt', 'yuva420p', dest])
const round = (x) => Math.round(x * 1000) / 1000
/** Части, к которым слайды ставят подписи (Part в src/learn/callouts.ts; корень — по цементу, каналы — canal). */
const LABELLED = new Set(['enamel', 'dentin', 'pulp', 'canal', 'cementum', 'gum', 'bone', 'caries', 'filling', 'crown', 'stump', 'implant', 'abutment',
  'plaque', 'tartar', 'deadPulp', 'lesion', 'spot', 'crack', 'chip', 'sealant', 'clot', 'baby', 'germ', 'wisdom', 'hood', 'gap', 'before', 'after',
  'pontic', 'base', 'clasp'])

async function shoot(browser, url, gen) {
  const byFrame = Object.groupBy(pick(SHOTS), (s) => s.frame)
  for (const [frameName, shots] of Object.entries(byFrame)) {
    const frame = FRAMES[frameName]
    const page = await openPage(browser, url, frame)
    for (const s of shots) {
      const t0 = Date.now()
      await setScene(page, frame, s.set)
      if (s.step != null) {
        // Шаг пошагового ролика: как «Дальше» в атласе — переход шага (до 4,5 с) и стоп
        await page.evaluate((n) => window.shot.step(n), s.step)
        await advance(page, 5000)
      } else if (s.t != null) { await page.evaluate(() => window.shot.replay()); await advance(page, s.t * 1000) } else await advance(page, 1200)
      const { buf, points } = await capture(page)
      const png = path.join(TMP, `${s.name}.png`)
      fs.writeFileSync(png, buf)
      if (!DRAFT) {
        webp(png, path.join(OUT, `${s.name}-640.webp`), 640)
        webp(png, path.join(OUT, `${s.name}-1280.webp`), 1280)
        fs.rmSync(png)
      }
      const at = s.noLabels ? {} : Object.fromEntries(Object.entries(points).filter(([part, p]) => LABELLED.has(part) && p.visible && p.x > 0 && p.x < 1 && p.y > 0 && p.y < 1)
        .map(([part, p]) => [part, [round(p.x), round(p.y)]]))
      gen[s.name] = { w: frame.w, h: frame.h, at }
      console.log(`  ${s.name}: ${((Date.now() - t0) / 1000).toFixed(0)} с`)
    }
    await page.close()
  }
}

async function film(browser, url, gen) {
  for (const c of pick(CLIPS)) {
    const frame = FRAMES[c.frame ?? 'tooth']
    // 640 px по ширине хватает, а программный WebGL рисует быстрее. «Студийный» холст — с плотностью 1,5 (engine.ts),
    // страница поэтому в полтора раза уже ролика, а кадр потом подгоняем точно: иначе он встанет в угол
    const clipH = 2 * Math.round((CLIP_W * frame.h) / frame.w / 2)
    const small = { ...frame, w: Math.ceil(CLIP_W / 1.5), h: Math.ceil(clipH / 1.5) }
    const page = await openPage(browser, url, small)
    const t0 = Date.now()
    const dir = path.join(TMP, c.name)
    fs.mkdirSync(dir, { recursive: true })
    await setScene(page, small, c.set ?? (c.learn ? { learn: c.learn } : { view: 'tooth', mode: c.mode }))
    await page.evaluate(() => window.shot.replay())
    await advance(page, c.from * 1000)
    const n = Math.round(((c.to - c.from) / c.speed) * FPS)
    const step = (1000 * c.speed) / FPS
    for (let i = 0; i <= n; i++) {
      if (i) await advance(page, step)
      fs.writeFileSync(path.join(dir, `${String(i).padStart(4, '0')}.png`), (await capture(page)).buf)
    }
    // Постер — последний кадр; в ролике он же стоит hold секунд перед повтором
    const lastPng = path.join(dir, `${String(n).padStart(4, '0')}.png`)
    const holdFrames = Math.round(c.hold * FPS)
    for (let k = 1; k <= holdFrames; k++) fs.copyFileSync(lastPng, path.join(dir, `${String(n + k).padStart(4, '0')}.png`))
    const size = `${CLIP_W}x${clipH}`
    const fit = `[0:v]scale=${CLIP_W}:${clipH}:flags=lanczos[f];[bg][f]overlay=shortest=1`
    const chain = `color=c=${PLATE}:s=${size}:r=${FPS}[bg];${fit},format=yuv420p`
    const input = ['-framerate', String(FPS), '-i', path.join(dir, '%04d.png')]
    ff([...input, '-filter_complex', chain, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '33', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '1', '-an', path.join(OUT, `${c.name}.webm`)])
    ff([...input, '-filter_complex', chain, '-c:v', 'libx264', '-crf', '24', '-preset', 'slow', '-profile:v', 'high', '-movflags', '+faststart', '-an', path.join(OUT, `${c.name}.mp4`)])
    ff(['-i', lastPng, '-filter_complex', `color=c=${PLATE}:s=${size}[bg];${fit}`, '-frames:v', '1', '-c:v', 'libwebp', '-quality', '82', path.join(OUT, `${c.name}-poster.webp`)])
    fs.rmSync(dir, { recursive: true, force: true })
    gen[c.name] = { w: CLIP_W, h: clipH, at: {} }
    const kb = (f) => Math.round(fs.statSync(path.join(OUT, f)).size / 1024)
    console.log(`  ${c.name}: ${n + holdFrames} кадров, webm ${kb(`${c.name}.webm`)} КБ, mp4 ${kb(`${c.name}.mp4`)} КБ, ${((Date.now() - t0) / 60000).toFixed(1)} мин`)
    await page.close()
  }
}

/** shots.gen.ts: размеры и точки подписей (доли ширины и высоты кадра). Старые записи сохраняются. */
function readGen() {
  if (!fs.existsSync(GEN)) return {}
  const m = fs.readFileSync(GEN, 'utf8').match(/export const SHOTS = (\{[\s\S]*?\}) as const/)
  return m ? JSON.parse(m[1]) : {}
}
function writeGen(gen) {
  const sorted = Object.fromEntries(Object.keys(gen).sort().map((k) => [k, gen[k]]))
  fs.writeFileSync(GEN, `// Создано scripts/learn-art.mjs — не править руками: node scripts/learn-art.mjs
/**
 * Кадры 3D-атласа для презентаций: public/content/learn/<имя>-640.webp и -1280.webp (ролики — <имя>.webm,
 * .mp4 и -poster.webp). w, h — пропорции кадра; at — где на кадре точка части (доли ширины и высоты) —
 * к ней ведёт подпись-выноска.
 */
export const SHOTS = ${JSON.stringify(sorted, null, 2).replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, '[$1, $2]')} as const

export type ShotName = keyof typeof SHOTS
`)
}

fs.mkdirSync(OUT, { recursive: true })
fs.mkdirSync(TMP, { recursive: true })
const { chromium } = await loadPlaywright()
const vite = await startVite()
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const gen = readGen()
try {
  await shoot(browser, vite.url, gen)
  if (!DRAFT) writeGen(gen)
  if (!DRAFT) await film(browser, vite.url, gen)
  if (!DRAFT) writeGen(gen)
  else console.log(`  черновики: ${TMP}`)
} finally {
  await browser.close()
  vite.stop()
  if (!DRAFT && !process.env.LEARN_ART_TMP) fs.rmSync(TMP, { recursive: true, force: true })
}
