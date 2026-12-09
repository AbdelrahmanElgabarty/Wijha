# Developer setup (backend + frontend)

Use this when you start work on a Milestone 2 ticket. The backend README has the full variable table; this is the short path.

## 1. Backend (`backend/`)

1. `cp .env.example .env` and fill `MONGODB_URI` (team Atlas string, your IP must be allowed) and two different `JWT_*` secrets.
2. For demos, add `AUTO_VERIFY_EMAIL=true` so new accounts can book without an inbox. **Dev/demo only, never in production.**
3. `npm install`, then once on an empty database: `npm run seed` (airports, cities, countries) and `npm run seed:admin` (needs `ADMIN_SEED_*` in `.env`).
4. `npm run start:dev` serves `http://localhost:3001/api` (Swagger at `/api/docs`).

## 2. Frontend (`frontend/`)

1. `cp .env.example .env.local`. `BACKEND_URL` defaults to `http://localhost:3001`.
2. `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` takes the **publishable** test key (`pk_test_...`). Never put a secret key (`sk_...`) in a `NEXT_PUBLIC_*` variable: the browser receives it.
3. `npm install`, then `npm run dev` on `http://localhost:3000`.
4. The browser only talks to port 3000. Next.js forwards `/api/*` and `/uploads/*` (images such as logos and photos) to the backend, so cookies stay same-origin.

## 3. Demo accounts

Create them once through the app or Swagger, in this order (details: README "Demo setup"):

| Who | How | Note |
|---|---|---|
| Admin | `npm run seed:admin` | credentials from `ADMIN_SEED_*` |
| Airline / hotel moderator | admin creates the provider, then `POST /api/admin/moderators` | temporary password; the first login forces a change |
| Traveller | register on `/register` | verified automatically when `AUTO_VERIFY_EMAIL=true`; otherwise open the link printed in the backend log (`Email preview (test inbox):`) |

### Demo data (`npm run seed:demo`)

Adds, in the 8 seeded cities:

- 8 airlines with 60 days of flights on 30 routes, so every city has 3 to 6 carriers. Cabins are economy plus, depending on the route, premium economy, business and first. The 7 Cairo routes of the first demo seed fly every 2 days, the newer routes every 3 days.
- 6 hotels per city (48 in all, 2 to 5 stars): a backpackers lodge, an inn, a business hotel, serviced apartments, a palace and a resort. Their rooms (single rooms up to presidential suites) are bookable for the next 180 days.
- 8 demo travellers (`demo.traveller1@example.com` to `demo.traveller8@example.com`) and 2 to 6 guest reviews per hotel. A review needs a completed stay, and the app cannot book dates in the past. So for each review the seed writes one paid stay that ended in the past directly into `hotelBookings`, with `paymentRef` `demo-seed-review:...`. The review itself then goes through the app's review service, which checks the completed-stay rule and updates the hotel's average rating. These past stays show in the travellers' bookings, in the hotel moderators' reservation lists and in the admin revenue figures.
- One moderator per airline and per hotel (`demo.airline1@example.com`, `demo.hotel1@example.com`, and so on).

Every name ends in "(demo)" or contains "Demo". The seed sends no emails. The first run on Atlas creates over a thousand flights through the app's own services, so it can take a while.

Order matters: new airlines and hotels are only ever added at the END of the lists in `backend/src/demo-seed/demo-data.ts`. A moderator's email is numbered by position, so reordering would point an existing moderator at another provider.

1. The reference data must be there first (`npm run seed`).
2. Optional: set `DEMO_SEED_PASSWORD` in `.env` (at least 8 characters with a letter and a digit) to choose the password of the accounts it creates (moderators and travellers). Without it, the seed makes one up and prints it **once**, with the list of the new accounts it applies to. Accounts from an earlier run keep their earlier password.
3. `npm run seed:demo` only prints which database it would write to. `npm run seed:demo -- --yes` writes.
4. Running it again is safe: what already exists is skipped (flights, cabins, stays and reviews included), room availability is only extended, and existing moderator and traveller accounts are never changed.

## 4. Payments (Stripe test mode)

A booking becomes `CONFIRMED` only when Stripe calls the backend webhook. Keep this running during any payment demo:

```
stripe listen --forward-to localhost:3001/api/payments/webhook
```

Copy the printed `whsec_...` into `STRIPE_WEBHOOK_SECRET` in `backend/.env` and restart the API. Test card: `4242 4242 4242 4242`, any future date, any CVC. Complete the payment within the 10-minute hold.

## 5. Before you open a PR

Run in `frontend/`: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`. Open the PR with the frontend template: add `?template=frontend.md` to the new-PR URL. Every box must be ticked or the checklist check fails.
