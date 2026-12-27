# TrustKart

An online electronics store you can use from search to delivery without spending anything. Every visitor gets a virtual
wallet with $100,000. No real money is charged and nothing ships.

**[Open the store](https://trustkart-xi.vercel.app)**

![Searching for a gaming laptop under $2,000, adding one to the cart, checking out and tracking the order](docs/images/demo.gif)

The API runs on a free server that sleeps when nobody is visiting. You can browse a saved copy of the catalog straight
away; the cart, wallet and checkout connect once the server is awake, usually within two minutes.

## What you can do

- **Browse** 2,201 real products from 198 brands in 18 departments, with manufacturer photos and full specifications.
- **Search in plain words.** "gaming laptop under $2000" becomes a category and a price limit, and you can
  remove either.
- **Filter and compare** by brand, price and specification, and choose storage, colour or configuration.
- **Check out** with an address and the virtual wallet, as a guest or signed in. A guest's cart follows them when they
  sign in.
- **Track an order** through seven days of delivery, cancel it before it ships, or return it within 30 days.
- **Collect** what you buy, earn 76 achievements and appear in the monthly and all-time rankings, anonymously unless you
  choose a public name.

It works on phones and with a keyboard, and has light and dark themes.

## How it works

```mermaid
flowchart LR
    B([Browser]) --> V[Vercel<br/>React app, images,<br/>saved catalog]
    V -->|/api/*| A[Render<br/>Spring Boot API]
    A --> P[(PostgreSQL<br/>catalog, orders, wallets)]
    A -.-> R[(Redis<br/>rate limits, sign-in state)]
```

Vercel forwards `/api` to the server, so the browser only talks to one address and sign-in cookies stay first-party.

**Checkout is one database transaction.** The server locks the wallet, prices every item from its own catalog, reserves
stock in a fixed order, debits the wallet and saves the order. A changed price in the browser has no effect, a double
click returns the first order, and simultaneous orders can't oversell or deadlock.

**Tracking is calculated from the order time.** No background job moves orders along, so a sleeping server can't leave
one stuck.

**The catalog doesn't depend on the server.** If the API doesn't answer within two seconds, pages switch to the saved
copy, and back to live data when it responds. Nothing can be bought from the saved copy.

| Part | Built with |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, TanStack Query |
| Backend | Java 21, Spring Boot 4, Spring Security, JPA, Flyway |
| Data | PostgreSQL 17 (full-text search, JSONB specifications), Redis |
| Tests | JUnit, Testcontainers, Vitest, Playwright |

## Run it locally

You need Docker, Java 21 and Node.js 22.

```bash
cp .env.example .env        # fill in the values; the file explains each one
docker compose up -d        # PostgreSQL and Redis
scripts/dev-backend.sh      # API on port 8080; loads the catalog on first start
```

In a second terminal:

```bash
cd frontend
npm install
npm run dev                 # http://localhost:5173
```

## Tests

```bash
cd backend && ./mvnw verify            # unit and integration tests
cd frontend && npm test                # unit tests
cd frontend && npx playwright test     # shopping journeys
python3 scripts/stress_test.py         # 100 shoppers at once
```

The integration tests start their own PostgreSQL and Redis in Docker. The last two need the app running.

GitHub Actions runs everything except the stress test on each pull request, along with a Docker build, a check of every
product image and a secret scan.

## Project layout

```
backend/        Spring Boot API
frontend/       React app
catalog-data/   Product research and image sources
scripts/        Stress test, image checks and catalog tools
docs/           Guides and measurements
```

## More

- [Deployment](docs/DEPLOYMENT.md): hosting on Vercel and Render, and what to do when the free database expires
- [Performance](docs/PERFORMANCE.md) and [measurements](docs/PERFORMANCE_AUDIT.md)
- [Feature status](docs/FEATURE_MATRIX.md) and [ranking design](docs/adr/001-leaderboard-architecture.md)
- [Image credits](docs/ASSET_SOURCES.md)

Product names, logos and photos belong to their owners. This is a non-commercial portfolio project with no affiliation
or endorsement.
