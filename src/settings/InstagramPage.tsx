import { useState } from 'react'

import type { Schemas } from '../api/client'
import { instagramTexts } from './instagram'
import { SubHeader } from './SubHeader'
import './instagram.css'

type Me = Schemas['BookingViewsMe']

/**
 * «Настройки → Привлечение пациентов → Instagram» (бэклог «Instagram Direct», шаг 0): пациенты пишут клинике в Директ —
 * пусть сразу получают ссылку записи. API Instagram не нужен: готовые тексты (ссылка, приветствие, 4 частых вопроса,
 * строка в шапку) копируются одной кнопкой, рядом — куда их вставить в приложении Instagram. Ссылка — с меткой
 * ?from=instagram: записи из Instagram видны в «Аналитика → Пациенты от Tish» строкой «📱 Instagram».
 */
export function InstagramPage({ me, onBack }: { me: Me; onBack: () => void }) {
  const code = me.clinic?.code
  const [copied, setCopied] = useState<{ key: string; ok: boolean } | null>(null)
  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied({ key, ok: true })
    } catch {
      setCopied({ key, ok: false })
    }
  }
  /** Кнопка «Скопировать» и под ней — получилось или нет (на месте, без всплывашек). */
  const copyButton = (id: string, text: string, label: string, primary = false) => <>
    <div className="actions">
      <button type="button" className={`btn small${primary ? ' primary' : ''}`} aria-label={`Скопировать: ${label}`} onClick={() => void copy(id, text)}>Скопировать</button>
    </div>
    {copied?.key === id && (copied.ok
      ? <p className="tone-ok small" role="status">Скопировано — вставьте в Instagram</p>
      : <p className="hint small" role="status">Скопировать не получилось — выделите текст и скопируйте вручную</p>)}
  </>

  if (!code) {
    return (
      <section className="schedule-main ig-memo">
        <SubHeader title="Instagram: Директ и ссылка" onBack={onBack} />
        <section className="card-block"><p className="error">У клиники ещё нет страницы записи — заполните «Клиника → О клинике».</p></section>
      </section>
    )
  }
  const t = instagramTexts(window.location.origin, code, me.clinic)

  return (
    <section className="schedule-main ig-memo">
      <SubHeader title="Instagram: Директ и ссылка" onBack={onBack} />
      <section className="card-block">
        <p className="hint">Пациенты пишут в Директ — пусть сразу получают ссылку и записываются сами, даже ночью. Настройте один раз в приложении
          Instagram: тексты ниже уже с вашей ссылкой, нажмите «Скопировать» и вставьте.</p>
        <div className="booking-link">
          <b>Ссылка на запись</b>
          <a href={t.link} target="_blank" rel="noopener noreferrer">{t.link}</a>
          {copyButton('link', t.link, 'ссылка на запись', true)}
        </div>
        <p className="hint small">Записи по этой ссылке — строкой «📱 Instagram» в «Аналитика → Пациенты от Tish».</p>
      </section>

      <section className="card-block" aria-labelledby="ig-profile">
        <h2 id="ig-profile">1. Ссылка в профиле</h2>
        <ol className="ig-steps">
          <li>Профиль → «Редактировать профиль» → «Ссылки» → «Добавить внешнюю ссылку»: вставьте ссылку, название — «Запись онлайн».</li>
          <li>Там же «Биография»: вставьте строку ниже.</li>
          <li>В сторис — стикер «Ссылка» с той же ссылкой; сохраните сторис в «Актуальное».</li>
        </ol>
        <p className="ig-text">{t.bio}</p>
        {copyButton('bio', t.bio, 'строка для шапки профиля')}
      </section>

      <section className="card-block" aria-labelledby="ig-greeting">
        <h2 id="ig-greeting">2. Приветствие в Директ</h2>
        <ol className="ig-steps">
          <li>Профиль → «Профессиональная панель» → «Инструменты для бизнеса» (или ☰ → «Инструменты для бизнеса»).</li>
          <li>«Автоматические ответы» → «Приветственное сообщение»: вставьте текст и включите.</li>
          <li>Нет такого пункта — Meta Business Suite → «Входящие» → «Автоматизации» → «Мгновенный ответ».</li>
        </ol>
        <p className="ig-text">{t.greeting}</p>
        {copyButton('greeting', t.greeting, 'приветствие')}
      </section>

      <section className="card-block" aria-labelledby="ig-faq">
        <h2 id="ig-faq">3. Частые вопросы</h2>
        <ol className="ig-steps">
          <li>«Инструменты для бизнеса» → «Часто задаваемые вопросы» → включите.</li>
          <li>«Добавить вопрос»: вставьте вопрос и ответ — так все четыре. Пациент увидит их кнопками, когда откроет чат, и получит ответ сразу.</li>
        </ol>
        <ul className="ig-faq">
          {t.faq.map((f, i) => (
            <li key={f.q}>
              <div className="ig-q"><b>{f.q}</b>
                <button type="button" className="btn small ghost" aria-label={`Скопировать вопрос: ${f.q}`} onClick={() => void copy(`q${i}`, f.q)}>Скопировать вопрос</button></div>
              {copied?.key === `q${i}` && <p className={copied.ok ? 'tone-ok small' : 'hint small'} role="status">{copied.ok ? 'Вопрос скопирован' : 'Скопировать не получилось — выделите текст вручную'}</p>}
              <p className="ig-text">{f.a}</p>
              {copyButton(`a${i}`, f.a, `ответ на «${f.q}»`)}
            </li>
          ))}
        </ul>
      </section>

      <section className="card-block" aria-labelledby="ig-saved">
        <h2 id="ig-saved">4. Быстрые ответы администратору</h2>
        <p className="hint">«Инструменты для бизнеса» → «Сохранённые ответы» → «＋»: ярлык, например «запись», и текст «Записаться» выше. В чате наберите
          ярлык — текст подставится сам.</p>
      </section>

      <section className="card-block">
        <p className="hint small">Названия пунктов зависят от версии Instagram. Нужен профессиональный аккаунт: «Настройки» → «Тип аккаунта и
          инструменты» → «Переключиться на профессиональный аккаунт». Не нашли пункт — поищите в настройках Instagram слово «ответ».</p>
        <p className="hint small">В переписке не ставьте диагноз и не обещайте результат лечения — приглашайте на осмотр. Анализы и снимки пациентов в
          Директ не просите.</p>
      </section>
    </section>
  )
}
