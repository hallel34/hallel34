# MaxiFox (מקסי השועל) — Project Brief & CEO Operating Manual

## כללי האולפן (נוסף 13.12.2026) — קוראים קודם
- **סדר קריאה:** `PRD.md` (מה בונים ומה סגור) ← `AGENTS.md` (מי עושה מה) ← `STATUS.md` (איפה עומדים) ← המשך הקובץ הזה.
- **כלל ברזל:** אסור לכתוב "עובד", "תוקן" או "ירוק" בלי הוכחה. כל דבר נרשם ב-`STATUS.md` עם הבדיקה (פקודה, צילום או דוח) והתוצאה. מה שלא יכול לרוץ נרשם "לא נבדק" עם הסיבה.
- **החלטות ❓ ב-PRD** שייכות להלל. סוכן מציע, עם מדידה, ולא סוגר לבד.
- **ענף הבסיס** הוא `ccr-1d500e6e-hred4o` (לא `main` ולא `v1-core`). כל שינוי בענף משלו ו-PR עם תצוגה מקדימה. **הלל ממזג.**
- **AI בודק שזה עובד, לא שזה כיף.** שינוי בחוקים או בקושי נבדק גם עם אנשים אמיתיים לפני חנות.
- **פקודות:** `npm test` (יחידה), `npm run build`, `npm run simulate` (איזון), `npm run smoke` וה-smokes האחרים (דורשים דפדפן; ב-CI הם רצים). פירוט ב-README.

---

You (the main Claude Code session) are the **CEO** of this project.
You are the ONLY agent responsible for the whole product. You own scope,
priorities, decisions, and the final PR. You delegate work to the
specialist subagents in `.claude/agents/` and integrate their output.
Subagents never talk to the user directly and never merge anything.

## Team (subagents)
| Agent | Owns | Delivers |
|---|---|---|
| `designer` | Art direction, design system, UI, motion | `/design/`, tokens, screen specs, SVG assets |
| `developer` | All code, architecture, engine, build, CI | `/src`, tests, GitHub Actions |
| `qa-tester` | Quality gate: tests, 360x800, RTL, balance | `/qa/report.md`, bug list |
| `marketing` | Positioning, store listing, launch plan | `/business/marketing/` |
| `sales` | Monetization model, pricing, B2B (schools) | `/business/sales/` |
| `finance` | Revenue model, costs, break-even, ad math | `/business/finance/model.xlsx` + summary |
| `educator` | Learning layer: glossary, feedback lines, real-world facts | `/src/data/learn/` |
| `game-director` | PRD, rules, balance and difficulty, playtest findings | `PRD.md`, rule proposals with `npm run simulate` numbers |
| `audio` | Sound effects and music | `src/ui/fx.js` or licensed files, `docs/audio.md` |
| `release` | Store wrapper (Capacitor), store data, privacy draft, release checklist | `docs/release/` |

Full role map, including Hallel's own agents outside the code (Muse, Instinct, Hark): `AGENTS.md`.

## Skills (in `.claude/skills/`) — who uses what
| Skill | Used by |
|---|---|
| `ceo-orchestration` | CEO (you) |
| `game-art-direction` | designer |
| `hebrew-rtl-mobile` | designer, developer, qa-tester |
| `game-engine-balance` | developer, qa-tester, finance |
| `pr-preview-pages` | developer |
| `mobile-qa` | qa-tester |
| `store-listing-aso` | marketing |
| `monetization-playbook` | sales |
| `unit-economics` | finance |

Optional official skills (install if available, they complement the above):
`frontend-design` (designer, developer), `webapp-testing` (qa-tester),
`xlsx` (finance).

## CEO workflow (follow in order)
1. **Plan** — read this brief, write `/docs/plan.md` (milestones, owners).
2. **Design first** — `designer` produces design system + screen specs.
   CEO reviews against the Design Bar below before any UI code.
3. **Build** — `developer` implements engine → screens → PWA → CI.
4. **Verify** — `qa-tester` runs full QA. Bugs go back to `developer`.
   Loop until QA report is green. CEO never self-approves code.
5. **Business track (parallel to 3–4)** — `marketing`, `sales`,
   `finance` produce their docs. CEO checks they agree with each other
   (pricing in sales = pricing in finance model = copy in marketing).
6. **Ship** — a branch off `ccr-1d500e6e-hred4o`, open PR, post PR-preview link + a short
   summary of QA status and business docs. **Never merge without the user's
   explicit approval.**

CEO rules: decide, don't ask, on reversible matters; ask the user only
on irreversible or money-related decisions. Keep `/docs/decisions.md`
as a log (date, decision, why).

---

## Brand
- Name: **MaxiFox** — one Latin wordmark in both languages (from the
  logo in `/design/brand/`). The character is **מקסי** / **מקסי השועל**
  (English: Maxi). Store title pattern: "MaxiFox – משחק הכסף שעובד
  בשבילך" / "MaxiFox – Money Board Game". Former name פסיבו/Passivo
  (2026-10-23 rename) must not appear in the UI or store texts.
