# TickMark — how it works

TickMark is a personal productivity app: habits and streaks, goals, personal finance (expenses, income, budgets, recurring bills), shared trip expenses, SWOT analysis and targets, plus a voice assistant that understands spoken commands in English and Hinglish (mixed Hindi-English).

It is three deployed pieces and three outside services:

| Piece | Runs on | What it does |
|---|---|---|
| **Client** — React 18 + Vite + TypeScript PWA | Vercel | All screens. Talks to the server only through `/api/...` |
| **Server** — Node.js + Express + TypeScript | Render (free web service) | 129 REST endpoints: auth, validation, business logic |
| **Database** — MongoDB (Mongoose) | MongoDB Atlas | 23 collections, every document owned by one user |
| OpenRouter → `gpt-4o-mini` | external | The assistant's "brain": picks which app action to run |
| ElevenLabs | external | Speech-to-text (Scribe) and the spoken reply (voice "George") |
| SMTP (Gmail) | external | Password-reset and trip-invite emails (optional) |

---

## 1. System architecture

```mermaid
flowchart LR
  subgraph Device["Phone / laptop browser"]
    UI["React PWA<br/>TanStack Query cache · Zustand"]
  end

  subgraph Vercel
    Static["Static app files<br/>(index.html, JS, icons)"]
    Rewrite["Rewrite /api/* → Render"]
  end

  subgraph Render["Render — Express API"]
    MW["helmet · CORS · rate limits · JSON"]
    Auth["authenticate (JWT)"]
    Route["route → controller"]
    Val["zod validator<br/>(allow-listed fields)"]
    Svc["service<br/>(business logic, owner-scoped queries)"]
    KA["keep-awake: GET /health every 10 min"]
  end

  DB[("MongoDB Atlas<br/>23 collections")]
  LLM["OpenRouter<br/>gpt-4o-mini"]
  EL["ElevenLabs<br/>STT + TTS"]
  Mail["SMTP"]

  UI -- "loads app" --> Static
  UI -- "HTTPS /api/... + Bearer JWT" --> Rewrite --> MW --> Auth --> Route --> Val --> Svc
  Svc -- "Mongoose queries" --> DB
  Svc -- "tool-calling chat" --> LLM
  Svc -- "audio in / audio out" --> EL
  Svc -- "invite & reset emails" --> Mail
  KA -. "self ping via public URL" .-> MW
```

**Server layering** (every section follows it — see README "Server Code Conventions"):
`routes/` map URLs → `controllers/` (thin, `asyncHandler`) → `validators/` (zod: drops unknown fields, 400 on bad input) → `services/` (logic + database, every query scoped to the signed-in user) → `models/` (Mongoose schemas, `userId` immutable).

---

## 2. One request, end to end — "add a ₹250 expense"

```mermaid
sequenceDiagram
  autonumber
  participant U as User
  participant C as React app
  participant V as Vercel
  participant S as Express (Render)
  participant D as MongoDB Atlas
  U->>C: fills "Add expense" form, taps Save
  C->>V: POST /api/finance/expenses {amount, date, categoryId, …}<br/>Authorization: Bearer <JWT>
  V->>S: rewrite to tick-marker.onrender.com/api/finance/expenses
  S->>S: helmet, CORS, rate limit (500 / 15 min)
  S->>S: authenticate: verify JWT → userId, timezone
  S->>S: validate (zod): amount > 0, ids well-formed, unknown fields dropped
  S->>D: category, tags, payment method all belong to this user?
  S->>D: insert into expenses
  S->>D: unusual-spending check · budget thresholds crossed?
  S-->>C: 201 {expense, unusualWarning, budgetAlerts}
  C->>C: invalidate finance queries → Overview, Budget, Calendar refetch
  C-->>U: toast "Expense added" (+ budget alert if a limit was crossed)
```

If the server is waking up (Render free tier), any request still pending after 5 s shows *"Connecting to the server…"*; failed loads show a Retry card instead of an empty page.

---

## 3. Voice command — "200 rupees chai pe kharch kiya"

