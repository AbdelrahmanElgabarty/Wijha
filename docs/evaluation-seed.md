# Final evaluation seed (Seed List)

The university's Seed List, as three scripts in `backend/`. Every row (REF ... NOT1) is created by
`seed:eval`, mapped below to the scenario ids that use it. The scripts print the target database host and write
nothing without `--yes`. Passwords and keys are never printed (except a generated account password, once) and
never written to a file.

Source: `backend/src/eval-seed/` (`eval-data.ts` = the Seed List as data, `seed-eval.ts` = seed / reset /
reapply, `seed-eval.cli.ts` = the commands). Test: `backend/test/eval-seed.e2e-spec.ts`.

## Commands, in order (Ahmed, against Atlas, from `backend/`)

```powershell
npm run seed                                                  # REF: official datasets (+ Luxor rows), upsert by original id
npm run seed:eval -- --date 2026-12-12 --fresh                # dry run: host + per-collection counts --fresh would delete
npm run seed:eval -- --date 2026-12-12 --fresh --yes          # backup, wipe everything but reference data, A1 + every Seed List row
npm run seed:eval:reapply -- --yes                            # RIGHT BEFORE THE SLOT: U4 lock, S1 session, HOLD-F5, today's FX
npm run seed:eval:reset -- --date 2026-12-12 --yes            # BETWEEN evaluation runs: remove live rows, restore all seeded rows
```

