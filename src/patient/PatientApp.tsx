import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'

import { api } from '../api/client'
import { LineIcon } from '../layout/LineIcon'
import { OfflineNotice } from '../layout/OfflineNotice'
import { Festive } from '../lib/Festive'
import { telegram } from '../lib/telegram'
import { planWaits } from './app/attention'
import { Bonuses } from './app/Bonuses'
import { Book } from './app/Book'
import { Clinic, Clinics, Doctors, Find, News, Opinion } from './app/Clinics'
import { usePapers, usePlans, useSmile } from './app/data'
import { Family } from './app/Family'
import { Home } from './app/Home'
import { bookingsOf, errorText, HOME, type Ctx, type Me } from './app/model'
import { Move } from './app/Move'
import { SECTIONS, sectionOf } from './app/nav'
import { Papers } from './app/Papers'
import { soonOf } from './app/people'
import { Plan } from './app/Plan'
import { Privacy } from './app/Privacy'
import { ProfileScreen } from './app/Profile'
import { SectionTiles, Shell, type Badges } from './app/Shell'
import { Treatment } from './app/Treatment'
import { PaPage } from './app/ui'
import { useScreens } from './app/useScreens'
import { Visit } from './app/Visit'
import { Visits } from './app/Visits'
import { BrushReminder } from './care/BrushReminder'
import { BrushScreen } from './care/BrushScreen'
import { TeethScreen } from './care/TeethScreen'
import { normalizeLang, translator, type Lang } from './i18n'
import { TicketScreen } from './TicketScreen'
import './patient.css'
import '../ui-v3-tokens.css'
import './patientV3.css'
import './app/app.css'

/**
 * Приложение пациента — одно для Telegram, сайта (/my и «Мой кабинет» /me) и программы на телефоне: главная с ближайшим приёмом,
 * приёмы, семья, лечение, оплаты и документы, бонусы, клиники, запись. Разделы и их вид — в app/, данные отбирает сервер.
 *
 * @param cabinet открыли «Мой кабинет» (ссылка /me из бота): первой — главная, даже если записей впереди нет
 */
export default function PatientApp({ me, cabinet = false }: { me: Me; cabinet?: boolean }) {
  const client = useQueryClient()
  const [lang, setLangState] = useState<Lang>(() => normalizeLang(me.lang || telegram()?.initDataUnsafe?.user?.language_code))
  const t = useMemo(() => translator(lang), [lang])
  const { screen, notice, go, up, instead, back } = useScreens(me, cabinet)
  const badges = useBadges(me)
  const saved = useRef(false)

  // Язык ещё не сохранён (первый вход) — сохраняем язык Telegram, чтобы бот писал так же
  useEffect(() => {
    if (me.lang || saved.current) return
    saved.current = true
    void api.PUT('/api/patient/language', { body: { lang } }).catch(() => {})
  }, [me.lang, lang])
  const clinic = me.clinic?.brandName || me.clinic?.name || 'Tish'
  const section = SECTIONS.find((s) => s.key === sectionOf(screen))
  useEffect(() => {
    document.documentElement.lang = lang
    document.title = `${section ? t(section.label) : t(screen.name === 'book' ? 'paBook' : 'paMore')} — ${clinic}`
  }, [lang, t, section, screen.name, clinic])

  const ctx: Ctx = {
    me, t, lang, screen, go, up, instead, back,
    // Запись или клиника поменялись — свежие данные и главная вместо экрана, которого больше нет
    reload: (done, to = HOME) => {
      instead(to, done)
      void client.invalidateQueries({ queryKey: ['me'] })
      // Приёмы в других клиниках и история — оттуда же: без этого до 30 секунд видны старые
      void client.invalidateQueries({ queryKey: ['patient-smile'] })
    },
    onLang: (next) => {
      if (next === lang) return
      setLangState(next)
      // Не сохранилось — экран уже на новом языке, бот напишет на старом; при следующем входе повторим
      void api.PUT('/api/patient/language', { body: { lang: next } }).catch(() => {})
    },
  }
  return (
    <Shell ctx={ctx} badges={badges}>
      {/* Новогоднее оформление с 1.12 по 10.01 (lib/Festive); клиника может выключить в «О клинике» */}
      <Festive clinicOff={me.clinic?.festiveOff} />
      <OfflineNotice text={t('offline')} updatingText={t('updatingNotice')} />
      {notice && <p className="pa-banner is-ok" role="status"><LineIcon name="check" size={18} /><span>{notice}</span></p>}
      <Current ctx={ctx} badges={badges} />
    </Shell>
  )
}

