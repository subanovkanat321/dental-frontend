import { useEffect, useState } from 'react'

import type { Schemas } from '../api/client'
import { dateOf } from '../lib/time'
import { linkTranslator } from '../patient/linkTexts'
import { getJson, usePatientLinkLang } from './web'
import { xrayToken } from './xrayToken'

type Page = Schemas['FileLinksPage']

/** «2026-11-20» → «20.11.2026» — как в подписи снимка в боте. */
const dmy = (date: string) => date.split('-').reverse().join('.')

/**
 * Снимок по ссылке из бота, WhatsApp или QR у кресла (V270 бэкенда): /x#<секрет>. Секрет — во фрагменте: не уходит ни в
 * журнал nginx, ни в Referer. На странице только снимок, клиника, дата и «Скачать» — ни имени пациента, ни подписи к
 * снимку: пересланная ссылка ничего о человеке не скажет. Общая ссылка «Отправить все» (тот же адрес /x) — все файлы
 * подряд ({@link BundleBody}). PDF (скан, заключение КТ) — карточкой «Открыть PDF» и «Скачать». Истёкшая, отозванная и неизвестная — одно «Ссылка устарела».
 */
export function XrayPage() {
  const token = xrayToken()
  const [page, setPage] = useState<Page | null>(null)
  // Язык пациента из ответа сервера, как на /s; переключатель — его выбор на этот раз
  const [lang, setLang] = usePatientLinkLang(page?.lang)
  const t = linkTranslator(lang)
  const [state, setState] = useState<'loading' | 'ok' | 'gone' | 'offline'>(token ? 'loading' : 'gone')

  useEffect(() => {
    if (!token) return
    void getJson<Page>(`/web/x/${token}`).then(({ status, data }) => {
      setPage(data)
      setState(data ? 'ok' : status === 0 ? 'offline' : 'gone')
    })
  }, [token])

  // PDF (скан, заключение КТ) — карточка файла «Открыть PDF» вместо картинки: браузер откроет его своим просмотрщиком
  const pdf = Boolean(page?.pdf)
  const title = page?.takenOn ? t(pdf ? 'pdfTitle' : 'xrayTitle', { date: dmy(page.takenOn) }) : ''
  return (
    <main className="site-page review-page xray-page">
      <div className="lang-switch" role="group" aria-label="Тил / Язык">
        <button type="button" aria-pressed={lang === 'ru'} onClick={() => setLang('ru')}>Русский</button>
        <button type="button" aria-pressed={lang === 'ky'} onClick={() => setLang('ky')}>Кыргызча</button>
      </div>
      {state === 'loading' && <p className="hint">…</p>}
      {state === 'gone' && <p role="alert" className="xray-gone">{t('xrayGone')}</p>}
      {state === 'offline' && <p role="alert">{t('noConnection')}</p>}
      {state === 'ok' && page?.files && token && <BundleBody page={page} files={page.files} token={token} lang={lang} t={t} />}
      {state === 'ok' && page && !page.files && (
        <>
          <header className="review-head">
            <p className="review-clinic">{page.clinic}</p>
          </header>
          <section className="review-ask" aria-labelledby="xray-title">
            <h1 id="xray-title">{title}</h1>
            {pdf ? (
              <a href={`/web/x/${token}/image`} target="_blank" rel="noreferrer" className="xray-file">
                <span className="xray-file-icon" aria-hidden="true">PDF</span>
                <span className="xray-file-text"><b>{t('pdfOpen')}</b><span className="hint small">{t('pdfHint')}</span></span>
              </a>
            ) : (
              <a href={`/web/x/${token}/image`} target="_blank" rel="noreferrer" className="xray-image">
                <img src={`/web/x/${token}/image`} alt={title} />
              </a>
            )}
            <a className="btn primary xray-download" href={`/web/x/${token}/image?download=true&lang=${lang}`} download>⬇ {t('xrayDownload')}</a>
            {page.expiresAt && <p className="hint small">{t(pdf ? 'pdfSave' : 'xraySave', { date: dmy(dateOf(page.expiresAt)) })}</p>}
          </section>
        </>
      )}
    </main>
  )
}

/**
 * Общая ссылка «Отправить все» (V406 бэкенда): все снимки и PDF подряд, у каждого «Скачать», сверху «Скачать все» одним
 * архивом. Как у одного снимка — только клиника и даты; файл по номеру /web/x/<секрет>/files/<n>, id наружу не уходят.
 */
function BundleBody({ page, files, token, lang, t }: {
  page: Page; files: NonNullable<Page['files']>; token: string; lang: 'ru' | 'ky'; t: ReturnType<typeof linkTranslator>
}) {
  return (
    <>
      <header className="review-head">
        <p className="review-clinic">{page.clinic}</p>
      </header>
      <section className="review-ask" aria-labelledby="xray-title">
        <h1 id="xray-title">{t('bundleTitle')}</h1>
        {files.length > 1 && (
          <a className="btn primary xray-download" href={`/web/x/${token}/zip?lang=${lang}`} download>⬇ {t('bundleAll')}</a>
        )}
        <ol className="xray-bundle">
          {files.map((f) => {
            const src = `/web/x/${token}/files/${f.n}`
            const name = t(f.pdf ? 'bundlePdf' : 'bundleItem', { n: f.n, date: dmy(f.takenOn) })
            return (
              <li key={f.n}>
                <h2>{name}</h2>
                {f.pdf ? (
                  <a href={src} target="_blank" rel="noreferrer" className="xray-file">
                    <span className="xray-file-icon" aria-hidden="true">PDF</span>
                    <span className="xray-file-text"><b>{t('pdfOpen')}</b><span className="hint small">{t('pdfHint')}</span></span>
                  </a>
                ) : (
                  <a href={src} target="_blank" rel="noreferrer" className="xray-image">
                    <img src={src} alt={name} loading="lazy" />
                  </a>
                )}
                <a className="btn xray-download" href={`${src}?download=true&lang=${lang}`} download aria-label={`${t('xrayDownload')}: ${name}`}>
                  ⬇ {t('xrayDownload')}
                </a>
              </li>
            )
          })}
        </ol>
        {page.expiresAt && <p className="hint small">{t('bundleSave', { date: dmy(dateOf(page.expiresAt)) })}</p>}
      </section>
    </>
  )
}
