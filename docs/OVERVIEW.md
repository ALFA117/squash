# Squash — full write-up

The previous README, moved here unchanged so the front page can stay short. Relative links point one level up.


**`git squash`, but for money.**

A multilateral netting engine. Give it N obligations between N parties and it
returns the settlement plan with the **provably minimum** number of transfers —
then settles them atomically, so nobody pays until everybody has signed.

The expense-splitting app in this repo is the demo. The engine is the product,
and it is metered: any app or agent can call it and **pay per obligation** over
x402 on Hedera. No API key, no subscription, no seat.

```
15 obligations between 6 people  →  3 transfers  ·  80% fewer, 80% less in fees
```

**Live:** <https://squash-pay.vercel.app> — `/nuevo` splits a bill at a table, `/join` walks the sample trip.

> **Status, November 2026:** live bills (`/nuevo`, `/g/…`) are offline because the
> Supabase project behind them cannot be reached; the site says so before anyone
> fills in a form. The sample trip (`/join`) still settles end to end on Hedera
> testnet, x402 payment for the plan included.

**Try it in a minute:** open `/nuevo`, create a bill in pesos or dollars, open the QR on a second device (or a private window), and confirm from both. The pesos are converted at today's rate and settle as tUSD, a Hedera dollar token.

**Picking this up?** [CONTRIBUTING.md](../CONTRIBUTING.md) gets you running in a
minute with no credentials. [STATUS.md](../STATUS.md) is the honest ledger of what
works, what is written but never executed, and what has not been started.

---

## Status

| Piece | State |
|---|---|
| **Split a bill at the table** — real QR, live, three split modes, everyone confirms | **done**, 27/27 against production |
| The bill buys its settlement plan from the engine over x402 before scheduling | **done — paid on testnet, receipt shown at the table** |
| Pesos → dollars at today's rate, settled as tUSD (HTS, 1 unit = 1 cent) | **done** — [a $1,500 MXN split, US$88.40 moved](https://hashscan.io/testnet/transaction/0.0.10450391-1789253509-329841529) |
| Netting engine + exact minimum solver | **done** |
| `POST /api/v1/net`, priced per obligation | **done**, live |
| x402 gate, Hedera `exact` scheme | **done** |
| Agent completing a real paid request | **done — settled on testnet** |
| HCS proof-of-run audit trail | **done — published on testnet** |
| Scheduled Transaction atomic settlement | **done — executes on the last signature** |
| Tests | **47** — solver, split rules, currency conversion, input validation |
| Privy — the payer is paid into their own embedded wallet, and can send it on | **done** — chain side proven by `scripts/test-payout.mjs` |
| World Selfie Check — one human per seat, seat recovery | **built**, turns on with World credentials ([feedback](WORLD_FEEDBACK.md)) |

---

## Sponsor tracks

### Hedera — AI & Agentic Payments (x402)
- **Live x402-gated service:** `POST /api/v1/net`, priced per obligation, settled through Blocky402 (fee sponsored).
- **Platform that consumes it:** every bill buys its settlement plan from the engine before scheduling; the receipt is shown at the table.
- Extra points covered: metering per obligation, **HTS token** (tUSD) in the settlement path, **HCS** audit trail of every run, **Scheduled Transactions** for atomic settlement.
- Proof: `node scripts/test-dinner.mjs https://squash-pay.vercel.app` (27 checks), links in [SUBMISSION.md](../SUBMISSION.md).

