import { useCallback, useEffect, useState } from 'react'

import type { Schemas } from '../../api/client'
import type { LinkLang } from '../linkPage'
import { getJson, patchJson } from '../web'
import { orderText } from './labOrderTexts'
import type { OwnStatus } from './labOwnTexts'

export type OrderPage = Schemas['LabLinkViewsPage']

/** Наряд клиники Tish: что в нём и отметки лаборатории — одинаково для страницы по ссылке и кабинета. path — null: ссылка битая. */
export function useLabOrder(path: string | null, lang: LinkLang) {
  const tr = orderText(lang)
  const [page, setPage] = useState<OrderPage | null>(null)
  const [state, setState] = useState<'loading' | 'ok' | 'gone' | 'offline'>(path ? 'loading' : 'gone')
  const [due, setDue] = useState('')
  const [price, setPrice] = useState('')
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const take = useCallback((data: OrderPage) => {
    setPage(data)
    setDue(data.labDueOn ?? '')
    setPrice(data.priceSom == null ? '' : String(data.priceSom))
    setComment(data.comment ?? '')
  }, [])

  const load = useCallback((from: string) => getJson<OrderPage>(from).then(({ status, data }) => {
    if (data) take(data)
    setState(data ? 'ok' : status === 0 ? 'offline' : 'gone')
  }), [take])
  useEffect(() => { if (path) void load(path) }, [path, load])

  const priceValue = price.trim() === '' ? null : Number(price)
  const valid = priceValue == null || (Number.isInteger(priceValue) && priceValue >= 0)

  /** Все отметки разом: сервер хранит их вместе. Без status — только срок, сумма и комментарий. */
  const save = async (status?: OwnStatus): Promise<boolean> => {
    if (!page || !path || !valid) return false
    setBusy(true)
    setError(null)
    setSaved(false)
    const { status: code, data, problem } = await patchJson<OrderPage>(path, {
      status: status ?? null, dueOn: due || null, priceSom: priceValue, comment: comment.trim() || null,
    })
    setBusy(false)
    if (data) {
      take(data)
      setSaved(true)
      return true
    }
    if (code === 404) setState('gone')
    else if (code === 409 && problem?.code === 'lab-closed') {
      const fresh = await getJson<OrderPage>(path)
      if (fresh.data) take(fresh.data)
    } else setError(code === 0 ? tr('offline') : problem?.errors?.[0]?.message ?? problem?.detail ?? tr('offline'))
    return false
  }

  return { page, state, due, setDue, price, setPrice, comment, setComment, busy, error, saved, valid, retry: () => { if (path) void load(path) }, save }
}