```mermaid
sequenceDiagram
  autonumber
  participant U as User
  participant C as React app
  participant S as Express /api/assistant
  participant E as ElevenLabs
  participant L as gpt-4o-mini (OpenRouter)
  participant D as MongoDB
  U->>C: taps mic and speaks
  C->>C: MediaRecorder; stops after 1.5 s of silence
  C->>S: POST /transcribe (audio/webm)
  S->>E: speech-to-text (Scribe)
  E-->>S: "200 rupees chai pe kharch kiya"
  S-->>C: {text}
  C->>S: POST /command {text, history}
  S->>D: load the user's habit and category names
  S->>L: system prompt + 5 tools (enums = user's real names)
  L-->>S: tool call add_expense(amount 200, category "Food", "chai")
  S->>D: ExpenseService.createExpense (same checks as the app)
  S->>L: tool result
  L-->>S: "Done. Added ₹200 under Food for chai."
  S->>E: text-to-speech (voice "George")
  S-->>C: {reply, actions, audio}
  C-->>U: plays the reply, shows "✓ ₹200 · Food", refreshes data
```

- **Tools the model can call:** `log_habit`, `create_habit`, `list_today`, `add_expense`, `spending_summary`. Up to 4 tool rounds per command.
- **Reply rules:** "Done …" when carried out · "Sorry, I didn't catch that. Could you please repeat?" when not understood · one short question when a detail is missing (then the follow-up answer completes it, using the conversation history).
- **Guard rails:** the model only chooses actions; the server runs them through the normal services (ownership checks, validation). ~60 spoken commands per user per hour. Keys stay on the server. If speech fails the text reply still shows; if the server has no keys the mic button is hidden.

---

## 4. Shared trips

```mermaid
flowchart LR
  O["Owner"] -- "Members → invite link<br/>or exact email" --> I["Invite"]
  I -- "Join / Decline<br/>(claim a 'Paid by' name)" --> M["Member"]
  M -- "adds entries<br/>(tagged 'Added by')" --> T[("Trip: entries, budget, balances")]
  O -- "edits anything, removes people" --> T
```

Access is "owner or member" on every trip endpoint (404 for anyone else). Members change only their own entries. Email invites never reveal whether an address has an account; nobody can list or search users.

---

## 5. API map (129 endpoints + `GET /health`)

| Base path | Endpoints | Covers |
|---|---|---|
| `/api/auth` | 7 | register, login, forgot/reset password, me, delete account |
| `/api/habits` | 8 | habits CRUD, pause/resume, reorder |
| `/api/completions` | 5 | daily check-ins, day view |
| `/api/goals` | 8 | goals, trackers (link/unlink), progress sync |
| `/api/finance` | 45 | expenses, income, refunds, budgets, categories, tags, payment methods, recurring bills, analytics, calendar, export, undo (restore) |
| `/api/trips` | 26 | trips, people, categories, entries, members, invite link/email, join |
| `/api/analytics` | 6 | habit dashboard, streaks, heatmap, insights, weekly review |
| `/api/swot` | 10 | SWOT analyses and items |
| `/api/tasks` | 5 | tasks (linked to SWOT items / targets) |
| `/api/targets` | 4 | weekly / monthly / yearly targets |
| `/api/data` | 2 | full JSON / CSV export, import |
| `/api/assistant` | 3 | status, transcribe, command |

---

## 6. Database (MongoDB Atlas, via Mongoose)

Every collection except `users` has a `userId` (immutable) and every query filters on it. Day-level dates are stored as UTC midnight of the user's local date.

```mermaid
erDiagram
  USER ||--o{ HABIT : owns
  HABIT ||--o{ HABIT_COMPLETION : "one per day"
  USER ||--o{ GOAL : owns
  GOAL ||--o{ HABIT : "trackers (goalId)"
  USER ||--o{ EXPENSE : owns
  USER ||--o{ INCOME : owns
  EXPENSE }o--|| EXPENSE_CATEGORY : categoryId
  INCOME }o--|| EXPENSE_CATEGORY : categoryId
  EXPENSE }o--o{ EXPENSE_TAG : tagIds
  EXPENSE }o--o| PAYMENT_METHOD : paymentMethodId
  RECURRING_TRANSACTION ||--o{ EXPENSE : "recurringId"
  USER ||--o{ BUDGET : "one per month"
  USER ||--|| FINANCIAL_SETTINGS : has
  USER ||--o{ TRIP : owns
  TRIP ||--o{ TRIP_MEMBER : "shared with"
  TRIP ||--o{ TRIP_INVITE : "pending by email"
  TRIP ||--o{ TRIP_PARTICIPANT : "Paid-by people"
  TRIP ||--o{ TRIP_CATEGORY : has
  TRIP ||--o{ TRIP_EXPENSE : entries
  TRIP_EXPENSE }o--|| TRIP_PARTICIPANT : paidBy
  TRIP_EXPENSE |o--o| EXPENSE : "mirrored to author's finance"
  USER ||--o{ SWOT_ANALYSIS : owns
  SWOT_ANALYSIS ||--o{ SWOT_ITEM : items
  SWOT_ITEM |o--o| TASK : taskId
  TARGET }o--o{ TASK : linkedTaskIds
```

