/// <reference lib="webworker" />
/**
 * Сетки считаются в Web Worker — отдельном потоке браузера: пока строится модель (около секунды),
 * экран не замирает, кнопки и вращение работают. Готовые массивы передаём без копирования (transfer).
 */
import { colorize, type JawShape } from './jawModel'
import type { MeshData } from './mesher'
import { loadRealTeeth, REAL_TEETH } from './realTeeth'
import { createToothBuilder, type ToothGroup } from './toothModel'

export type GeometryRequest = { group: ToothGroup | 'jaw' }
export type GeometryResponse = { group: ToothGroup | 'jaw'; meshes: [string, MeshData][] } | { group: ToothGroup | 'jaw'; error: string }

const tooth = createToothBuilder()

/** Челюсть — настоящие формы зубов (models/teeth.glb, скачивается здесь же, в воркере) с цветом по вершинам. */
async function jaw(): Promise<[string, MeshData][]> {
  const shapes = await loadRealTeeth()
  return [...shapes].map(([name, mesh]) => [name, colorize(name, mesh, REAL_TEETH[name as JawShape])])
}

self.onmessage = async (e: MessageEvent<GeometryRequest>) => {
  const { group } = e.data
  try {
    const meshes: [string, MeshData][] = group === 'jaw' ? await jaw() : tooth.build(group)
    const transfer: Transferable[] = []
    for (const [, m] of meshes) {
      transfer.push(m.positions.buffer, m.normals.buffer, m.indices.buffer)
      if (m.uvs) transfer.push(m.uvs.buffer)
      if (m.colors) transfer.push(m.colors.buffer)
      if (m.ao) transfer.push(m.ao.buffer)
    }
    ;(self as unknown as DedicatedWorkerGlobalScope).postMessage({ group, meshes } satisfies GeometryResponse, transfer)
  } catch (err) {
    ;(self as unknown as DedicatedWorkerGlobalScope).postMessage({ group, error: String(err) } satisfies GeometryResponse)
  }
}
