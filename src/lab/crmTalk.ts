import { api, ApiError, fetchBlob, unwrap, upload } from '../api/client'
import { talkForm, type Said, type Talk, type TalkIo } from '../labtalk/labTalkIo'

/** Переписка с лабораторией из CRM клиники: о наряде клиники или о заказе, который лаборатория записала сама. */
const said = (request: Promise<Talk>): Promise<Said> => request.then((talk) => ({ talk }), (e: unknown) => ({
  talk: null, error: e instanceof ApiError ? Object.values(e.fieldErrors)[0] ?? e.message : undefined,
}))

export function orderTalk(id: number): TalkIo {
  return {
    load: () => unwrap(api.GET('/api/lab-orders/{id}/messages', { params: { path: { id } } })).catch(() => null),
    say: (text, file) => said(upload<Talk>(`/api/lab-orders/${id}/messages`, talkForm(text, file))),
    remove: (message) => said(unwrap(api.DELETE('/api/lab-orders/{id}/messages/{message}', { params: { path: { id, message } } }))),
    blob: (url) => fetchBlob(url),
  }
}

export function incomingTalk(client: number, number: number): TalkIo {
  const path = { client, number }
  return {
    load: () => unwrap(api.GET('/api/labs/incoming/{client}/{number}/messages', { params: { path } })).catch(() => null),
    say: (text, file) => said(upload<Talk>(`/api/labs/incoming/${client}/${number}/messages`, talkForm(text, file))),
    remove: (message) => said(unwrap(api.DELETE('/api/labs/incoming/{client}/{number}/messages/{message}', { params: { path: { ...path, message } } }))),
    blob: (url) => fetchBlob(url),
  }
}