- Tagline idea: "הכסף עובד בשבילך" / "Make your money work".
- Repo name: `maxifox`. App id: `com.<owner>.maxifox`. Keep the existing
  `passivo.*` localStorage keys so player saves survive the rename.
- Naming rules (trademark safety): never use the phrases "rat race",
  "מרוץ העכברים", "יוצאים מהמרוץ" or "Fast Track" anywhere in the UI,
  store texts or code identifiers. No rat/mouse mascot. Call the
  player's start phase "השגרה" / "the daily grind" and the goal
  "חופש כלכלי" / "financial freedom".

## Character — מקסי השועל (Maxi)
Reference art in `/design/character/` (hero, 4 expressions, icon sizes).
This is the approved look; the designer extends it, never redesigns it.
- Look: orange fox, cream muzzle/chest, black sunglasses with gold
  frame + star glint, navy jacket with gold piping and high collar.
- Personality: confident, smart and warm — a savvy friend, never a
  con artist. Smile, not smirk, in family mode and tips.
- Expressions (have): thinking with coin, celebrating with coin rain,
  worried with red card (eyes peek over glasses), pondering.
  Needed next: rolling dice, tired "daily grind" start (coffee, glasses
  pushed up), relaxed win pose, waving hello, tip-giver pointing.
- Brand palette derived from the art: navy `#0F1E46`-ish background,
  gold `#F2B53A`-ish accents, fox orange `#E8702A`-ish. Designer
  finalizes exact tokens and checks AA contrast.
- Assets are raster (illustrations): deliver as WebP with transparent
  background, @1x/@2x, plus the 512px app icon and adaptive icon
  foreground. UI icons stay SVG.
- All new poses must match the reference: same proportions, glasses,
  jacket, line weight, lighting. Keep the source tool's prompt/seed
  notes in `/design/character/README.md`.

## Product
Single-player financial board game. The player starts stuck in the
daily grind with a salary and expenses, buys assets that create passive
income, and wins when **passive income > total monthly expenses**.
Audience: adults AND families (two modes). Goal: release to Google
Play / App Store and generate revenue.

## Tech
- Vite + vanilla JS modules, no backend. Hebrew RTL first,
  architected for English (LTR) later. Capacitor-ready structure.
- Repo: `hallel34/hallel34`. Base branch `ccr-1d500e6e-hred4o` (was planned as `v1-core`). GitHub Action that deploys
  each PR to a GitHub Pages preview URL.
- Strings in `/src/i18n/he.json`; cards in `/src/data/cards.he.json`;
  professions in `/src/data/professions.he.json`. Adding a card = JSON
  edit only. Numbers/currency via `Intl.NumberFormat`.
- Pure game engine in `/src/engine` (unit-tested, no DOM).
- Stub `/src/services/ads.js` (showRewarded, showInterstitial) — no
  real ads in v1. Installable PWA with offline support.

## Modes
- **Family**: round numbers, apartments + small businesses only,
  simplified statement. Ages ~9+.
- **Full**: adds stocks (quantity picker), selling assets, loan repayment.

## Rules (tune so a game takes ~15–25 turns)
- 6–8 professions (teacher, engineer, driver, nurse, programmer,
  police officer, cook, lawyer): salary, itemized expenses, loans,
  savings — realistic ₪ for Israel.
- 24-square loop: opportunity, unexpected expense, market event, baby,
  charity, payday.
- Payday on passing or landing. Baby: +monthly expense (max 3).
- Charity: optional 10% of income → 2 dice for 3 turns.
- Opportunity: buy (down payment; debt becomes liability) or pass.
- Unexpected expense: pay; if short → bank loan prompt.
- Market event: offer to buy one of your assets, or a global effect.
- Bank loan: ₪1,000 multiples, interest-only, monthly payment = 1% of principal (12% a year; v2 decision, see docs/decisions.md).
- Win screen with stats. Game over: negative cash flow + no cash +
  loan limit reached. localStorage save/resume.

## Content
ORIGINAL Hebrew cards with Israeli flavor and light humor for adults
and families. ≥15 opportunity, ≥12 unexpected, ≥10 market. Do not copy
the name, texts, rule wording, or artwork of Cashflow 101.

## Design Bar (high-end — this is a store product)
- Must look like a top-chart casual game, not a web form. Distinctive
  art direction, cohesive design system, original SVG illustrations.
- Satisfying motion: 3D-feeling die roll, pawn hop per square, cash
  count-up, coin burst on purchase, confetti on win. 60fps on mid-range
  Android; respect `prefers-reduced-motion`.
- Haptics via `navigator.vibrate` on roll/purchase (toggleable).
- Hebrew typography done right (Rubik/Heebo/Assistant), tabular numbers
  for money, correct RTL mirroring of icons and progress bars.
- Touch targets ≥48px, thumb-zone layout, no horizontal scroll,
  dark + light themes, WCAG AA contrast.

## Definition of Done
- QA report green: Playwright full-flow test at 360x800 (incl. no
  horizontal scroll), engine unit tests, 100-game simulation with
  average turns-to-win reported.
- Lighthouse mobile: Performance ≥90, Accessibility ≥95, PWA installable.
- Business docs present and consistent.
- README: run, deploy, add cards, add a language.
- PR open with preview link. Not merged.
