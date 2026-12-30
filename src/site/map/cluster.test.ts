import { describe, expect, it } from 'vitest'

import { busiest, groups, type Spot } from './cluster'

const spot = (key: string, lat: number, lon: number, tone: Spot['tone'] = 'other'): Spot => ({ key, tone, name: key, lat, lon })
const flat = (s: Spot) => ({ x: s.lon * 1000, y: s.lat * 1000 })

describe('Метки на карте', () => {
  it('тесные — в один кружок, клиника Tish — впереди', () => {
    const list = groups([spot('а', 42.87, 74.6), spot('б', 42.871, 74.601, 'tish'), spot('в', 42.95, 74.7)], flat, 40)
    expect(list.map((g) => g.items.map((s) => s.key))).toEqual([['б', 'а'], ['в']])
    expect(list[0]).toMatchObject({ x: 74601, y: 42871 })
  })

  it('ближе — рассыпаются', () => {
    expect(groups([spot('а', 42.87, 74.6), spot('б', 42.92, 74.6)], flat, 40)).toHaveLength(2)
  })

  it('открываем там, где мест больше: Бишкек, а не середина страны', () => {
    const bishkek = [spot('1', 42.87, 74.6), spot('2', 42.88, 74.58), spot('3', 42.84, 74.61)]
    expect(busiest([spot('ош', 40.52, 72.8), ...bishkek]).map((s) => s.key)).toEqual(['1', '2', '3'])
    expect(busiest([])).toEqual([])
  })
})
