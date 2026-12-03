import { useEffect, useState } from 'react'

import type { Schemas } from '../api/client'
import { dayLong, KY_MONTHS, linkTranslator } from '../patient/linkTexts'
import { dateOf, timeOf } from '../lib/time'
import { reviewToken } from './reviewToken'
import { getJson, postJson, useSiteLang } from './web'

type Page = Schemas['ReviewLinksPage']

/** Тексты отзыва словами после 4–5 ⭐ и согласия на публикацию (V281) — свои, чтобы не трогать словарь Mini App. */
const MORE = {
  ru: {
    good: 'Напишите пару слов о приёме (необязательно)', goodHint: 'Врач прочитает. Без галочки ниже отзыв видит только клиника.',
    publish: 'Можно показать отзыв на странице клиники в Tish', publishHint: 'Подпишем именем и первой буквой фамилии, телефон не показываем.',
    published: 'Отзыв появится на странице клиники в Tish.', private: 'Отзыв видит только клиника.',
    saved: 'Спасибо за добрые слова! 🙏 Передали врачу.',
    change: 'Изменить оценку', changeUntil: 'Оценку можно изменить до {date}.', changeTitle: 'Новая оценка',
    changeAsk: 'Нажмите на звезду — прежняя оценка заменится.', changeCancel: 'Отмена', changed: 'Оценка изменена — спасибо!',
  },
  ky: {
    good: 'Кабыл алуу тууралуу бир-эки сөз жазыңыз (милдеттүү эмес)', goodHint: 'Дарыгер окуйт. Төмөнкү белгисиз пикирди клиника гана көрөт.',
    publish: 'Пикирди Tish’теги клиниканын барагында көрсөтсөк болот', publishHint: 'Атыңыз жана фамилияңыздын биринчи тамгасы менен кол коебуз, телефон көрсөтүлбөйт.',
    published: 'Пикир Tish’теги клиниканын барагында чыгат.', private: 'Пикирди клиника гана көрөт.',
    saved: 'Жылуу сөздөрүңүз үчүн рахмат! 🙏 Дарыгерге жеткирдик.',
    change: 'Бааны өзгөртүү', changeUntil: 'Бааны {date} чейин өзгөртсөңүз болот.', changeTitle: 'Жаңы баа',
    changeAsk: 'Жылдызды басыңыз — мурунку баа алмашат.', changeCancel: 'Жокко чыгаруу', changed: 'Баа өзгөрдү — рахмат!',
  },
}

/** «10 декабря» / «10-декабрь» — день окна «можно изменить оценку» (дата YYYY-MM-DD по Бишкеку). */
function dayMonth(lang: 'ru' | 'ky', date: string): string {
  const d = new Date(`${date}T00:00:00Z`)
  if (lang === 'ky') return `${d.getUTCDate()}-${KY_MONTHS[d.getUTCMonth()]}`
  return new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'long' }).format(d)
}

/**
 * Оценка приёма по ссылке из WhatsApp (V222 бэкенда): /r/<секрет> — для пациентов без Telegram. Логика — как у
 * бота: 4–5 ⭐ — большие кнопки «Оставить отзыв в 2ГИС» и «Google» и «Напишите пару слов (необязательно)»; 1–3 ⭐ —
 * «Что было не так?» (текст уходит врачу и руководителю в карточку приёма), а под полем мелко и спокойно — «Можно также оставить отзыв
 * в 2ГИС / Google». Ссылку на публичный отзыв видят при любой оценке: звать только довольных (review gating)
 * запрещает Google; бонусов за отзыв нет. Ссылки 2ГИС/Google сервер отдаёт после оценки, если они есть в «О клинике».
 * Под полем — галочка «Можно показать отзыв на странице клиники в Tish» (V281, по умолчанию выключена): без неё текст
 * видит только клиника. Имени пациента на странице нет — клиника, врач и дата.
 * Открыть ссылку — ничего не тратит: оценку ставит только нажатие на звезду.
 * Клиника разрешила менять оценку (V314, 7 или 30 дней) и оценили по этой ссылке — сервер отдаёт changeUntil: под оценкой
 * «Изменить оценку» и «можно до …»; нажали — снова пять звёзд, текущая отмечена. Окно закрылось — сервер ответит 409.
 */
