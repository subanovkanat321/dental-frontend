import { useCallback, useState } from 'react'

import type { StorySet } from './types'

/**
 * Какие наборы историй уже смотрели на этом устройстве: `{"news": "2026-12-10-x", "howto-zapis": "4"}` — id набора и
 * его версия. Только ключи наборов, без данных пациентов (localStorage для удобства, не для важного: стёрли — кольца
 * снова цветные, и всё).
 */
export const STORIES_SEEN_KEY = 'tish.storiesSeen'

type Seen = Record<string, string>

export function versionOf(set: StorySet): string {
  return set.version ?? String(set.slides.length)
}

function load(): Seen {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORIES_SEEN_KEY) ?? 'null')
    if (!parsed || typeof parsed !== 'object') return {}
    return Object.fromEntries(Object.entries(parsed as Record<string, unknown>)
      .filter(([k, v]) => /^[a-z0-9-]{1,60}$/.test(k) && typeof v === 'string' && v.length <= 80)) as Seen
  } catch {
    return {}
  }
}

function save(seen: Seen): void {
  try {
    localStorage.setItem(STORIES_SEEN_KEY, JSON.stringify(seen))
  } catch {
    // приватный режим — помним, пока открыт экран
  }
}

/** Просмотренные наборы: `isSeen(set)` — серое кольцо; `markSeen(set)` — запомнить текущую версию. */
export function useStoriesSeen() {
  const [seen, setSeen] = useState(load)
  const isSeen = useCallback((set: StorySet) => seen[set.id] === versionOf(set), [seen])
  const markSeen = useCallback((set: StorySet) => {
    setSeen((was) => {
      const version = versionOf(set)
      if (was[set.id] === version) return was
      const next = { ...load(), ...was, [set.id]: version }
      save(next)
      return next
    })
  }, [])
  return { isSeen, markSeen }
}