`--fresh` (seed:eval only) makes the database hold ONLY the Seed List: it deletes every document of every
collection except `countries`, `cities`, `airports`, `attractions`, `currencies` and `exchangeRates` (old test
users and moderators, demo airlines/hotels/flights/rooms, bookings, holds, payments, itineraries, posts, comments,
likes, reviews, reports, notifications, audit log, upload records, revoked tokens, reset tokens...). Collections
and indexes stay. Before deleting it prints the host and the counts, then writes a JSON backup (MongoDB Extended
JSON, one `<collection>.json` per collection + `manifest.json`) to `D:\travel-work\db-backup-<time>\` (or
`EVAL_SEED_BACKUP_DIR`), reads every file back, and aborts without deleting anything if the backup fails. A1 is
deleted too and re-created from `ADMIN_SEED_NAME` / `ADMIN_SEED_EMAIL` / `ADMIN_SEED_PASSWORD` (seed:admin's
settings), so `--fresh` refuses to start without them. Restore if ever needed:
`mongoimport --uri <uri> --collection <name> --jsonArray --file <name>.json`. Uploaded image FILES live on the
backend's disk, not in Mongo, so `--fresh` only removes their records.

Without `--fresh` nothing outside the eval accounts and providers is deleted (`npm run seed:admin` then creates A1).

`seed:eval` takes 2-4 minutes on Atlas (about 30 real Stripe test PaymentIntents). Re-running it is safe: accounts,
airlines, hotels and rooms are found by email / code / name and put back into their seeded state; flights,
bookings, payments, itineraries, posts, reports and notifications of the eval accounts and providers are removed
and created again. Nothing is duplicated. After a re-run, run `seed:eval:reapply` again.

Payments: for each booking the seed creates the PaymentIntent through the app, confirms it in Stripe test mode with
`pm_card_visa`, then waits up to 10 s for the deployed backend's own webhook (`stripe listen` or the dashboard
endpoint) to confirm the booking; only if none does, it hands the same event to the app itself. This avoids two
handlers racing on one event (the loser would refund the booking).

### Environment (backend/.env; nothing here is printed)

| Variable | Needed for | Notes |
|---|---|---|
| `MONGODB_URI` | all | the Atlas database the app uses |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | reapply (S1) | must be the SAME values as the deployed backend, or the S1 cookie is just "invalid" instead of "expired" |
| `STRIPE_SECRET_KEY` | seed, reset, reapply | must start with `sk_test_`; the scripts refuse anything else. Same Stripe account as the deployed backend, so the dashboard shows the payments |
| `PLATFORM_CURRENCY=EGP` | all | the seed checks the EFFECTIVE currency of the app and refuses (before writing or deleting anything) unless it is EGP. Set it on the deployed backend too |
| `ADMIN_SEED_NAME`, `ADMIN_SEED_EMAIL`, `ADMIN_SEED_PASSWORD` | `--fresh` (A1) | the admin is re-created from these after the wipe |
| `EVAL_SEED_BACKUP_DIR` | `--fresh` | optional backup folder |
| `EVAL_SEED_PASSWORD` | seed, reset | password of every eval account (8+ chars, a letter and a digit). Unset: a random one is printed once |
| `FX_API_KEY` | FX1 | optional; when the FX API cannot be reached the seed caches fixed rates for today |
| `UPLOAD_STORAGE_ROOT` | images | see "Images" below |

The seed sends no email (the accounts use the reserved `.test` domain): it unsets `BREVO_API_KEY` / `SMTP_HOST`
for its own process only.

### Images (AL1 logo, H1 photos, P1/P2 images, I2 activity images)

Uploaded files live on the backend's disk (`UPLOAD_STORAGE_ROOT`, on Railway the volume `/data/uploads`). A seed
run from a laptop writes the image files to the laptop, so on the deployed site those images are broken. Either
run the seed where the volume is mounted (`railway ssh` into the backend service, then the commands above), or
after seeding re-upload them in the UI from `docs/eval-files/` (AL1 logo as M1, H1 photos as M3, P1/P2 images as U1,
I2 activity images as U1). Locally (`npm run start:dev`) everything works as is.

## Reapply output (S1 is shown once)

How idle expiry works in this app: there is no stored "last activity". A session is two JWT cookies; every request
inside the 30 minutes refreshes them, so the refresh token's `iat` is the last activity and its `exp` = `iat` + 30
minutes (`SESSION_INACTIVITY_MINUTES`) is the idle limit (`auth.service.ts`, `auth-cookies.ts`). Reapply therefore
mints U2's tokens with the app's own JwtService and secrets (`JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` from .env, same
payload, same `jti`/expiry options as a login), with `iat` set 31 minutes in the past: a real, correctly signed
session whose idle window has closed. Honest alternative if anyone doubts it: log in as U2 in that browser profile
31+ minutes before the slot and do nothing until S1.

`seed:eval:reapply` prints U4's lock expiry, the HOLD-F5 booking and PaymentIntent, today's FX row, and the two
S1 cookies of U2 (`access_token`, path `/`; `refresh_token`, path `/api/auth`), signed by the app's secrets with a
last activity 31 minutes ago. Set them in the browser on the backend origin (DevTools > Application > Cookies),
open a signed-in page: the app answers 401 and goes to the login page. They are never written to a file. Optional
`--fx-fail` drops today's FX row instead of refreshing it (see FXF).

## FX1 / FXF

- FX1: `exchangeRates` holds base EGP rates for today (`rateDate` = today, UTC) including USD, plus an older row.
  Reapply refreshes today's row on the evaluation day.
- FXF: the API is only called when today's rates are NOT cached, so the procedure removes today's row first.
  1. On the running backend set `FX_API_BASE_URL=http://127.0.0.1:9/latest` (unreachable; Railway variable, the
     service restarts). With this override the key is never appended to the URL, so it cannot leak.
     (`FX_FORCE_FAIL=true` does the same without any network call.)
  2. `npm run seed:eval:reapply -- --yes --fx-fail` (drops today's cached EGP row; prints which).
  3. Open I5's budget: the FX call fails and the app falls back to the last cached rates, with their (older) date.
  4. Restore: remove `FX_API_BASE_URL`, let it restart, `npm run seed:eval:reapply -- --yes` (today's rates again).
  Both switches are in `backend/src/fx/exchange-rate-provider.ts`.

## The rows

D = evaluation date. Ids, local/UTC times, the EMPTY route and the totals of the last run are printed at the end of
`seed:eval` and written to `docs/evaluation-seed.last-run.md` (git-ignored, no passwords).

| Seed id | What the seed creates | Scenarios |
|---|---|---|
| REF | `npm run seed`: backend/data with original ids. **Luxor (`luxor`), LXR (Luxor International Airport, Africa/Cairo) and att-9 Karnak Temple were ADDED** because the guide needs them and the provided dataset has no Luxor; the 8 original rows and ids are unchanged. Tell the TA at the start. | all |
| CFG | EGP enforced; Stripe test key checked; run `stripe listen --forward-to <backend>/api/payments/webhook` during the evaluation | PAY, ITN-S05 |
| A1 | re-created from ADMIN_SEED_* by `--fresh` (or `npm run seed:admin`) | ACC-S01, ADM-* |
| U1 | `u1.main@wijha-eval.test`, Active, EGP; owns I1-I5, P1, P2, FB1, FB2, FB6, HB1, HB2, HB6 | most |
| U2 | `u2.second@wijha-eval.test`; owns P3, I3c, I7, FB3, FB5, FB7, HB4, HB5 | ACC, FLT, HTL, ITN, BLG |
| U3 | `u3.suspended@wijha-eval.test`, Suspended | ACC-S03 |
| U4 | `u4.locked@wijha-eval.test`; 5 failed logins + 15-minute lock by reapply | ACC-S03 |
| U5 | `u5.disposable@wijha-eval.test`; no upcoming bookings; P15, I6, comment on P2, review in RV1 | ACC-S07 |
| U6 | `u6.suspend-me@wijha-eval.test`; FB4 Confirmed, published post P16 | ADM-S03, GEN-S01 |
| U7 | `u7.admin-reset@wijha-eval.test`; known password (EVAL_SEED_PASSWORD) | ADM-S02 |
| M1 / M2 / M5 | airline moderators of AL1 / AL2 / AL4 (`m1.airline@`, `m2.airline@`, `m5.airline@`) | FLT, ADM-S03 |
| M3 / M4 | hotel moderators of H1 / H2 (`m3.hotel@`, `m4.hotel@`); `m6.hotel@` moderates H4 (optional row) | HTL |
| NEW-MOD | not seeded: `newmod.live@wijha-eval.test` (choose the temporary password live); live registration email `register.live@wijha-eval.test` | ADM-S01, ACC-S01 |
| ACC-LIST | A1 + U1-U7 + M1-M6 + 11 writers W1-W11 = 25 accounts | ADM-S02, GEN-S03 |
| S1 | U2 session, last activity 31 min ago, printed once by reapply | ACC-S06 |
| AL1 | "Wijha Eval Air" (WEA), M1, logo, tiers 7d=100% / 3d=50% / 1d=20%, extra bag 200 EGP, max 2 | FLT |
| AL2 | "Wijha Second Air" (WEB), M2, owns F8, F10, F11 | FLT-S01, ITN-S02 |
| AL3 / H3 | not seeded: "Wijha Live Air", code WLA, logo `docs/eval-files/airline-logo.png`; "Wijha Live Hotel", 12 Tahrir Square, Downtown, Cairo, photo `valid.jpg` | ADM-S01 |
| AL4 | "Wijha Deactivation Air" (WED), M5, F9 Scheduled | ADM-S03 |
| F1 / F2 | WEA101 CAI -> LXR D+5 09:00 local, WEA102 LXR -> CAI D+9 15:00; Economy 1,000 (1 bag 23 kg, 30 seats), Business 2,000 | FLT-S03/S04/S05 |
| F3 | WEA301 CAI -> RUH D+12, exactly 1 Economy seat free | FLT-S06 |
| F4 | WEA401 CAI -> LHR D+5, FB1 (U1) and FB3 (U2) Confirmed via Stripe | FLT-S07/S08/S09 |
| F5 / HOLD-F5 | WEA501 CAI -> CDG D+14, FB5 (U2) Confirmed; reapply adds U2's 10-minute hold with a PaymentIntent | FLT-S08 |
| F6 | WEA601 CAI -> FRA D-3, Departed; FB6 (U1) Completed (Past) | FLT-S03/S07/S08 |
| F7 | WEA701 CAI (Africa/Cairo, UTC+2) -> DXB (Asia/Dubai, UTC+4) D+10 23:10 local, arrives 04:40 local the next day; local + UTC printed | FLT-S02, GEN-S04 |
| F8 | WEB801 CAI -> DXB D+6 (AL2) | FLT-S01 |
| F9 | WED901 CAI -> JFK D+7 (AL4), FB4 (U6) Confirmed | ADM-S03 |
| F10 / F11 | WEB110 DXB -> CAI D+5, WEB111 CAI -> DXB D+8 | ITN-S02 |
| FB1-FB7 | as above; FB2 = U1 on F7, paid then cancelled through the app (real Stripe refund); FB3 total 1,000 -> cancelling on D refunds 500; FB7 = U2 hold on F3 that expired (seat released, PaymentIntent cancelled at Stripe) | FLT-S06/S07/S08, PAY-S02 |
| EMPTY | first of HND -> FRA D+4, JFK -> RUH D+4, FRA -> HND D+6 with no flight at all (printed) | FLT-S05, GEN-S02 |
| H1 | "Wijha Eval Grand Cairo", Cairo, M3, 5 stars, 3 photos, amenities, 14:00 / 12:00, tiers 7/3/1 = 100/50/20; R1-R8 open D+1 to D+30 | HTL, ITN-S02 |
| H2 | "Wijha Eval Unrated Inn", Cairo, M4, no reviews, Room 201/202 (occupancy 2, 800/night) free D+5 to D+8 | HTL-S01/S03/S05 |
| H4 | "Wijha Eval Luxor Hotel", Luxor, M6, rooms free D+7 to D+9 | ITN-S02 |
| R1-R8 | Room 101-108 as listed (R4 HB5 D+6..D+7, R5 blocked D+5..D+8, R6 never reserved, R7 past stay HB1, R8 HB4 D+5..D+6) | HTL-S02..S07 |
| HB1-HB6 | HB1 U1 R7 completed 2 days before D, no review; HB2 U1 R1 D+20..D+22; HB3 U7 R3 expired hold; HB4 U2 R8 900 -> refund 450 on D; HB5 U2 R4; HB6 U1 R2 cancelled (real refund) | HTL-S06..S08 |
| RV1 | 11 reviews on H1 (W1-W10 and U5), each from its own completed, Stripe-paid stay | HTL-S03/S08, GEN-S03 |
| STR | every Confirmed and Completed booking has a real test PaymentIntent (`pm_card_visa`, confirmed server-side); refunds from FB2 and HB6 | PAY |
| I1-I7 | I1 private 4 days Cairo, Cairo, Luxor, Luxor; I2 public "Nile", 5 days, images, budget, transport; I3 public 60 days + I3c (U2 clone via the app); I4 = 4,500 EGP; I5 = 1,000 EGP + 50 USD; I6 (U5) and I7 (U2) public | ITN, ACC-S07, ADM-S04 |
| FX1 / FXF | see above | ITN-S05 |
| P1-P16 | P1 U1 draft (2 tags, 1 image); P2 U1 published (egypt, nile, 2 images, C1 + L1 by U2, C2 by U6, U5's comment); P3 U2; P4-P14 by W1-W11 with "Luxor" and tag luxor, scores 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 2 (P13/P14 tie, different dates); P15 U5; P16 U6 | BLG |
| REP1-REP4 | open reports on P5 (by U1), C2 (by U7), a W4 review in RV1 (by U6), I7 (by U5) | ADM-S04 |
| MOD1 | P6 and C3 (U7's comment on P3), not reported | ADM-S04 |
| LOG1 | 3 admin audit entries (A1) | ADM-S04, GEN-S04 |
| NOT1 | U1 unread: booking confirmations, the FB2/HB6 cancellations and refunds, a schedule change on F4 | GEN-S01 |
| IMG | `docs/eval-files/`: valid.jpg, valid.png, doc.pdf, big.jpg (6.9 MB), image-1..6.jpg, airline-logo.png | FLT-S01, HTL-S01, ITN-S04, BLG |

## Deviations from the Seed List (app behaviour unchanged)

- **Luxor / LXR were added to the reference data**: the provided datasets have 8 cities with one airport each and no
  Luxor, but the guide needs it (F1/F2 CAI-LXR, H4, I1). `luxor` (Luxor, EG), `LXR` (Luxor International Airport,
  Africa/Cairo) and `att-9` (Karnak Temple) were appended to `backend/data`; the 8 original rows and their ids are
  unchanged and `npm run seed` upserts by id, so re-running it on Atlas only adds them. Dubai / DXB is used where a
  second time zone or a non-Cairo origin is needed: F7 (CAI 23:10 -> DXB 04:40 next day), F8, F10/F11.
- **I5's 50 USD activity**: an activity's cost is always in the platform currency in this app, so the 50 USD is a
  budget entry of category Activities in USD.
- **Past rows** (F6/FB6, HB1, the RV1 stays) are in the past, which the app cannot book; they are written directly in
  the shape the app stores, with real paid PaymentIntents, then completed by the app's own completion jobs. The
  reviews themselves go through the app's review service.
- **FB7 / HB3** are real holds whose 10 minutes are backdated, then expired by the app's own expiry (which cancels
  the PaymentIntent at Stripe and releases the seat / room).
- **S1**: sessions are stateless JWT cookies, so "an inactive session" is a pair of cookies issued 31 minutes ago.
- Agreed and kept: child fare 50%, the last-5-passwords rule.