export function ReviewPage() {
  const token = reviewToken()
  const [lang, setLang] = useSiteLang()
  const t = linkTranslator(lang)
  const [page, setPage] = useState<Page | null>(null)
  const [state, setState] = useState<'loading' | 'ok' | 'gone' | 'offline'>(token ? 'loading' : 'gone')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [text, setText] = useState('')
  // Согласие на публикацию — по умолчанию нет: без галочки текст видит только клиника
  const [published, setPublished] = useState(false)
  // «Изменить оценку» (V314): снова звёзды вместо благодарности
  const [changing, setChanging] = useState(false)
  const [changed, setChanged] = useState(false)
  const more = MORE[lang]

  useEffect(() => {
    if (!token) return
    void getJson<Page>(`/web/review/${token}`).then(({ status, data }) => {
      setPage(data)
      setState(data ? 'ok' : status === 0 ? 'offline' : 'gone')
    })
  }, [token])

  const send = async (path: string, body: unknown) => {
    setBusy(true)
    setError(null)
    const { status, data, problem } = await postJson<Page>(`/web/review/${token}${path}`, body)
    setBusy(false)
    if (data) {
      if (changing) setChanged(true)
      setChanging(false)
      return setPage(data)
    }
    setChanging(false)
    if (status === 404) return setState('gone')
    if (status === 409 && problem?.code === 'already-rated') {
      setError(t('reviewAlready'))
      const fresh = await getJson<Page>(`/web/review/${token}`)
      if (fresh.data) setPage(fresh.data)
      return
    }
    setError(status === 422 ? t('reviewEmpty') : status === 0 ? t('noConnection') : problem?.detail ?? t('noConnection'))
  }

  return (
    <main className="site-page review-page">
      <div className="lang-switch" role="group" aria-label="Тил / Язык">
        <button type="button" aria-pressed={lang === 'ru'} onClick={() => setLang('ru')}>Русский</button>
        <button type="button" aria-pressed={lang === 'ky'} onClick={() => setLang('ky')}>Кыргызча</button>
      </div>
      {state === 'loading' && <p className="hint">…</p>}
      {state === 'gone' && <p role="alert">{t('reviewGone')}</p>}
      {state === 'offline' && <p role="alert">{t('noConnection')}</p>}
      {state === 'ok' && page && (
        <>
          <header className="review-head">
            <p className="review-clinic">{page.clinicName}</p>
            <p className="hint">{t(page.doctorName ? 'reviewWhen' : 'reviewWhenNoDoctor', {
              date: `${dayLong(lang, dateOf(page.startAt))}, ${timeOf(page.startAt)}`, doctor: page.doctorName ?? '',
            })}</p>
          </header>
          {page.rating == null || changing ? (
            <section className="review-ask" aria-labelledby="review-title">
              <h1 id="review-title">{changing ? more.changeTitle : t('reviewTitle')}</h1>
              <p>{changing ? more.changeAsk : t('reviewAsk')}</p>
              <div className="review-stars" role="group" aria-label={changing ? more.changeTitle : t('reviewTitle')}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" disabled={busy} aria-label={t('reviewStar', { n })}
                    aria-pressed={changing ? page.rating === n : undefined} onClick={() => void send('', { rating: n })}>
                    <span aria-hidden="true">★</span><span className="review-star-n">{n}</span>
                  </button>
                ))}
              </div>
              {changing && <button type="button" className="btn" disabled={busy} onClick={() => setChanging(false)}>{more.changeCancel}</button>}
            </section>
          ) : (
            <section className="review-done" aria-live="polite">
              <p className="review-given" aria-label={t('reviewStar', { n: page.rating })}>
                {'★'.repeat(page.rating)}<span className="review-off">{'★'.repeat(5 - page.rating)}</span>
              </p>
              <h1>{changed ? more.changed : t('reviewThanks')}</h1>
              {page.changeUntil && (
                <p className="review-change hint">
                  {more.changeUntil.replace('{date}', dayMonth(lang, dateOf(page.changeUntil)))}{' '}
                  <button type="button" className="btn small" onClick={() => { setError(null); setChanging(true) }}>{more.change}</button>
                </p>
              )}
              {page.rating >= 4 && <p>{t('reviewGood')}</p>}
              {page.rating >= 4 && (page.mapUrl || page.googleUrl) && (
                <div className="review-public">
                  <p>{t('review2gisAsk')}</p>
                  {page.mapUrl && <a className="btn primary review-2gis" href={page.mapUrl} target="_blank" rel="noopener noreferrer">{t('review2gisButton')}</a>}
                  {page.googleUrl && <a className="btn review-google" href={page.googleUrl} target="_blank" rel="noopener noreferrer">{t('reviewGoogleButton')}</a>}
                </div>
              )}
              {page.rating <= 3 && !page.commented && <p>{t('reviewBad')}</p>}
              {page.canComment && (
                <form className="review-comment-form" onSubmit={(e) => { e.preventDefault(); void send('/comment', { text, published }) }}>
                  <label className="field"><span>{page.rating >= 4 ? more.good : t('reviewWhat')}</span>
                    <textarea rows={4} maxLength={1000} value={text} onChange={(e) => { setError(null); setText(e.target.value) }} /></label>
                  <p className="hint small">{page.rating >= 4 ? more.goodHint : t('reviewWhatHint')}</p>
                  <label className="check review-publish">
                    <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} />
                    <span>{more.publish}<span className="hint small"> {more.publishHint}</span></span>
                  </label>
                  <button type="submit" className="btn primary" disabled={busy || !text.trim()}>{t('reviewSend')}</button>
                </form>
              )}
              {page.commented && <p className="tone-ok" role="status">{page.rating >= 4 ? more.saved : t('reviewSaved')} {page.published ? more.published : more.private}</p>}
              {page.rating <= 3 && (page.mapUrl || page.googleUrl) && (
                <p className="review-also hint small">
                  {t('reviewAlsoPublic')}{' '}
                  {page.mapUrl && <a href={page.mapUrl} target="_blank" rel="noopener noreferrer">{t('reviewAlso2gis')}</a>}
                  {page.mapUrl && page.googleUrl && ' · '}
                  {page.googleUrl && <a href={page.googleUrl} target="_blank" rel="noopener noreferrer">{t('reviewAlsoGoogle')}</a>}
                </p>
              )}
            </section>
          )}
          {error && <p className="error" role="alert">{error}</p>}
        </>
      )}
    </main>
  )
}
