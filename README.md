<div align="center">

# ♻️ RecyclingHub

### Every thing deserves a second life.

**A digital circular-economy ecosystem that connects citizens, repair cafés, charities, second-hand stores, recycling centres, couriers and the city on one platform. It is piloted in the Municipality of Athens.**

[**🌐 Live demo**](https://itc4167-final-project-gp-dk-production.up.railway.app/) · [Features](#-what-it-does) · [How rewards are verified](#-verified-rewards-no-gaming-the-points) · [Architecture](#-architecture) · [Run it locally](#-run-it-locally)

![Node](https://img.shields.io/badge/Node.js-22.13+-339933?logo=nodedotjs&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![Express](https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-node%3Asqlite-003B57?logo=sqlite&logoColor=white)
![Gemini](https://img.shields.io/badge/AI-Gemini%20%2B%20fallbacks-FF5A1F)
![Tests](https://img.shields.io/badge/tests-63%20passing-1F5D3E)
![Deploy](https://img.shields.io/badge/deployed%20on-Railway-0B0D0E?logo=railway&logoColor=white)

</div>

---

> **Created by George Papasotiriou** for the **Digital Transformation** course (ITC 4162) at **The American College of Greece (Deree)**, Fall 2026.

---

## 💡 The problem

In 2023 Greece recycled or prepared for reuse **17.4%** of its municipal waste. The EU-27 average was **43.3%** (Eurostat, 2025).

The cause is fragmentation, not a lack of options. Reuse, repair, donation and recycling each run their own channel, so when you're holding a broken lamp or an outgrown coat, the bin is the easiest answer. Partners can't find the items they need, and the city can't see what is working.

**RecyclingHub's answer:** route every unwanted item to its highest-value next life nearby, and **reward only what a partner has verified**.

## ✨ What it does

| | Feature | |
|---|---|---|
| 📸 | **AI scanner for bulky items** | Photograph electronics, appliances, furniture, clothing or books. Gemini suggests what the item is (Claude is the fallback, then TensorFlow.js MobileNet in the browser). The AI only *suggests*; a **three-question condition check** by the user decides. |
| 🎟️ | **QR drop-off pass** | Bottles, cans, glass, paper and batteries need no photo. Pick materials and a centre to get a single-use QR pass. The centre weighs what you bring. |
| 🧭 | **Next-life engine** | Ranks *repair, donate, sell, swap or recycle* on the EU waste hierarchy (Directive 2008/98/EC) and shows *why*. |
| 📍 | **Smart matching** | Partners are ranked by distance, live capacity and rating within 40 km. Full partners are skipped automatically. |
| 🔴 | **Live tracking** | Every request moves `requested → accepted → collected → completed`, with updates pushed in real time (Server-Sent Events). |
| 🛍️ | **Marketplace** | Sell, give away or swap. A sale completes only when the seller enters the **buyer's hand-over code**. |
| 🏪 | **Partner portal** | Verify passes (camera QR scan or typed code), record weights, manage capacity, and see a 7-day **Holt** demand forecast. |
| 🚲 | **Courier view** | Pickup jobs in the courier's area; an item is marked collected by scanning the citizen's pass at the door. |
| 🏛️ | **Admin console** | City-wide flows, waste diverted, CO₂e, partner health, anti-gaming alerts and a full audit log. |
| 🔌 | **Open APIs** | Partner REST API with API keys, anonymised open-data endpoints, and an OpenAPI 3 spec at `/api/openapi.json`. |
| 🔐 | **Security and privacy** | TOTP two-factor sign-in, role-based access, encrypted secrets, GDPR consent, data export and erasure. |

## 🛡️ Verified rewards: no gaming the points

Points are **never** given on a citizen's word alone. They are written only when a partner verifies one of these:

- **A QR scan** at drop-off or at the door. Each request gets a single-use 6-character code that only the citizen can see. It is hidden from partner screens and the API, and expires after 14 days.
- **A recorded weight.** Recycling points follow what the centre weighs, not the citizen's estimate. Implausible weights are refused (for example, more than 40 kg of glass in one visit).
- **A completed marketplace sale.** The seller must enter the buyer's code. The same buyer and seller can earn points together only once every 30 days.
- **A confirmed donation or repair.**

On top of that there is a **daily cap of 300 points**, **one open pass per centre**, **rate-limited code checks** and **operator alerts** for suspicious patterns. These include one partner verifying the same citizen again and again, very heavy hand-overs, and bursts of wrong codes. The ledger is **append-only**, so every point can be traced.

## 📍 Pilot scope: Municipality of Athens

The platform launches in **one municipality** with **13 partners**:

- recycling centres
- repair cafés
- charities
- second-hand stores
- couriers

People signing up from outside the pilot join a **waitlist** for their city. After the pilot, the platform expands one municipality at a time, then nationally, then to other EU cities.

| App | Who it is for |
|---|---|
| **Main app** | Individual citizens |
| **Partner portal** | Recycling centres, repairers, charities, stores and couriers |
| **Admin console** | The municipality |

## 🏗️ Architecture

```mermaid
flowchart LR
  subgraph Who connects
    A[Citizen app<br/>React]
    B[Partner portal]
    C[Admin console]
    D[Partner IT systems<br/>REST + API key]
    E[Researchers / public<br/>open data]
  end
  subgraph API[RecyclingHub API · Node.js / Express]
    S[Security<br/>JWT · TOTP 2FA · RBAC · rate limits]
    I[Intelligence<br/>recognition · next-life engine · matching · forecast]
    W[Workflow<br/>state machine · QR verification · points ledger · SSE]
  end
  subgraph External services
    G[Gemini API<br/>Claude fallback]
    M[TensorFlow.js MobileNet<br/>in the browser]
    O[OpenStreetMap / Overpass]
    R[Railway hosting]
  end
  A & B & C & D & E --> API
  API --> G & O & R
  A -.-> M
  API --> DB[(SQLite<br/>users · requests · ledger · audit)]
```

## 🧰 Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite, Framer Motion, Recharts, Leaflet + marker clustering, `qrcode`, BarcodeDetector |
| Backend | Node.js 22 (ESM), Express, built-in `node:sqlite`, Server-Sent Events |
| AI | Gemini vision (structured JSON output), Claude vision as fallback, TensorFlow.js MobileNet on the device |
| Security | bcrypt, JWT in httpOnly cookies, RFC 6238 TOTP, AES-256-GCM, Helmet CSP, rate limiting |
| Data and maps | OpenStreetMap tiles, Overpass API |
| Hosting | Railway (push-to-deploy from GitHub, health check, persistent volume) |

## 🚀 Run it locally

Requires **Node.js 22.13 or later**. It uses the built-in `node:sqlite`, so there is nothing native to compile.

```bash
npm install
npm run build     # build the React app into dist/
npm start         # http://localhost:3000
npm test          # run the 63 automated tests
npm run dev       # hot reload: API on :3000 + Vite on :5173
```

On first boot the database is created and seeded with the Athens pilot: 13 partners, demo residents and 8 weeks of history.

### Environment variables

Copy `.env.example` to `.env`. All of these are optional locally.

| Variable | Purpose |
|---|---|
| `JWT_SECRET` | Signs sessions and derives the 2FA encryption key. **Required in production; keep it stable.** |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | Primary AI vision (default model `gemini-3.7-flash`) |
| `ANTHROPIC_API_KEY` | Claude vision fallback. With neither key, the in-browser MobileNet is used. |
| `DATA_DIR` | Where the SQLite file lives (on Railway, mount a volume at `/data`) |
| `DEMO_MODE` | `true` shows one-click demo logins |
| `DEMO_PASSWORD` | Optional (8+ characters): typed sign-in for the demo accounts |

### Demo accounts

Use the one-click buttons on the landing page. If `DEMO_PASSWORD` is set, you can also sign in with these emails:

| Role | Email |
|---|---|
| Citizen | `demo@recyclinghub.app` |
| Recycling centre | `partner@recyclinghub.app` |
| Repair café | `repair@recyclinghub.app` |
| Courier | `courier@recyclinghub.app` |
| Municipality admin | `operator@recyclinghub.app` |

> 💡 Open two roles in two browsers, such as a citizen and the recycling centre, to watch a pass travel between them in real time.

## 🗂️ Project structure

```
client/src/
  pages/           Landing, Scan, Recycle, Requests, Marketplace, Map, Impact, Partner, Admin, Developers, Privacy
  components/      UI kit, QR pass, condition check, partner verification modal
server/
  lib/engine.js    waste-hierarchy decision engine
  lib/workflow.js  request state machine + verified point crediting
  lib/services.js  points ledger with the daily cap
  lib/analytics.js impact, insights, anti-gaming alerts
  lib/ai.js        Gemini vision with Claude fallback
  lib/forecast.js  Holt's linear exponential smoothing
  lib/geo.js       haversine distance + partner matching
  lib/totp.js      RFC 6238 two-factor authentication
  routes/          auth, citizen, marketplace, partner, admin, open API
  seed.js          Athens pilot demo data
shared/            places and pilot area, condition check, photos
test/              node:test suites (journeys, verification, 2FA, data invariants)
```

## ✅ Testing

There are **63 automated tests**. Each run starts from a fresh database. The tests cover:

- **The decision engine:** repair is ranked above recycling, and hazardous items are only ever recycled.
- **The request state machine:** illegal steps are refused, and points are credited once.
- **Roles × journeys:** every action a role is not allowed to take must be refused.
- **A marketplace race:** two buyers reserve the same item at once.
- **The anti-gaming rules:** wrong or expired codes, implausible weights, the daily cap and repeat buyer–seller pairs.
- **Two-factor sign-in:** checked against the RFC 6238 test vectors.
- **GDPR export and erasure.**
- **A final consistency check** of the whole database.

## 📝 Notes

- Partner organisations are **fictional demo data** placed at real Athens coordinates.
- Payments are **simulated**.
- CO₂e factors are **indicative** averages for each category of item.
- OpenStreetMap data © OpenStreetMap contributors.

---

<div align="center">

Created by **George Papasotiriou** · Digital Transformation (ITC 4162) · **The American College of Greece**

</div>
