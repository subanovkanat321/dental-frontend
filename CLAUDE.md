# dental-frontend — инструкции для Claude

Весь фронтенд приложения записи к стоматологу (Tish), с корня домена `/`: CRM сотрудников (разделы:
расписание, пациенты, касса, склад и «Настройки» — шестерёнка с пунктами, `src/settings`)
(компьютер и Telegram), «Платформа», самозапись пациента (`src/patient`, ru/ky) и страницы сайта
(`site/*.html` + `src/site`). Старый фронт бэкенда (`static/js`) заменён (ADR 0002 бэкенда). Бэкенд — репозиторий
`subanovkanat321/dental` (Spring Boot, REST `/api`), решение — его `docs/adr/0001-web-crm.md`.
Владелец — Java-разработчик, учится фронтенду; код пишет Claude, объясняя решения. Общение на русском.

Черновик новой задачи «на разбор» (или перед крупной фичей) — сначала скилл `task-review`
(`.claude/skills/task-review/SKILL.md`, копия из бэкенда `dental`): сверка требований с кодом.
Экран новый или переделан — скилл `screen-polish` (проверка касанием и на всех размерах, `tools/screen-check`);
функция готова — скилл `feature-done` (руководство, поиск, сайт, политика).

**О каждом новом, переименованном или убранном должны знать руководство, поиск и Альтрон** (владелец, 2027-01-01). До коммита
в main и перед выпуском — `npm run feature:check` (`tools/feature-check`; бэкенд рядом, в `../dental`). Сторож
`src/help/known.test.ts` не пропустит экран меню, которого нет в руководстве (`src/site/guide/content.ts`), в словах поиска
(`src/search/synonyms.ts`) или в базе знаний бэкенда (то же — разделы приложения пациента и страницы кабинета лаборатории); `guide.md` для Альтрона (руководство + карта меню) пишет `npm run guide:export`.

**В начале сессии прочитать `docs/CURRENT.md` в репозитории бэкенда `dental`** — где остановились, что на паузе,
решения владельца; в конце сессии — обновить его там же.

## Команды

- `npm ci`, `npm run dev` (http://localhost:5173/, нужен бэкенд на :8080 в профиле `local` — тогда
  вход сам, через `/dev/init-data`; README, «Вход на ноутбуке»), `npm test`, `npm run lint`,
  `npm run typecheck`, `npm run build`.
- `npm run api:sync` — контракт из `../dental/docs/api/openapi.json` → `api/openapi.json` и `src/api/schema.d.ts`.
- `npm run guide:export` — руководство и карта меню → `../dental/src/main/resources/support/guide.md` (читает Альтрон);
  `npm run feature:check` — знают ли о новом руководство, поиск и Альтрон (сторожи + проверка по изменениям к `origin/main`).

## Правила

- Запросы — только через `src/api/client.ts` (`api`, `unwrap`): он ставит заголовок `X-Dental-Web`
  (защита от CSRF у сайта) и превращает ошибки Problem Details в `ApiError`.
- Типы ответов не писать руками: `Schemas['...']` из сгенерированного `schema.d.ts`. Поменялся API —
  `npm run api:sync` в том же PR, что и код под него.
- Цену, сумму, наличие и права проверяет сервер; фронт — только показывает.
- Время в API — UTC; показываем по Бишкеку (`src/lib/time.ts`). Деньги — целые сомы.
- Персональные данные пациентов (имя, телефон, медданные) не писать в консоль, URL и localStorage.
  В скриншотах, тестах и роликах — только вымышленные пациенты: в проде настоящие.
- Эмодзи 👁 (глаз) не использовать нигде — ни в интерфейсе, ни в новостях, ни в текстах (решение владельца 2026-12-06).
- Тесты — Vitest + Testing Library + MSW (`src/test/server.ts`), ответы типизировать схемами контракта.

## Design System
Read DESIGN.md before visual or UI work: it defines the fonts, colors, spacing, and
aesthetic direction. Ask the user before departing from it. When reviewing or QA-ing
UI, flag code that doesn't match DESIGN.md.

## Skill routing

When the user's request matches an available skill, invoke it via the Skill tool. Route only to skills in the session's available-skills list; answer directly for quick questions or small scoped edits.

Key routing rules:
- Product ideas/brainstorming → invoke /office-hours
- Strategy/scope → invoke /plan-ceo-review
- Architecture → invoke /plan-eng-review
- Design system/plan review → invoke /design-consultation or /plan-design-review
- Full review pipeline → invoke /autoplan
- Bugs/errors → invoke /investigate
- QA/testing site behavior → invoke /qa or /qa-only
- Code review/diff check → invoke /review
- Visual polish → invoke /design-review
- Ship/deploy/PR → invoke /ship or /land-and-deploy
- Save progress → invoke /context-save
- Resume context → invoke /context-restore
- Author a backlog-ready spec/issue → invoke /spec
