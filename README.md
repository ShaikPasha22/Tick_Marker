# TickMark 🎯

A production-ready, cross-platform comprehensive application for Habit Tracking, Personal Finance Management, Goals, and Journaling. 

## 📖 Table of Contents
- [Overview](#overview)
- [Architecture & Tech Stack](#architecture--tech-stack)
- [Project Structure](#project-structure)
- [Core Modules & Flow](#core-modules--flow)
- [Getting Started](#getting-started)
- [Environment Configuration](#environment-configuration)
- [Development Workflow](#development-workflow)

## Overview

TickMark is designed to be your all-in-one personal productivity and tracking dashboard. It combines several modules—Habits, Finance (Expenses, Income, Budgets, Trips), Goals, and Journaling—under one unified interface. 

The application utilizes a modern tech stack to provide a fast, responsive, and installable PWA experience on the frontend, backed by a robust REST API on the backend.

## Architecture & Tech Stack

TickMark follows a classic Client-Server architecture with a NoSQL database.

```mermaid
flowchart TB
    %% Styling Classes
    classDef client fill:#f0f9ff,stroke:#0369a1,stroke-width:2px,color:#0f172a
    classDef server fill:#fdf4ff,stroke:#a21caf,stroke-width:2px,color:#0f172a
    classDef db fill:#f0fdf4,stroke:#15803d,stroke-width:2px,color:#0f172a
    classDef external fill:#fefce8,stroke:#a16207,stroke-width:2px,color:#0f172a
    classDef ui fill:#e0f2fe,stroke:#0284c7,stroke-width:1px,color:#0f172a

    %% Client Architecture
    subgraph ClientLayer ["📱 Client Layer (React PWA)"]
        direction TB
        
        UI["React UI (Tailwind CSS)"]:::ui
        
        subgraph StateManagement ["State & Caching"]
            direction LR
            Zustand["Zustand (Global UI State)"]:::client
            ReactQuery["React Query (Server State Cache)"]:::client
        end
        
        subgraph CoreModules ["Feature Modules"]
            direction LR
            Habits["Habit Tracking"]:::client
            Finance["Finance & Budgets"]:::client
            Goals["Goals & Journaling"]:::client
            Dash["Analytics (Recharts)"]:::client
        end

        APIClient["Axios API Client"]:::client
        
        UI --> StateManagement
        UI --> CoreModules
        CoreModules --> ReactQuery
        ReactQuery --> APIClient
    end

    %% Network
    APIClient -- "REST API (JSON) + JWT\nHTTPS" --> ServerLayer

    %% Server Architecture
    subgraph ServerLayer ["⚙️ Server Layer (Node.js / Express)"]
        direction TB
        
        Router["Express Router"]:::server
        AuthMiddleware["JWT Auth & Validation Middleware"]:::server
        
        subgraph Controllers ["Controllers"]
            direction LR
            AuthController["Auth Controller"]:::server
            HabitController["Habit Controller"]:::server
            FinanceController["Finance Controller"]:::server
        end
        
        subgraph Services ["Business Logic Services"]
            direction LR
            AuthService["Auth Service"]:::server
            StreakEngine["Streak Engine"]:::server
            FinanceEngine["Aggregation & Stats"]:::server
        end
        
        Router --> AuthMiddleware
        AuthMiddleware --> Controllers
        Controllers --> Services
        Services --> Mongoose["Mongoose ODM"]:::server
    end

    %% Database & External
    subgraph DataLayer ["🗄️ Data Layer"]
        MongoDB[("MongoDB (Atlas/Local)")]:::db
    end
    
    subgraph External ["🌐 External Services"]
        direction LR
        OpenRouter["OpenRouter API (AI)"]:::external
        SMTP["SMTP (Email Notifications)"]:::external
    end

    Mongoose --> MongoDB
    Services -.-> OpenRouter
    Services -.-> SMTP
```

### Frontend (Client)
- **Framework:** React 18 + Vite (TypeScript)
- **Styling:** Tailwind CSS for utility-first, responsive, and dynamic (Light/Dark mode) styling.
- **State Management:** 
  - **Zustand** for global client-side state (e.g., UI toggles, theme, user session).
  - **TanStack Query (React Query)** for server-state management, caching, and data synchronization.
- **Charts:** Recharts for analytics and data visualization.
- **PWA:** `vite-plugin-pwa` + Workbox for offline capabilities and installability.
- **Routing:** React Router for client-side navigation.

### Backend (Server)
- **Runtime:** Node.js
- **Framework:** Express.js with TypeScript for strong typing and better developer experience.
- **Database:** MongoDB (using Mongoose for object modeling).
- **Authentication:** JWT (JSON Web Tokens) with bcrypt for password hashing.
- **Architecture Pattern:** Controller-Service-Model architecture ensuring separation of concerns.

## Project Structure

```text
tickmark/
├── client/                 # React frontend workspace
│   ├── src/
│   │   ├── api/            # Axios instances and API call definitions
│   │   ├── components/     # Reusable UI components
│   │   ├── pages/          # Page-level components (Dashboard, Finance, Habits, etc.)
│   │   ├── services/       # Client-side business logic
│   │   ├── store/          # Zustand store definitions
│   │   └── types/          # TypeScript interfaces and types
├── server/                 # Express backend workspace
│   ├── src/
│   │   ├── config/         # Environment and DB configuration
│   │   ├── controllers/    # Request handlers parsing inputs and returning responses
│   │   ├── middleware/     # Express middlewares (Auth, Error handling, Validation)
│   │   ├── models/         # Mongoose schemas (User, Habit, Expense, Goal, etc.)
│   │   ├── routes/         # API endpoint definitions mapped to controllers
│   │   └── services/       # Backend business logic and database interactions
└── package.json            # Root configuration
```

## Core Modules & Flow

The flow of data generally follows this path:
**Client (React Component) ➔ API Call (React Query) ➔ Server Route ➔ Controller ➔ Service ➔ Database (MongoDB)**

### 1. Authentication & Users
- **Purpose:** Secure user accounts and personalized data.
- **Flow:** Users register/login via the `/auth` endpoints. A JWT is issued and stored securely on the client. All subsequent protected API calls include this token in the Authorization header.

### 2. Habit Tracking
- **Purpose:** Monitor daily routines with different tracking types (binary, quantity, count, duration, avoidance).
- **Flow:** Users configure habits. The engine calculates streaks based on customized schedules. Completions are logged via the `HabitCompletion` model and visualized in the `Track` and `Analytics` pages.

### 3. Financial Management
- **Purpose:** Comprehensive expense and income tracking, budgeting, and trip-specific finances.
- **Flow:** Transactions are recorded as `Expense`, `Income`, or `TripExpense`. They are categorized and tagged. The dashboard aggregates this data to show financial health and budget utilization.

### 4. Goals & Journaling
- **Purpose:** Long-term objective tracking and daily reflections.
- **Flow:** Goals are stored with target metrics. Journal entries provide a rich-text space for daily logs, tied to specific dates.

## Getting Started

### Prerequisites
- Node.js 18+
- MongoDB (Atlas connection string OR local MongoDB instance)

### 1. Clone & Install

```bash
git clone <repo>
cd tickmark

# Installs client and server together (npm workspaces)
npm install
```

### 2. Configure Backend

```bash
cd server
cp .env.example .env
```
Edit the `.env` file to include your `MONGO_URI`, `JWT_SECRET`, and other relevant keys (e.g., SMTP details for emails, OpenRouter API key if AI features are enabled).

### 3. (Optional) Seed Demo Data

To populate the database with sample data for testing:
```bash
cd server
npm run seed
```

### 4. Start Development Servers

You can start both frontend and backend concurrently from the project root (if configured) or in separate terminals:

**Terminal 1 (Backend):**
```bash
cd server
npm run dev
# Runs on http://localhost:5000
```

**Terminal 2 (Frontend):**
```bash
cd client
npm run dev
# Runs on http://localhost:5173
```

## Environment Configuration

Key environment variables in `server/.env` (full list in `server/.env.example`):
- `MONGO_URI`: Connection string for MongoDB. If it can't connect in local dev, the server falls back to a throwaway in-memory database seeded with a demo account.
- `JWT_SECRET`: Secret key for signing tokens (16+ characters).
- `PORT`: Backend port (default 5000).
- `CLIENT_URL`: Allowed CORS origin and base of password-reset links (default http://localhost:5173).
- `NODE_ENV`: Set to `production` when deployed.
- `EMAIL_*`: SMTP settings for password-reset emails.

- `OPENROUTER_API_KEY`, `ASSISTANT_MODEL`: the AI behind the voice assistant (default `openai/gpt-4o-mini`).
- `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`: speech-to-text and the spoken replies.

The client needs no environment variables: it calls the server at `/api`.

### Voice assistant

The assistant runs inside the server (`/api/assistant`). The app records a command, `voice.service` transcribes it with ElevenLabs, `assistant.service` asks the AI model which app action to take (log a habit, create a habit, list today's habits, add an expense, summarise spending), runs it through the normal services, and the reply comes back as text plus ElevenLabs audio.

- Without `OPENROUTER_API_KEY` the assistant is off and its button is hidden. Without `ELEVENLABS_API_KEY` it accepts typed commands only, and replies aren't spoken.
- Replies follow three rules: "Done …" when a command was carried out, "Sorry, I didn't catch that. Could you please repeat?" when it wasn't understood, and one short question when a detail is missing.
- Each user can send up to about 60 spoken commands an hour.
- Only `voice.service.ts` talks to ElevenLabs, so switching providers (e.g. to Sarvam) means replacing that one file.

## Deployment

| Part | Host | Notes |
|------|------|-------|
| Client | Vercel | Uses `vercel.json` at the repo root: builds `client/`, rewrites `/api/*` to the Render server, everything else to `index.html`. |
| Server | Render (web service) | Builds the TypeScript (`npm run build` in `server/`) and runs `npm start`. Set the health check path to `/health`. |
| Database | MongoDB Atlas | Allow Render's outbound IPs (or `0.0.0.0/0`) in Atlas network access. |

**Render settings to double-check:** `NODE_ENV=production`, `MONGO_URI`, `JWT_SECRET`, `CLIENT_URL` (your Vercel URL), and the `EMAIL_*` values.

**Keeping the server awake.** Render's free tier stops a service after 15 minutes without traffic, and the next visitor waits about a minute for it to boot. The server prevents this by calling its own public `/health` URL every 10 minutes (`server/src/services/keepAwake.service.ts`). This only runs on Render, because it uses the `RENDER_EXTERNAL_URL` variable that Render sets automatically. On a paid Render instance this is unnecessary and the file can be deleted. Render's free tier allows 750 instance-hours a month, which covers one always-on service but not two.

`server/dist` and `client/dist` are build output and are not committed; both hosts build from source.

## Shared trips

A trip's owner can share it from **Members** on the trip page: an invite link (anyone with it can ask to join; it can be reset or turned off) or an invite to an exact email address. Invited people answer on the **Collab** tab under Trips (or the dashboard banner) and, when joining, can claim a name the owner already added so earlier "Paid by" entries link to them.

- Everyone on the trip sees the same entries, budget and balances; each entry shows **Added by** and **Paid by**.
- Members edit or delete only their own entries; the owner can change anything, manage members and delete the trip.
- "Include in main finance" copies an entry only into the finances of the person who added it.
- Nobody can list or search other users, and email invites never reveal whether an address has an account.
- Trip pages refresh every 30 seconds to pick up other people's entries.

Server: `trip.service` (access: owner or member, else 404), `trip-expense.service`, `trip-collab.service` (links, invites, members); models `TripMember` and `TripInvite`.

For diagrams of the whole system — request flow, the voice agent, the API map and every database collection — see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Server Code Conventions

Each feature has one file per layer. The habits feature is the reference example (`habit.routes` → `habit.controller` → `habit.validators` → `habit.service` → `Habit` model). Converted so far: habits, goals, trips, finance, assistant. The rest are being moved one at a time.

| Layer | Folder | Responsibility |
|-------|--------|----------------|
| Route | `routes/` | Maps URLs to controller functions and applies `authenticate`. Nothing else. |
| Controller | `controllers/` | Thin. Wrapped in `asyncHandler`. Validates input with `parse(schema, req.body)`, calls a service and sends the response. No database access and no try/catch. |
| Validator | `validators/` | Zod schemas listing the fields a client may send. Unlisted fields are dropped, and invalid input returns a 400 that names the field. |
| Service | `services/` | Business logic and database access. Takes `userId` explicitly and limits every query to it. Throws `createError(message, status)` for expected failures. |
| Model | `models/` | Mongoose schemas. `userId` is `immutable`. |

Rules:
- **Errors:** throw, don't respond. `createError('Habit not found', 404)` in a service reaches the error handler. Mongoose validation and cast errors become 400s automatically.
- **Responses:** wrap the payload in an object named for its contents, e.g. `{ habit }`, `{ habits }`, `{ message }`. Use 201 for creates.
- **Dates:** day-level dates (completions, schedules) are stored as UTC midnight of the user's local date. Use `todayForTimezone(req.userTimezone)` for "today", never `new Date()`.

## Development Workflow
1. **Adding a Feature:** 
   - Define the Mongoose schema in `server/src/models`.
   - Define the accepted input in `server/src/validators`.
   - Create the service logic in `server/src/services`.
   - Expose it via a controller and route.
   - On the client, define the TypeScript interface in `client/src/types`.
   - Add the API call in `client/src/api`.
   - Use `useQuery` or `useMutation` in the relevant React component.
2. **Styling:** Use Tailwind CSS utility classes directly in the `className` prop of your components.
3. **State:** Prefer React Query for server data and Zustand only for purely client-side UI state.
