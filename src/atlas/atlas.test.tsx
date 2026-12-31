import { act, fireEvent, render, screen, within } from '@testing-library/react'

import { Atlas } from './Atlas'
import { BITES, cariesLabels, MODE_LABELS, MODE_STEPS, MODES, numberedLabels, PARTS, type PartId } from './content'
import { ARCH_INFO, ARCH_STEPS, BRACES_STEPS } from './procedures'
import type { AtlasEngine, EngineCallbacks } from './engine/engine'
import { stepAt, groupsFor } from './engine/toothScene'
import { ALL_FDI, fdiToIndex, indexToFdi, toothTitle } from './fdi'
import { toothPlacement } from './geometry/jawModel'
import { makeGrid, sample, surfaceNets } from './geometry/mesher'
import { sdSphere } from './geometry/sdf'
import { cariesBlob, CUT_X, TISSUES, toothT, type Tissue } from './geometry/toothModel'
import { readAtlasRoute } from './route'
import { waitForSlow } from '../test/wait'

/** Выпадающий список атласа: открыть «<подпись>: <выбрано>» и выбрать пункт. */
function choose(label: string, option: string | RegExp) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${label}: `) }))
  fireEvent.click(within(screen.getByRole('listbox', { name: label })).getByRole('option', { name: option }))
}

// WebGL в jsdom нет: проверку подменяем, а движок three.js — фальшивкой, которая запоминает вызовы
const webgl = vi.hoisted(() => ({ ok: true }))
vi.mock('./webgl', () => ({ hasWebGL: () => webgl.ok }))
const engine = vi.hoisted(() => ({ api: null as AtlasEngine | null, cb: null as EngineCallbacks | null }))
vi.mock('./engine/engine', () => ({
  createAtlasEngine: (_canvas: HTMLCanvasElement, cb: EngineCallbacks) => {
    engine.cb = cb
    engine.api = {
      setView: vi.fn(), setMode: vi.fn(), setCariesStage: vi.fn(), setPart: vi.fn(), setTooth: vi.fn(), setWisdom: vi.fn(),
      setRoots: vi.fn(),
    setBite: vi.fn(), setClosed: vi.fn(), setAnchors: vi.fn(), replay: vi.fn(), resetView: vi.fn(), setMoving: vi.fn(), setCameraPose: vi.fn(), setCustom: vi.fn(), setRunning: vi.fn(), dispose: vi.fn(),
      setArch: vi.fn(), setOrtho: vi.fn(), setOrthoFixed: vi.fn(), setOrthoLigatures: vi.fn(), setOrthoEdit: vi.fn(), setOrthoPoses: vi.fn(), selectOrthoTooth: vi.fn(), rotateOrthoTooth: vi.fn(), stepTo: vi.fn(), setXray: vi.fn(), setChart: vi.fn(), setJawLook: vi.fn(),
    }
    return engine.api
  },
}))

/** Какая ткань модели под меткой части (сосуды лежат в канале). */
const TISSUE_OF: Partial<Record<PartId, Tissue>> = {
  enamel: 'enamel', dentin: 'dentin', pulp: 'pulp', vessels: 'canal', canal: 'canal', cementum: 'cementum', pdl: 'pdl', bone: 'bone', gum: 'gum',
}

describe('метки атласа', () => {
  it('каждая метка здорового зуба стоит внутри своей ткани (по формулам модели)', () => {
    for (const l of MODE_LABELS.healthy) {
      const [x, y, z] = l.at
      // Метка на плоскости среза; ткань проверяем чуть внутри оставшейся части
      const inside = Math.abs(x - CUT_X) < 0.01 ? TISSUES[TISSUE_OF[l.part]!](x - 0.004, y, z) : TISSUES[TISSUE_OF[l.part]!](x, y, z - 0.004)
      expect(inside, l.part).toBeLessThan(0)
    }
  })

  it('номера по порядку с единицы, у каждой части есть текст на двух языках', () => {
    for (const m of MODES) {
      const labels = numberedLabels(m.id)
      expect(labels.map((l) => l.n)).toEqual(labels.map((_, i) => i + 1))
      for (const l of labels) {
        expect(PARTS[l.part].ru.name).not.toBe('')
        expect(PARTS[l.part].ky.text.length).toBeGreaterThan(20)
      }
    }
  })

  it('ролики: шаг по времени и группы сеток режима', () => {
    expect(stepAt('endo', 0)).toBe(0)
    expect(stepAt('endo', 2)).toBe(1)
    expect(stepAt('endo', 6)).toBe(2)
    expect(stepAt('healthy', 5)).toBe(0)
    expect(groupsFor('healthy')).toEqual(['base'])
    expect(groupsFor('implant')).toEqual(['base', 'implant'])
  })
})

describe('метки кариеса по стадиям', () => {
  const caries = (s: number) => (x: number, y: number, z: number) => Math.max(toothT(x, y, z), cariesBlob(s, x, y, z), -TISSUES.pulp(x, y, z))
  it('метки эмали, дентина и пульпы — в своих тканях и не в очаге кариеса ни на одной стадии; метка кариеса — в очаге', () => {
    for (let stage = 0; stage < 4; stage++) {
      for (const l of cariesLabels(stage)) {
        const [x, y] = l.at
        const z = -0.004
        if (l.part === 'caries') {
          // Пятно (стадия 0) — на поверхности фиссуры, глубже — внутри очага
          expect(stage === 0 ? cariesBlob(0, x, y, z) : caries(stage)(x, y, z), `кариес, стадия ${stage}`).toBeLessThan(stage === 0 ? 0.07 : 0)
          continue
        }
        expect(TISSUES[TISSUE_OF[l.part]!](x, y, z), `${l.part}, стадия ${stage}`).toBeLessThan(0)
        expect(cariesBlob(stage, x, y, z), `${l.part} под кариесом, стадия ${stage}`).toBeGreaterThan(0.03)
      }
    }
  })
})

describe('номера зубов FDI', () => {
  it('номер → индекс сетки в челюсти и обратно', () => {
    expect(fdiToIndex(11)).toBe(0)
    expect(fdiToIndex(18)).toBe(7)
    expect(fdiToIndex(21)).toBe(8)
    expect(fdiToIndex(36)).toBe(21)
    expect(fdiToIndex(48)).toBe(31)
    for (const bad of [0, 9, 10, 19, 50, 36.5, -11]) expect(fdiToIndex(bad)).toBeNull()
    expect(ALL_FDI.map(fdiToIndex)).toEqual([...Array(32).keys()])
    expect(ALL_FDI.every((code) => indexToFdi(fdiToIndex(code)!) === code)).toBe(true)
  })

  it('подпись зуба', () => {
    expect(toothTitle(36, 'ru')).toBe('36 — первый моляр, низ слева')
    expect(toothTitle(11, 'ru')).toBe('11 — центральный резец, верх справа')
  })

  it('места на дуге: справа у пациента — слева на экране, верх — выше, зубы не наезжают друг на друга', () => {
    for (const code of ALL_FDI) {
      const p = toothPlacement(code)
      expect(Math.sign(p.x), String(code)).toBe([1, 4].includes(Math.floor(code / 10)) ? -1 : 1)
      expect(p.upper).toBe(code < 30)
      expect(p.y > 0).toBe(code < 30)
    }
    for (const q of [1, 2, 3, 4]) {
      for (let n = 1; n < 8; n++) {
        const a = toothPlacement(q * 10 + n), b = toothPlacement(q * 10 + n + 1)
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.5)
      }
    }
  })
})

describe('мешер (Surface Nets)', () => {
  it('сфера: вершины на поверхности, нормали наружу, сетка замкнута', () => {
    const g = makeGrid([-1, -1, -1], [1, 1, 1], 0.1)
    const mesh = surfaceNets(g, sample(g, (x, y, z) => sdSphere(x, y, z, 0.7)))
    expect(mesh.indices.length).toBeGreaterThan(300)
    for (let v = 0; v < mesh.positions.length; v += 3) {
      const [x, y, z] = [mesh.positions[v]!, mesh.positions[v + 1]!, mesh.positions[v + 2]!]
      expect(Math.abs(Math.hypot(x, y, z) - 0.7)).toBeLessThan(0.05)
      expect(x * mesh.normals[v]! + y * mesh.normals[v + 1]! + z * mesh.normals[v + 2]!).toBeGreaterThan(0)
    }
    // Замкнутая поверхность: каждое ребро — у двух треугольников
    const edges = new Map<string, number>()
    for (let t = 0; t < mesh.indices.length; t += 3) {
      for (let e = 0; e < 3; e++) {
        const a = mesh.indices[t + e]!, b = mesh.indices[t + ((e + 1) % 3)]!
        const key = a < b ? `${a}-${b}` : `${b}-${a}`
        edges.set(key, (edges.get(key) ?? 0) + 1)
      }
    }
    expect([...edges.values()].every((n) => n === 2)).toBe(true)
  })
})

describe('адрес атласа', () => {
  it('#/atlas, режим или номер зуба, /atlas', () => {
    expect(readAtlasRoute('#/atlas', '/')).toEqual({})
    expect(readAtlasRoute('#/atlas/caries', '/')).toEqual({ mode: 'caries' })
    expect(readAtlasRoute('#/atlas/36', '/')).toEqual({ tooth: 36 })
    expect(readAtlasRoute('#/atlas/99', '/')).toEqual({})
    expect(readAtlasRoute('#/patients', '/')).toBeNull()
    expect(readAtlasRoute('', '/atlas')).toEqual({})
    expect(readAtlasRoute('#/atlas/arch', '/')).toEqual({ view: 'arch' })
    expect(readAtlasRoute('#/atlas/braces', '/')).toEqual({ view: 'braces' })
  })
})

describe('<Atlas />', () => {
  beforeEach(() => {
    webgl.ok = true
    engine.api = null
    engine.cb = null
  })

  it('без WebGL — понятное сообщение и плоская схема с теми же номерами', () => {
    webgl.ok = false
    render(<Atlas />)
    expect(screen.getByText(/3D не работает/)).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Схема зуба в разрезе' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '3. Пульпа' }))
    expect(screen.getByRole('heading', { name: 'Пульпа' })).toBeInTheDocument()
  })

  it('кнопки режимов, стадии кариеса и выбор зуба уходят в 3D-движок; закрыли — движок освобождён', async () => {
    const { unmount } = render(<Atlas />)
    await waitForSlow(() => expect(engine.api).not.toBeNull())
    const api = engine.api!
    choose('Состояние зуба', 'Кариес')
    expect(api.setMode).toHaveBeenLastCalledWith('caries')
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Стадия кариеса' })).getByRole('radio', { name: 'Пульпа' }))
    expect(api.setCariesStage).toHaveBeenLastCalledWith(3)
    expect(screen.getByRole('heading', { name: 'Кариес: пульпа' })).toBeInTheDocument()
    // Метки режима — в движок (точки модели этой стадии), подписи — в легенду
    expect(api.setAnchors).toHaveBeenLastCalledWith(numberedLabels('caries', 3).map((l) => l.at))

    choose('Тема', 'Челюсть')
    expect(api.setView).toHaveBeenLastCalledWith('jaw')
    // Сетка номеров — по «Зуб по номеру» (32 кнопки сразу — слишком много, 2026-12-13)
    expect(screen.queryByRole('button', { name: '36' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Зуб по номеру/ }))
    fireEvent.click(screen.getByRole('button', { name: '36' }))
    expect(api.setTooth).toHaveBeenLastCalledWith(36)
    expect(screen.getByRole('heading', { name: '36 — первый моляр, низ слева' })).toBeInTheDocument()
    // Нажали на зуб в 3D — движок сообщил номер
    act(() => engine.cb!.onPickTooth(11))
    expect(screen.getByRole('heading', { name: '11 — центральный резец, верх справа' })).toBeInTheDocument()

    unmount()
    expect(api.dispose).toHaveBeenCalled()
  })

  it('тот же зуб второй раз — выбор снят; «Двигать» включает и выключает перетаскивание', async () => {
    render(<Atlas initialTooth={46} />)
    await waitForSlow(() => expect(engine.api).not.toBeNull())
    const api = engine.api!
    expect(api.setTooth).toHaveBeenLastCalledWith(46)
    act(() => engine.cb!.onPickTooth(46))
    expect(api.setTooth).toHaveBeenLastCalledWith(null)
    act(() => engine.cb!.onPickTooth(46))
    expect(api.setTooth).toHaveBeenLastCalledWith(46)
    expect(api.setMoving).toHaveBeenLastCalledWith(false)
    const move = screen.getByRole('button', { name: 'Двигать' })
    fireEvent.click(move)
    expect(move).toHaveAttribute('aria-pressed', 'true')
    expect(api.setMoving).toHaveBeenLastCalledWith(true)
    expect(screen.getByText(/модель двигается/)).toBeInTheDocument()
    fireEvent.click(move)
    expect(api.setMoving).toHaveBeenLastCalledWith(false)
    expect(screen.queryByText(/модель двигается/)).toBeNull()
  })

  it('initialTooth открывает челюсть с выделенным зубом; кыргызский язык', async () => {
    render(<Atlas initialTooth={46} lang="ky" />)
    await waitForSlow(() => expect(engine.api).not.toBeNull())
    expect(engine.api!.setView).toHaveBeenLastCalledWith('jaw')
    expect(engine.api!.setTooth).toHaveBeenLastCalledWith(46)
    expect(screen.getByRole('button', { name: 'Тема: Жаак' })).toBeInTheDocument()
  })

  it('прикус: выбор вида смыкает челюсти и показывает, что это; «Раскрыть» / «Сомкнуть» — в движок', async () => {
    render(<Atlas initialView="jaw" />)
    await waitForSlow(() => expect(engine.api).not.toBeNull())
    const api = engine.api!
    fireEvent.click(screen.getByRole('button', { name: 'Прикус: Правильный' }))
    const list = screen.getByRole('listbox', { name: 'Прикус' })
    expect(within(list).getAllByRole('option').map((b) => b.textContent)).toEqual(BITES.map((b) => b.ru.name))
    // Сначала — как было: правильный прикус, челюсти разведены
    expect(within(list).getByRole('option', { name: 'Правильный' })).toHaveAttribute('aria-selected', 'true')
    expect(api.setBite).toHaveBeenLastCalledWith('normal')
    expect(api.setClosed).toHaveBeenLastCalledWith(false)
    expect(screen.getByText(BITES[0]!.ru.text)).toBeInTheDocument()

    fireEvent.click(within(list).getByRole('option', { name: 'Глубокий' }))
    expect(api.setBite).toHaveBeenLastCalledWith('deep')
    expect(api.setClosed).toHaveBeenLastCalledWith(true)
    expect(screen.queryByRole('listbox', { name: 'Прикус' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Прикус: Глубокий' })).toBeInTheDocument()
    expect(screen.getByText(BITES.find((b) => b.id === 'deep')!.ru.text)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Раскрыть' }))
    expect(api.setClosed).toHaveBeenLastCalledWith(false)
    fireEvent.click(screen.getByRole('button', { name: 'Сомкнуть' }))
    expect(api.setClosed).toHaveBeenLastCalledWith(true)
    // Вид прикуса при этом не меняется; выбор зуба — работает как раньше
    expect(api.setBite).toHaveBeenLastCalledWith('deep')
    fireEvent.click(screen.getByRole('button', { name: /Зуб по номеру/ }))
    fireEvent.click(screen.getByRole('button', { name: '36' }))
    expect(api.setTooth).toHaveBeenLastCalledWith(36)
  })

  it('прикус по-кыргызски; без WebGL выбора прикуса нет', async () => {
    const { unmount } = render(<Atlas initialView="jaw" lang="ky" />)
    await waitForSlow(() => expect(engine.api).not.toBeNull())
    choose('Тиштешүү', 'Мезиалдык')
    expect(engine.api!.setBite).toHaveBeenLastCalledWith('mesial')
    expect(screen.getByText(BITES.find((b) => b.id === 'mesial')!.ky.text)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ачуу' })).toBeInTheDocument()
    unmount()

    webgl.ok = false
    render(<Atlas initialView="jaw" />)
    expect(screen.queryByRole('button', { name: /^Прикус: / })).toBeNull()
  })

  it('метки двигаются по кадрам движка, невидимые скрыты', async () => {
    render(<Atlas />)
    await waitForSlow(() => expect(engine.cb).not.toBeNull())
    act(() => engine.cb!.onFrame([{ x: 100, y: 50, visible: true }, { x: 0, y: 0, visible: false }], 0))
    const dots = document.querySelectorAll<HTMLButtonElement>('.atlas-dot')
    expect(dots[0]!.style.transform).toContain('translate(100.0px, 50.0px)')
    expect(dots[0]!.style.visibility).toBe('visible')
    expect(dots[1]!.style.visibility).toBe('hidden')
  })

  it('шаг ролика: «‹ подпись › ↻» — назад и дальше по шагам, «Повторить» с начала', async () => {
    render(<Atlas initialMode="implant" />)
    await waitForSlow(() => expect(engine.api).not.toBeNull())
    const row = document.querySelector<HTMLElement>('.atlas-steps')!
    const [prev, stepText, next, replay] = Array.from(row.children)
    expect(stepText).toHaveClass('atlas-step')
    expect(stepText).toHaveTextContent(/^1\. .*сверление/)
    expect(prev).toBeDisabled()
    fireEvent.click(next!)
    expect(engine.api!.stepTo).toHaveBeenLastCalledWith(1)
    expect(stepText).toHaveTextContent(/^2\. Имплант вкручивают/)
    // Движок сам дошёл до шага 3 (ролик) — подпись за ним
    act(() => engine.cb!.onFrame([], 2))
    expect(stepText).toHaveTextContent(/^3\. Формирователь/)
    fireEvent.click(prev!)
    expect(engine.api!.stepTo).toHaveBeenLastCalledWith(1)
    expect(replay).toBe(within(row).getByRole('button', { name: 'Повторить' }))
    fireEvent.click(replay!)
    expect(engine.api!.replay).toHaveBeenCalled()
    expect(stepText).toHaveTextContent(/^1\./)
  })

  it('коронка — 4 шага: обточка, скан, временная, постоянная', () => {
    expect(MODE_STEPS.crown!.map((s) => s.ru)).toEqual([
      expect.stringMatching(/обтачивают/), expect.stringMatching(/слепок|скан/), expect.stringMatching(/временная/), expect.stringMatching(/цемент/),
    ])
  })

  it('«Импланты»: сценарии, шаги и «Кость насквозь» уходят в движок; описание сценария', async () => {
    render(<Atlas />)
    await waitForSlow(() => expect(engine.api).not.toBeNull())
    const api = engine.api!
    choose('Тема', 'Импланты: вся челюсть и наращивание кости')
    expect(api.setView).toHaveBeenLastCalledWith('arch')
    expect(api.setArch).toHaveBeenLastCalledWith('all4-lower')
    expect(screen.getByRole('heading', { name: ARCH_INFO['all4-lower'].ru.name })).toBeInTheDocument()
    expect(document.querySelector('.atlas-step')).toHaveTextContent(ARCH_STEPS['all4-lower'][0]!.ru)
    // Десна плотная, импланты прямо в ней: нерва и пазух не видно — и подписей к ним нет
    expect(screen.queryByRole('button', { name: 'нерв. Нижнечелюстной нерв' })).toBeNull()
    choose('Схема', 'All-on-4 сверху')
    expect(api.setArch).toHaveBeenLastCalledWith('all4-upper')
    expect(screen.queryByRole('button', { name: 'пазуха. Гайморова пазуха' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Дальше' }))
    expect(api.stepTo).toHaveBeenLastCalledWith(1)
    expect(document.querySelector('.atlas-step')).toHaveTextContent(ARCH_STEPS['all4-upper'][1]!.ru)
    // Галочки «насквозь» нет: у обычных схем десна плотная, у скуловых и подобных — насквозь сама
    expect(screen.queryByRole('checkbox', { name: /насквозь/ })).toBeNull()
    expect(api.setXray).not.toHaveBeenCalled()
  })

  it('«Брекеты»: брекеты или элайнеры, шаги — в движок', async () => {
    render(<Atlas initialView="braces" />)
    await waitForSlow(() => expect(engine.api).not.toBeNull())
    const api = engine.api!
    expect(api.setView).toHaveBeenLastCalledWith('braces')
    expect(screen.getByRole('heading', { name: 'Брекеты' })).toBeInTheDocument()
    choose('Что показать', 'Элайнеры (каппы)')
    expect(api.setOrtho).toHaveBeenLastCalledWith('aligners')
    expect(document.querySelector('.atlas-step')).toHaveTextContent(BRACES_STEPS.aligners[0]!.ru)
  })

  it('«Брекеты» → «Посмотреть прикус ›»: «Челюсть» с сомкнутыми зубами и списком «Прикус»', async () => {
    render(<Atlas initialView="braces" />)
    await waitForSlow(() => expect(engine.api).not.toBeNull())
    const api = engine.api!
    fireEvent.click(screen.getByRole('button', { name: /Посмотреть прикус/ }))
    expect(api.setView).toHaveBeenLastCalledWith('jaw')
    expect(api.setClosed).toHaveBeenLastCalledWith(true)
    expect(screen.getByRole('button', { name: 'Раскрыть' })).toBeInTheDocument()
    choose('Прикус', 'Глубокий')
    expect(api.setBite).toHaveBeenLastCalledWith('deep')
  })

  it('«Импланты»: птеригоидные, синус-лифтинг и костная пластика — схемы с шагами и пометкой «не план лечения»', async () => {
    render(<Atlas initialView="arch" />)
    await waitForSlow(() => expect(engine.api).not.toBeNull())
    const api = engine.api!
    choose('Схема', 'Птеригоидные')
    expect(api.setArch).toHaveBeenLastCalledWith('pterygoid')
    choose('Схема', 'Синус-лифтинг')
    expect(api.setArch).toHaveBeenLastCalledWith('sinus-lift')
    expect(screen.getByRole('heading', { name: 'Синус-лифтинг' })).toBeInTheDocument()
    expect(screen.getByText(/не план лечения/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'пазуха. Гайморова пазуха' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Дальше' }))
    expect(document.querySelector('.atlas-step')).toHaveTextContent(ARCH_STEPS['sinus-lift'][1]!.ru)
    choose('Схема', 'Костная пластика')
    expect(api.setArch).toHaveBeenLastCalledWith('bone-graft')
    expect(document.querySelector('.atlas-step')).toHaveTextContent(ARCH_STEPS['bone-graft'][0]!.ru)
  })

  it('«Брекеты → Как двигается зуб»: свой ролик, подписи цветов; у брекетов подписей нет', async () => {
    render(<Atlas initialView="braces" />)
    await waitForSlow(() => expect(engine.api).not.toBeNull())
    const api = engine.api!
    expect(screen.queryByRole('list', { name: 'Что показать' })).toBeNull()
    choose('Что показать', 'Как двигается зуб')
    expect(api.setOrtho).toHaveBeenLastCalledWith('movement')
    expect(screen.getByRole('heading', { name: 'Как двигается зуб' })).toBeInTheDocument()
    expect(document.querySelector('.atlas-step')).toHaveTextContent('Брекет и дуга мягко давят на зуб')
    const key = screen.getByRole('list', { name: 'Что показать' })
    expect(key).toHaveTextContent('Рассасывается')
    expect(key).toHaveTextContent('Новая кость')
    fireEvent.click(screen.getByRole('button', { name: 'Дальше' }))
    expect(api.stepTo).toHaveBeenLastCalledWith(1)
    expect(document.querySelector('.atlas-step')).toHaveTextContent('кость понемногу рассасывается')
  })

  it('стадия кариеса выбирается в одном месте; легенда слева — части зуба, каждая кнопка что-то меняет', async () => {
    render(<Atlas initialMode="caries" />)
    await waitForSlow(() => expect(engine.api).not.toBeNull())
    const api = engine.api!
    // Стадия — только строка шагов внизу; выпадающего списка «Стадия» больше нет
    expect(screen.getAllByRole('radiogroup')).toHaveLength(1)
    expect(screen.queryByRole('button', { name: /^Стадия/ })).toBeNull()
    const stages = within(screen.getByRole('radiogroup', { name: 'Стадия кариеса' })).getAllByRole('radio')
    expect(stages.map((b) => b.textContent)).toEqual(['Пятно', 'Эмаль', 'Дентин', 'Пульпа'])
    for (const [i, b] of stages.entries()) {
      fireEvent.click(b)
      expect(api.setCariesStage).toHaveBeenLastCalledWith(i)
      expect(b).toHaveAttribute('aria-checked', 'true')
    }
    // Легенда — «Части зуба»: нажатие подсвечивает часть в 3D и открывает её описание; стадию не трогает
    const legend = screen.getByRole('navigation', { name: 'Части зуба' })
    const calls = (api.setCariesStage as ReturnType<typeof vi.fn>).mock.calls.length
    for (const b of within(legend).getAllByRole('button')) {
      fireEvent.click(b)
      const p = numberedLabels('caries', 3).find((l) => b.textContent!.includes(PARTS[l.part].ru.name))!.part
      expect(api.setPart).toHaveBeenLastCalledWith(p)
      expect(screen.getByRole('heading', { name: PARTS[p].ru.name })).toBeInTheDocument()
      expect(b).toHaveAttribute('aria-pressed', 'true')
    }
    expect((api.setCariesStage as ReturnType<typeof vi.fn>).mock.calls.length).toBe(calls)
    // Слой, до которого дошёл кариес, отмечен в легенде
    expect(within(legend).getByText('кариес здесь').closest('button')).toHaveTextContent('Пульпа')
    // Метка на модели — тоже кнопка с действием
    fireEvent.click(screen.getByRole('button', { name: '3. Дентин' }))
    expect(api.setPart).toHaveBeenLastCalledWith('dentin')
  })

  it('«Как двигается зуб»: выноски на модели — подписи, не кнопки; легенда подсвечивает шаг', async () => {
    render(<Atlas initialView="braces" />)
    await waitForSlow(() => expect(engine.api).not.toBeNull())
    choose('Что показать', 'Как двигается зуб')
    const callouts = Array.from(document.querySelectorAll('.atlas-dot'))
    expect(callouts.map((c) => c.textContent)).toEqual(['Давление', 'Кость тает', 'Новая кость', 'Связки тянут', 'Ретейнер'])
    expect(callouts.every((c) => c.tagName === 'SPAN')).toBe(true)
    const key = screen.getByRole('list', { name: 'Что показать' })
    const on = () => Array.from(key.querySelectorAll('li.on')).map((li) => li.textContent)
    expect(on()).toEqual(['Кость'])
    fireEvent.click(screen.getByRole('button', { name: 'Дальше' }))
    expect(on()).toEqual(['Рассасывается'])
    fireEvent.click(screen.getByRole('button', { name: 'Дальше' }))
    fireEvent.click(screen.getByRole('button', { name: 'Дальше' }))
    expect(on()).toEqual(['Рассасывается', 'Новая кость'])
  })

  it('модель у темы одна: выбора «Анатомия / Схема» нет', async () => {
    render(<Atlas initialView="braces" />)
    await waitForSlow(() => expect(engine.api).not.toBeNull())
    expect(screen.queryByRole('button', { name: /^Модель/ })).toBeNull()
    expect(screen.getByText(/BodyParts3D/)).toBeInTheDocument()
  })

  describe('телефон', () => {
    // jsdom не знает медиазапросов: «узкий экран» — подменой matchMedia
    const original = window.matchMedia
    beforeEach(() => {
      window.matchMedia = ((query: string) => ({
        matches: query.includes('max-width: 700px'), media: query, onchange: null,
        addEventListener: () => undefined, removeEventListener: () => undefined,
        addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false,
      })) as unknown as typeof window.matchMedia
    })
    afterEach(() => { window.matchMedia = original })

    it('тема — одним списком: на кнопке коротко, в списке полностью; значка «На весь экран» нет', async () => {
      render(<Atlas initialView="arch" fullscreen />)
      await waitForSlow(() => expect(engine.api).not.toBeNull())
      const topic = screen.getByRole('button', { name: 'Тема: Импланты: вся челюсть и наращивание кости' })
      expect(topic.querySelector('.atlas-menu-short')).toHaveTextContent('Импланты')
      fireEvent.click(topic)
      expect(within(screen.getByRole('listbox', { name: 'Тема' })).getAllByRole('option').map((o) => o.textContent))
        .toEqual(['Зуб в разрезе', 'Челюсть', 'Зуб мудрости', 'Импланты: вся челюсть и наращивание кости', 'Брекеты и элайнеры'])
      expect(screen.queryByRole('button', { name: 'На весь экран' })).toBeNull()
    })

    it('состояния — одним списком, описание — под моделью, а не поверх', async () => {
      render(<Atlas />)
      await waitForSlow(() => expect(engine.api).not.toBeNull())
      fireEvent.click(screen.getByRole('button', { name: 'Состояние зуба: Здоровый' }))
      expect(within(screen.getByRole('listbox', { name: 'Состояние зуба' })).getAllByRole('option').map((b) => b.textContent)).toEqual(MODES.map((m) => m.ru))
      fireEvent.click(screen.getByRole('option', { name: 'Имплант' }))
      expect(engine.api!.setMode).toHaveBeenLastCalledWith('implant')
      // Описание — в нижней панели (холст ему не закрывает), компактное
      const info = screen.getByRole('heading', { name: PARTS.implant.ru.name }).closest('aside')!
      expect(info).toHaveClass('compact')
      expect(info.closest('.atlas-stage')).toBeNull()
      expect(info.closest('.atlas-bottom')).not.toBeNull()
    })

    it('длинное описание — 3 строки и «ещё», раскрывается по нажатию', async () => {
      // Не влез: высота текста больше видимой (в jsdom размеров нет — подменяем замер)
      const sh = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(120)
      const ch = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(60)
      try {
        render(<Atlas initialMode="endo" />)
        await waitForSlow(() => expect(engine.api).not.toBeNull())
        expect(screen.getByText(PARTS.gutta.ru.text)).toHaveClass('clamped')
        const more = screen.getByRole('button', { name: 'ещё' })
        fireEvent.click(more)
        expect(screen.getByText(PARTS.gutta.ru.text)).not.toHaveClass('clamped')
        expect(screen.getByRole('button', { name: 'свернуть' })).toHaveAttribute('aria-expanded', 'true')
      } finally {
        sh.mockRestore()
        ch.mockRestore()
      }
    })

    it('челюсть: под моделью — карточка выбранного прикуса, выбрали зуб — его карточка', async () => {
      render(<Atlas initialView="jaw" />)
      await waitForSlow(() => expect(engine.api).not.toBeNull())
      expect(screen.getByRole('heading', { name: 'Прикус: правильный' }).closest('aside')).toHaveClass('compact')
      choose('Прикус', 'Открытый')
      expect(screen.getByRole('heading', { name: 'Прикус: открытый' })).toBeInTheDocument()
      act(() => engine.cb!.onPickTooth(11))
      expect(screen.getByRole('heading', { name: '11 — центральный резец, верх справа' })).toBeInTheDocument()
    })

    it('челюсть: «Корни и нерв» выключены сразу (подписи закрывали зубы); включили — метки нерва и кости (пазух нет); нажали на нерв — его подпись', async () => {
      render(<Atlas initialView="jaw" />)
      await waitForSlow(() => expect(engine.api).not.toBeNull())
      // По умолчанию выключено (владелец, 2026-12-19: подписи «кость», «пазуха», «нерв» мешали); включаем галочкой
      expect(screen.getByRole('checkbox', { name: 'Корни и нерв' })).not.toBeChecked()
      expect(screen.queryByRole('button', { name: /Нижнечелюстной нерв/ })).toBeNull()
      fireEvent.click(screen.getByRole('checkbox', { name: 'Корни и нерв' }))
      expect(engine.api!.setRoots).toHaveBeenLastCalledWith(true)
      fireEvent.click(screen.getByRole('button', { name: 'нерв. Нижнечелюстной нерв' }))
      expect(screen.getByRole('heading', { name: 'Нижнечелюстной нерв' })).toBeInTheDocument()
      // Верхней кости с пазухами на модели нет (владелец, 2026-12-30)
      expect(screen.getByRole('button', { name: /^кость\./ })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Гайморова пазуха/ })).toBeNull()
      // Нажатие на модель: зуб — подпись зуба
      act(() => engine.cb!.onPickTooth(38))
      expect(screen.getByRole('heading', { name: /^38 — / })).toBeInTheDocument()
      // Выключили — меток кости и нерва нет
      fireEvent.click(screen.getByRole('checkbox', { name: 'Корни и нерв' }))
      expect(engine.api!.setRoots).toHaveBeenLastCalledWith(false)
      expect(screen.queryByRole('button', { name: /Нижнечелюстной нерв/ })).toBeNull()
    })

    it('зуб мудрости: «Корни близко к нерву» — в движок, метка нерва видна сразу', async () => {
      render(<Atlas initialView="wisdom" />)
      await waitForSlow(() => expect(engine.api).not.toBeNull())
      expect(screen.getByRole('button', { name: 'нерв. Нижнечелюстной нерв' })).toBeInTheDocument()
      choose('Положение', 'Корни близко к нерву')
      expect(engine.api!.setWisdom).toHaveBeenLastCalledWith('nerve')
      expect(screen.getByRole('heading', { name: 'Зуб мудрости: Корни близко к нерву' })).toBeInTheDocument()
    })

    it('челюсть: сетка номеров свёрнута под «Зуб по номеру», рядом — «Корни и нерв»', async () => {
      render(<Atlas initialView="jaw" />)
      await waitForSlow(() => expect(engine.api).not.toBeNull())
      expect(screen.queryByRole('button', { name: '36' })).toBeNull()
      fireEvent.click(screen.getByRole('checkbox', { name: 'Корни и нерв' }))
      expect(engine.api!.setRoots).toHaveBeenLastCalledWith(true)
      const toggle = screen.getByRole('button', { name: /Зуб по номеру/ })
      expect(toggle).toHaveAttribute('aria-expanded', 'false')
      fireEvent.click(toggle)
      expect(toggle).toHaveAttribute('aria-expanded', 'true')
      fireEvent.click(screen.getByRole('button', { name: '36' }))
      expect(engine.api!.setTooth).toHaveBeenLastCalledWith(36)
    })
  })
})