| Collection | Key fields | Indexes |
|---|---|---|
| `users` | name, email (unique), passwordHash (bcrypt), timezone, theme, onboardingCompleted, xp, level, resetPasswordToken (sha256) | email ✱ |
| `habits` | name, type (binary/quantity/count/duration/avoidance), target, unit, schedule {frequency, days, timesPerWeek, everyXDays}, reminder, status, pausePeriods[], startDate, goalId, showOnDashboard, order | userId+status |
| `habitcompletions` | habitId, date, status (completed/partial/missed/skipped), value, note | habitId+date ✱ |
| `goals` | title, targetValue, currentValue, baseValue, unit, deadline, status, habitId, trackerIds[] | userId |
| `expenses` | amount, date, categoryId, tagIds[], paymentMethodId, status, isRefund, refundForExpenseId, recurringId, deletedAt (soft delete) | userId+date, userId+categoryId+date |
| `incomes` | amount, date, categoryId, status, recurringId, deletedAt | userId+date |
| `expensecategories` | name, icon, color, type (expense/income), status (active/archived), isDefault | userId+type+status |
| `expensetags` | name, color, usageCount | userId+name ✱ |
| `paymentmethods` | name, icon, isDefault, isActive | userId+isActive |
| `budgets` | year, month, overall, categoryBudgets[{categoryId, amount}], carryForward | userId+year+month ✱ |
| `financialsettings` | openingBalance, currency, lowBalanceThreshold, budgetAlertThresholds[] | userId ✱ |
| `recurringtransactions` | type, amount, categoryId, frequency, startDate, nextDueDate, isActive | userId+isActive+nextDueDate |
| `trips` | name, destination, dates, budget, currency, status, inviteCode (secret link) | inviteCode ✱ |
| `tripmembers` | tripId, userId, joinedVia (link/email) | tripId+userId ✱ |
| `tripinvites` | tripId, email, invitedBy | tripId+email ✱ |
| `tripparticipants` | tripId, name, userId (when linked to an account) | tripId |
| `tripcategories` | tripId, name, icon, color, budget | tripId |
| `tripexpenses` | tripId, userId (added by), categoryId, amount, date, paidBy, includeInMainFinance, mainFinanceTransactionId | tripId, date |
| `swotanalyses` | name, category, dates, status | userId |
| `swotitems` | swotId, quadrant, impact, urgency, priority, priorityScore, status, taskId, history[] | swotId, quadrant |
| `tasks` | title, status, dueDate, swotId, swotItemId | userId |
| `targets` | title, priority, status, progress/progressMax, assignedType (weekly/monthly/yearly), linkedTaskIds[] | userId, weekStart, month |
| `journalentries` | date, mood, energy, note — defined but not used by the app yet | userId+date ✱ |

✱ = unique index

---

## 7. Security and reliability

- **Auth:** bcrypt password hashes, JWT (7 days) carrying userId + timezone; a fresh token is issued when the timezone changes. A token for a deleted account gets 401 and the app signs out.
- **Data isolation:** `userId` is immutable on every model; validators allow-list fields; ids sent by clients (categories, tags, goals, trip people) are checked for ownership.
- **Abuse limits:** 500 requests / 15 min per IP, 20 / 15 min on login and password reset, ~60 voice commands / hour per user.
- **Correctness:** recurring bills are claimed atomically (a double tap can't record twice); streaks use the user's timezone; "today" never uses the server clock.
- **Production safety:** never falls back to an in-memory database on Render; reset links and stack traces only in local dev; secrets only in server environment variables.
- **Availability:** keep-awake self-ping stops Render's free tier from sleeping; client shows "Connecting…" on slow starts and Retry cards on failures.

## 8. Tech stack

React 18 · TypeScript · Vite · Tailwind CSS · TanStack Query · Zustand · React Router · Recharts · Framer Motion · vite-plugin-pwa — Node.js · Express · Mongoose · zod · JWT · bcrypt · helmet · express-rate-limit · nodemailer — MongoDB Atlas · Vercel · Render — OpenRouter (gpt-4o-mini) · ElevenLabs (Scribe STT, TTS).