/** Числа у разделов: приёмы впереди, планы, что ждут ответа, и долги (красным) — чтобы не заходить туда зря. */
function useBadges(me: Me): Badges {
  const smile = useSmile().data
  const plans = usePlans().data
  const debts = usePapers().data?.payments?.filter((p) => p.debtSom > 0).length ?? 0
  return {
    visits: { n: soonOf(me, smile).length },
    treatment: { n: (plans ?? []).filter((p) => planWaits(p)).length },
    papers: { n: debts, bad: true },
  }
}

/** Экран по адресу. key — у экранов со своим вводом: другой приём или другая услуга начинают с чистого листа. */
function Current({ ctx, badges }: { ctx: Ctx; badges: Badges }) {
  const { me, t, lang, screen } = ctx
  switch (screen.name) {
    case 'home': return <Home ctx={ctx} />
    case 'visits': return <Visits ctx={ctx} past={screen.past} who={screen.who} />
    case 'booking': return <Visit key={screen.id} ctx={ctx} id={screen.id} />
    case 'ticket':
    case 'reschedule': {
      const b = bookingsOf(me).find((x) => x.id === screen.id)
      if (!b) return <Visit ctx={ctx} id={screen.id} />
      if (screen.name === 'reschedule') return <Move key={b.id} ctx={ctx} b={b} />
      return <TicketScreen t={t} lang={lang} b={b} clinic={me.clinic} doctorName={(me.doctors ?? []).find((d) => d.id === b.doctorId)?.fullName ?? b.doctorName}
        onDone={() => ctx.up({ name: 'booking', id: b.id })} />
    }
    case 'family': return <Family ctx={ctx} add={screen.add} />
    case 'treatment': return <Treatment ctx={ctx} />
    case 'plan': return <Plan ctx={ctx} id={screen.id} />
    case 'teeth': return <TeethScreen t={t} lang={lang} onPlan={(id) => ctx.go({ name: 'plan', id })} onBook={() => ctx.go({ name: 'book' })} />
    case 'papers': return <Papers ctx={ctx} tab={screen.tab} />
    case 'bonuses': return <Bonuses key={screen.cardId ?? 'all'} ctx={ctx} cardId={screen.cardId} />
    case 'brush': return <BrushScreen t={t} lang={lang} reminder={<BrushReminder t={t} errorText={(e) => errorText(t, e, me.clinicContact)} />} />
    case 'clinics': return <Clinics ctx={ctx} />
    case 'clinic': return <Clinic ctx={ctx} />
    case 'doctors': return <Doctors ctx={ctx} />
    case 'find': return <Find ctx={ctx} />
    case 'opinion': return <Opinion ctx={ctx} />
    case 'news': return <News ctx={ctx} />
    case 'profile': return <ProfileScreen ctx={ctx} />
    case 'privacy': return <Privacy ctx={ctx} />
    case 'more': return <PaPage title={t('paMore')} sub={t('paTilesHint')}><SectionTiles ctx={ctx} badges={badges} /></PaPage>
    case 'book':
      // Клиника ещё не выбрана (пришли в бота без её ссылки) — сначала найти её: иначе записались бы не туда
      if (me.clinicChoices?.length) return <Find ctx={ctx} />
      return <Book key={JSON.stringify([screen.preset, screen.doctorId, screen.serviceId, screen.forName])} ctx={ctx}
        doctorId={screen.doctorId} serviceId={screen.serviceId} preset={screen.preset} forName={screen.forName} only={screen.only} />
  }
}
