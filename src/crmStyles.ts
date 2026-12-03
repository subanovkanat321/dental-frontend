/**
 * Стили CRM — отдельным куском, только с CRM (App.tsx: вход сотрудника, оболочка CRM, приглашение,
 * регистрация клиники, демо, атлас). Пациент (Mini App, «Мой кабинет») и главная tish.kg их не скачивают:
 * им хватает общей части — crm-shared.css в main.tsx (генерирует scripts/crm-shared.mjs).
 *
 * Порядок как раньше в main.tsx: crm.css, затем оформление v2 (docs/ui-v2.md: правила под классом .ui-v2
 * на <html>; с 2026-11-25 по умолчанию, ?ui=v1 — старый вид). Грузится раньше кода раздела, поэтому
 * собственные .css компонентов (timeinput.css…) по-прежнему идут после общих.
 */
import './crm.css'
import './ui-v2.css'
import './ui-v2-schedule.css'
import './ui-v2-lists.css'
import './ui-v2-forms.css'