### Privy — Best financial flow
- **The flow:** whoever paid the bill signs in with an email or Google; Privy creates an **embedded wallet** (a key the app never sees). The bill then **settles into that wallet** instead of a test account the app holds, and from the same card the money can be **sent on**, signed by the Privy wallet and submitted through Hedera's EVM relay as an ERC-20 transfer of tUSD.
- **Why it matters:** the person who is owed money ends up holding it themselves, with no seed phrase, no chain, no gas in sight — just "Get paid in my wallet".
- Code: `src/components/PayoutWallet.tsx` (PrivyProvider with Hedera testnet, `useWallets`, `useSendTransaction`), `src/lib/payout.ts` (wallet address → Hedera account, token association), `setPayoutWallet` in `src/lib/groups.ts`.
- Proof: `node scripts/test-payout.mjs https://squash-pay.vercel.app` — a secp256k1 wallet (the same kind as Privy's, over the same relay) becomes a Hedera account, receives the settlement, and sends US$1.00 on.
- Privy loads only when the payer opens the card, so it can never stall the rest of the app.

### World — Selfie Check
- **Fairness:** "Verified people only" — one live human per seat, one seat per human per bill (nullifier scoped to the bill).
- **Eligibility:** confirmations cannot start until every seat is verified.
- **Continuity:** lost your phone? Pass Selfie Check again → same nullifier → your seat back, no admin needed.
- Code: `src/lib/world.ts`, `src/components/WorldButton.tsx`, `src/app/api/world/context/route.ts`. Feedback: [docs/WORLD_FEEDBACK.md](WORLD_FEEDBACK.md).
- **Live demo note:** Selfie Check access was not granted in time, so the deployed app runs a clearly-labelled **simulation of the World App step** (`WORLD_DEMO=1`, "DEMO · SIMULATED"); the seat rules around it are real and tested (`scripts/test-world-demo.mjs`). With demo mode off, the same flow uses the real IDKit widget (`NEXT_PUBLIC_WORLD_APP_ID`, `WORLD_RP_ID`, `WORLD_RP_SIGNING_KEY`).

---

## Proof

Not a claim — go and look. One netting run, paid for and published:

**The payment** — [`0.0.7162784@1789008230.889484170`](https://hashscan.io/testnet/transaction/0.0.7162784-1789008230-889484170)

```
result  SUCCESS   CRYPTOTRANSFER
  0.0.10452163   -525,000 tinybars   the agent, paying for the work
  0.0.10450391   +525,000 tinybars   the engine, getting paid
  0.0.7162784    -261,818 tinybars   the facilitator, paying the network fee
```

That last line is the point. The agent spent **0.00525 ℏ** on the work and
**nothing** on gas — the facilitator sponsored the fee. A caller can pay for a
service without holding the network's token.

**The proof of the run** — topic [`0.0.10452145`](https://hashscan.io/testnet/topic/0.0.10452145), message 1:

```json
{"v":1,"inputHash":"49eba72dc6cbd954d59d92b4d8da17d7c6b9f4d2f5d5d4a7cd56a1d13527c114",
 "obligations":15,"transfers":3,"compression":0.8,"optimal":true,
 "plan":["tu>rosa:204000","diego>mariana:111000","luis>ana:57000"]}
```

Hash the same obligations yourself, find the message, and check that the plan
we published is the plan we ran. The compression is auditable, not asserted.

## The engine

`src/lib/netting.ts`. Everything is integer cents; no floats touch money.

1. **Expand** — each shared expense becomes obligations. Cents that do not
   divide evenly are handed out one at a time, so shares always sum back to the
   exact total.
2. **Net per pair** — two people who owe each other only really owe the
   difference. What remains is the honest "before" count.
3. **Net globally** — each party's single net position. Sums to zero, always.
4. **Solve** — the settlement plan.

### Why the plan is minimal, not just small

Every settlement plan decomposes into groups that each sum to zero, and a group
of size *k* costs *k−1* transfers. So minimising transfers means **maximising
the number of disjoint zero-sum groups**:

```
minimum transfers = n − max(disjoint zero-sum subsets)
```

We find that maximum exactly with a bitmask DP over subsets (each candidate
group is forced to contain the lowest remaining party, so no partition is
counted twice). Above 15 non-zero balances the exact search is too slow and the
engine falls back to greedy — the response says which, in `optimal`.

Greedy alone would settle the sample trip in 3 transfers too, but it is not
guaranteed to: on `{a:−100, b:+100, c:−250, d:+250}` greedy chains three
transfers where two suffice. There is a test for exactly that.

---

## The API

```
POST /api/v1/net
{ "expenses":    [{ "id", "label", "payer", "cents", "among": [...] }] }
{ "obligations": [{ "from", "to", "cents" }] }
```

Returns the balances, the pairwise edges, the transfer plan, whether the plan
is proven optimal, the compression ratio, and the price.

**Pricing is per obligation, not per request** (`src/lib/pricing.ts`) — a caller
who brings a bigger graph pays for the bigger graph:

| Obligations | Price each |
|---|---|
| 1–10 | 0.00040 ℏ |
| 11–50 | 0.00035 ℏ |
| 51–200 | 0.00028 ℏ |
| 201+ | 0.00021 ℏ |

With `X402_ENABLED=true` an unpaid call is answered with `402` and the payment
requirements — carried in the `PAYMENT-REQUIRED` header, which is where the v2
protocol puts them; only v1 clients read the body. The caller retries with
`PAYMENT-SIGNATURE`, which is verified and settled through the Blocky402
facilitator before any work is done.

Build the payment with the official `@x402/hedera` client, not by hand. The
facilitator validates the serialized transaction strictly and rejects a
hand-rolled one with a bare 500 and no diagnostic.

---

## Running it

```bash
npm install
npm test        # 47 tests, no network, no credentials
npm run dev
```

The sample trip needs no configuration — with no `.env.local` the engine
answers for free and those screens work. **Splitting a bill at a table needs
Supabase** (shared state across phones) and a pool of testnet accounts; without
them `/nuevo` says so rather than failing silently. Credentials are for that and
for the paid path, and
[CONTRIBUTING.md](../CONTRIBUTING.md) walks through getting your own in about five
minutes. Everything runs on Hedera **testnet**, which is what the prize rules
allow and what keeps the build cost at zero.

---

## Layout

```
src/lib/netting.ts        the solver — the whole product is in here
src/lib/netting.test.ts   15 tests, including the minimality proof cases
src/lib/split.ts          the money rules for one bill — 15 tests
src/lib/groups.ts         the rules of a table, enforced server-side
src/app/nuevo/            start a bill
src/app/g/[id]/           the table: join, split, confirm — what the QR opens
src/lib/pricing.ts        metered per-obligation quote
src/lib/sample.ts         the demo group
src/app/api/v1/net/       the metered endpoint
src/app/page.tsx          the landing
src/lib/x402.ts           the 402 challenge and the facilitator calls
src/lib/hcs.ts            proof-of-run published to the consensus service
src/lib/scheduled.ts      the plan as one all-or-nothing scheduled transfer
src/app/plan/page.tsx     the settlement plan — calls the engine over HTTP
src/components/DebtGraph  the before/after picture, laid out from the data
scripts/agent.mjs         the paying agent
scripts/create-topic.mjs  one-time HCS topic setup
scripts/create-agent.mjs  funds a second account so the agent is not the payee
scripts/create-pool.mjs   funds the accounts a table's members settle through
scripts/test-dinner.mjs   a whole dinner plus five attacks, against any server
```

The plan screen calls the API over HTTP rather than importing the engine, so the
paid path gets exercised end to end the moment the 402 challenge is switched on.

Built for ETHOnline 2026.

## License

MIT

## FIX_NOTES (rediseño /diseno, 2026-10-11)

- **Texto por debajo de 12 px**: 27 reglas de `globals.css` (eyebrows en mono, notas, chips) y 6 `fontSize` en línea (`done`, `expense`, `grupo`, `sign`) usaban 10–11.5 px; ahora el mínimo es 12 px.
- **Áreas táctiles**: el botón de tema pasó de 40 a 44 px y el selector de idioma de 36 a 44 px de alto (cada opción, 40×36 dentro de la pastilla).
- **SEO incompleto**: faltaban `metadataBase`, canonical, Open Graph completo (url, título, descripción), tarjeta de X, `robots.ts` (con las pantallas de un grupo concreto fuera del índice: `/g/`, `/sign`, `/done`, `/join`, `/login`, `/plan`), `sitemap.ts` y `manifest.ts`.
- **Red sin etiquetar en el hero**: el eyebrow decía "Hedera" y ahora dice "Hedera testnet", igual que los enlaces a HashScan de la página.

## DESIGN_NOTES

- **Fondo 3D: el dado sacó la receta 1 (galería de figuras CSS 3D + constelación).** Se adaptó al tema: las figuras son **monedas con canto real** (dos caras con `$` y `US$` y 16 segmentos alrededor) que giran sobre su eje, **bloques de libro mayor** (cubos) y un **giroscopio de anillos** (el motor que compensa todas las deudas). Las estrellas de la constelación usan el verde "settled" y el ámbar del riel. Colores tomados de los tokens (`--settled`, `--rail`, `--owed`), así que el modo claro y el oscuro cambian solos, sin recargar (un `MutationObserver` sobre `data-theme`). `src/components/AmbientBackground.tsx`, montado una vez en `layout.tsx`.
- **Completa en la landing, tranquila en la app**: en `/` la landing es transparente y se ven 8 figuras (4 en celular); en las pantallas de la app (`.phone`) quedan 4 figuras a media opacidad, y la tarjeta del teléfono es 90 % opaca para que montos y listas no compitan con el fondo. En celular no hay haces de luz y las figuras se reducen a la mitad. `prefers-reduced-motion` deja una escena quieta; la pestaña oculta pausa el canvas.
- El logo 3D del hero se queda como el elemento protagonista; las figuras se movieron a los bordes para no encimarse con él.

### Checklist de 2 minutos en el celular

1. Abre `/`: detrás del hero flotan monedas y anillos, y no hay scroll horizontal.
2. Mira el eyebrow: dice "Hedera testnet".
3. Toca el sol o la luna: el fondo cambia de color al momento.
4. Entra a "See the sample trip": el fondo se calma y los montos se leen sin esfuerzo.
5. Toca EN/ES: los botones se pueden tocar sin fallar.
6. Activa "Reducir movimiento" y recarga: nada se mueve.
